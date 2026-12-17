import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { cleanText } from "@/lib/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  normalizeAppGratuityPercent,
  reservationTotalCents,
} from "@/lib/reservation-pricing";
import { getPricingConfig } from "@/lib/get-pricing-config";
import { getPublicFleet } from "@/lib/get-fleet";
import {
  customerAuthFailurePayload,
  getActiveCustomerFromRequest,
} from "@/lib/customer-auth";
import prisma from "@/lib/prisma";
import { ensureStripeCustomer } from "@/lib/stripe-customer";

const getStripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimit(`payment:${clientIp}`, { maxRequests: 10, windowMs: 60 * 1000 });
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: `Too many requests. Please try again in ${rateLimit.resetIn} seconds.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const clientAmount = typeof body.amount === "number" ? body.amount : 0;
    const vehicleId = cleanText(body.vehicleId);
    const bookingMode = cleanText(body.bookingMode) === "hourly" ? "hourly" : "distance";
    const distanceMeters = typeof body.distanceMeters === "number" ? body.distanceMeters : 0;
    const hourlyDuration = typeof body.hourlyDuration === "number" ? body.hourlyDuration : 3;
    const stopCount = typeof body.stopCount === "number" ? body.stopCount : 0;
    const childSeatCount = typeof body.childSeatCount === "number" ? body.childSeatCount : 0;
    const meetGreet = body.meetGreet === true;
    const bouquetFlowers = body.bouquetFlowers === true;
    const gratuityPercent = normalizeAppGratuityPercent(
      typeof body.gratuityPercent === "number" ? body.gratuityPercent : undefined
    );
    const pickupLocation = cleanText(body.pickupLocation || "");
    const currency = cleanText(body.currency) || "cad";
    const email = cleanText(body.email);

    const metadata: Record<string, string> = {};
    if (body.metadata && typeof body.metadata === "object") {
      for (const [key, value] of Object.entries(body.metadata)) {
        metadata[cleanText(key)] = cleanText(String(value));
      }
    }
    // Never trust client-supplied customerId on the PaymentIntent.
    delete metadata.customerId;

    /** Optional passenger JWT — block charge early if account cannot book. */
    let sessionCustomerId: string | null = null;
    let stripeCustomerId: string | undefined;
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const auth = await getActiveCustomerFromRequest(request);
      if (!auth.ok) {
        if (auth.reason === "unauthorized") {
          return NextResponse.json(
            { error: "Your session expired. Please sign in again.", code: "SESSION_EXPIRED" },
            { status: 401 }
          );
        }
        const fail = customerAuthFailurePayload(auth.reason);
        return NextResponse.json(
          { ...fail.body, error: fail.body.error || "Unable to pay with this account." },
          { status: fail.status }
        );
      }
      sessionCustomerId = auth.customer.id;

      const owed = await prisma.customer.findUnique({
        where: { id: auth.customer.id },
        select: {
          outstandingBalance: true,
          email: true,
          firstName: true,
          lastName: true,
          stripeCustomerId: true,
        },
      });
      if ((owed?.outstandingBalance || 0) > 0.009) {
        return NextResponse.json(
          {
            error: `Outstanding balance of $${Number(owed?.outstandingBalance || 0).toFixed(2)} CAD must be paid in the SARJ app before booking again.`,
            code: "OUTSTANDING_BALANCE",
            outstandingBalance: owed?.outstandingBalance || 0,
          },
          { status: 402 }
        );
      }

      try {
        stripeCustomerId = await ensureStripeCustomer({
          id: auth.customer.id,
          email: owed?.email || auth.customer.email,
          firstName: owed?.firstName,
          lastName: owed?.lastName,
          stripeCustomerId: owed?.stripeCustomerId,
        });
      } catch (e) {
        console.error("[create-payment-intent] ensureStripeCustomer", e);
      }
    }

    const [pricingConfig, publicFleet] = await Promise.all([
      getPricingConfig(),
      getPublicFleet(),
    ]);
    const vehicle = publicFleet.find((v) => v.id === vehicleId);
    if (!vehicle) {
      return NextResponse.json({ error: "Invalid vehicle selection" }, { status: 400 });
    }

    const serverAmountCents = reservationTotalCents(
      {
        vehicleId,
        bookingMode,
        distanceMeters,
        hourlyDuration,
        stopCount,
        childSeatCount,
        meetGreet,
        bouquetFlowers,
        gratuityPercent,
        pickupLocation,
      },
      pricingConfig.fleet,
      pricingConfig.charges
    );

    if (!serverAmountCents || serverAmountCents < 50) {
      return NextResponse.json(
        { error: "Invalid booking total. Please complete your trip details." },
        { status: 400 }
      );
    }

    if (clientAmount !== serverAmountCents) {
      console.error(
        `Price mismatch: client=${clientAmount}, server=${serverAmountCents}, vehicle=${vehicleId}, mode=${bookingMode}`
      );
      return NextResponse.json(
        { error: "Price verification failed. Please refresh and try again." },
        { status: 400 }
      );
    }

    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.create({
      amount: serverAmountCents,
      currency,
      automatic_payment_methods: { enabled: true },
      receipt_email: email || undefined,
      ...(stripeCustomerId ? { customer: stripeCustomerId } : {}),
      metadata: {
        ...metadata,
        vehicleId,
        vehicleName: vehicle.name,
        bookingMode,
        distanceMeters: String(distanceMeters),
        hourlyDuration: String(hourlyDuration),
        gratuityPercent: String(gratuityPercent),
        ...(sessionCustomerId ? { customerId: sessionCustomerId } : {}),
      },
    });

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Payment intent creation failed";
    console.error("Stripe error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
