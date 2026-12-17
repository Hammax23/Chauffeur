import { NextRequest, NextResponse } from "next/server";
import {
  getCustomerFromRequest,
  customerInactiveHttpResponse,
} from "@/lib/customer-auth";
import prisma from "@/lib/prisma";
import {
  createCustomerEphemeralKey,
  ensureStripeCustomer,
  getStripe,
} from "@/lib/stripe-customer";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { MAX_SAVED_CARDS } from "@/lib/off-session-charge";

/**
 * Create SetupIntent + ephemeral key so the app can save a card via PaymentSheet (no charge).
 */
export async function POST(req: NextRequest) {
  try {
    const token = getCustomerFromRequest(req);
    if (!token) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        { success: false, error: "Payments are temporarily unavailable." },
        { status: 503 }
      );
    }

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit(`pm-setup:${token.id}:${clientIp}`, {
      maxRequests: 10,
      windowMs: 60 * 1000,
    });
    if (!rateLimit.success) {
      return NextResponse.json(
        {
          success: false,
          error: `Too many requests. Please try again in ${rateLimit.resetIn} seconds.`,
        },
        { status: 429 }
      );
    }

    const customer = await prisma.customer.findUnique({
      where: { id: token.id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        stripeCustomerId: true,
        accountStatus: true,
        deactivatedAt: true,
        oauthProvider: true,
      },
    });
    if (!customer) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const inactive = customerInactiveHttpResponse(customer);
    if (inactive) {
      return NextResponse.json(inactive.body, { status: inactive.status });
    }

    const stripe = getStripe();
    const stripeCustomerId = await ensureStripeCustomer(customer, stripe);

    const existing = await stripe.paymentMethods.list({
      customer: stripeCustomerId,
      type: "card",
    });
    if (existing.data.length >= MAX_SAVED_CARDS) {
      return NextResponse.json(
        {
          success: false,
          error: `You can save up to ${MAX_SAVED_CARDS} cards. Remove one to add another.`,
        },
        { status: 400 }
      );
    }

    const [setupIntent, ephemeralKeySecret] = await Promise.all([
      stripe.setupIntents.create({
        customer: stripeCustomerId,
        payment_method_types: ["card"],
        usage: "off_session",
        metadata: { appCustomerId: customer.id, source: "customer_wallet" },
      }),
      createCustomerEphemeralKey(stripeCustomerId, stripe),
    ]);

    return NextResponse.json({
      success: true,
      setupIntentClientSecret: setupIntent.client_secret,
      customerId: stripeCustomerId,
      ephemeralKeySecret,
    });
  } catch (e: unknown) {
    console.error("[customer payment-methods setup-intent]", e);
    return NextResponse.json(
      { success: false, error: "Could not start card setup. Please try again." },
      { status: 500 }
    );
  }
}
