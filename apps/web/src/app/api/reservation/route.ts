import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { cleanText, cleanTextArray } from "@/lib/sanitize";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { addReservation } from "@/lib/data-store";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { verifyOperationalManagerAuth } from "@/lib/operational-manager-auth";
import { buildReservationAdminEmail, buildReservationUserEmail } from "@/lib/email-templates";
import { validateBookingPhone } from "@/lib/booking-phone";
import { readableParcelRequirements } from "@/lib/parcel";
import { normalizeTripPurpose, tripPurposeLabel } from "@/lib/trip-purpose";
import {
  calculateReservationPricing,
  isAirportPickupLocation,
  AIRPORT_PICKUP_FEE,
  normalizeAppGratuityPercent,
  applyGratuityThenHst,
} from "@/lib/reservation-pricing";
import { getPricingConfig } from "@/lib/get-pricing-config";
import { createReservationPaymentLink } from "@/lib/reservation-payment-link";
import {
  isEmailConfigured,
  parseEmailList,
  sendTransactionalEmail,
} from "@/lib/email-delivery";
import prisma from "@/lib/prisma";
import {
  customerAuthFailurePayload,
  getActiveCustomerFromRequest,
} from "@/lib/customer-auth";

const getStripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(request: NextRequest) {
  try {
    // Rate limiting: 5 requests per minute per IP
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimit(`reservation:${clientIp}`, { maxRequests: 5, windowMs: 60 * 1000 });
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: `Too many requests. Please try again in ${rateLimit.resetIn} seconds.` },
        { status: 429 }
      );
    }

    const body = await request.json();

    // Staff-only path (Owner, Billing Assistant, or operational manager).
    // Never allow public skip of Turnstile.
    const wantsSkipTurnstile = body.skipTurnstile === true;
    if (wantsSkipTurnstile) {
      const adminAuth = await verifyAdminAuth(request);
      if (!adminAuth.authenticated) {
        const opsAuth = await verifyOperationalManagerAuth(request);
        if (!opsAuth.authenticated) {
          return NextResponse.json(
            {
              error:
                "Sign in as admin, billing assistant, or operational manager to create a reservation without verification.",
            },
            { status: 401 }
          );
        }
      }
    } else {
      const turnstileResult = await verifyTurnstile(body.turnstileToken, clientIp);
      if (!turnstileResult.success) {
        return NextResponse.json({ error: turnstileResult.error }, { status: 403 });
      }
    }

    /**
     * Passenger session (website login). Only bind ownership when this is a public
     * booking — staff Custom Reservation must never attach a browser passenger JWT.
     * customerId is derived only from verified JWT (never from body.customerId).
     */
    let sessionCustomerId: string | null = null;
    if (!wantsSkipTurnstile) {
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
            { ...fail.body, error: fail.body.error || "Unable to book with this account." },
            { status: fail.status }
          );
        }
        sessionCustomerId = auth.customer.id;

        const owed = await prisma.customer.findUnique({
          where: { id: auth.customer.id },
          select: { outstandingBalance: true },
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
      }
    }

    // Saved as typed; the email templates and React escape it when shown.
    const firstName = cleanText(body.firstName);
    const lastName = cleanText(body.lastName);
    // Custom Reservation / staff may pass multiple emails (comma/semicolon): customer + assistant.
    const emailRecipients = parseEmailList(cleanText(body.email));
    const email = emailRecipients[0] || "";
    const phone = cleanText(body.phone);

    // Guest (no JWT): block when contact email belongs to a customer with unpaid balance.
    // Staff (skipTurnstile) may still create for ops override.
    if (!wantsSkipTurnstile && !sessionCustomerId && email) {
      const owed = await prisma.customer.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { outstandingBalance: true },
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
    }
    const phoneCode = cleanText(body.phoneCode);
    const serviceType = cleanText(body.serviceType);
    const tripPurpose = normalizeTripPurpose(body.tripPurpose);
    // Raw text: React and the email templates escape it when they show it.
    const companyName =
      tripPurpose === "BUSINESS" ? String(body.companyName ?? "").trim().slice(0, 120) : "";
    const pickupLocation = cleanText(body.pickupLocation);
    const dropoffLocation = cleanText(body.dropoffLocation);
    const serviceDate = cleanText(body.serviceDate);
    const serviceTime = cleanText(body.serviceTime);
    const vehicle = cleanText(body.vehicle);
    const vehicleId = cleanText(body.vehicleId);
    const passengers = typeof body.passengers === "number" ? body.passengers : parseInt(cleanText(body.passengers)) || 1;
    const bookingMode = cleanText(body.bookingMode) === "hourly" ? "hourly" : "distance";
    const transferType = cleanText(body.transferType) || "oneWay";
    const adultsCount = typeof body.adultsCount === "number" ? body.adultsCount : 1;
    const childrenCount = typeof body.childrenCount === "number" ? body.childrenCount : 0;
    const hourlyDuration = Math.min(
      24,
      Math.max(2, Math.floor(typeof body.hourlyDuration === "number" ? body.hourlyDuration : Number(body.hourlyDuration) || 2))
    );
    const returnDateTime = cleanText(body.returnDateTime);
    const returnDropoffLocation = cleanText(body.returnDropoffLocation);
    const childSeatCount = typeof body.childSeatCount === "number" ? body.childSeatCount : 0;
    const childSeatType = cleanText(body.childSeatType);
    const etr407 = body.etr407 === true;
    const meetGreet = body.meetGreet === true;
    const bouquetFlowers = body.bouquetFlowers === true;
    const specialRequirements = cleanText(body.specialRequirements);
    const routeDistance = cleanText(body.routeDistance);
    const routeDuration = cleanText(body.routeDuration);
    const routeDistanceValue = typeof body.routeDistanceValue === "number" ? body.routeDistanceValue : 0;
    const routePrice = typeof body.routePrice === "number" ? body.routePrice : 0;
    let gratuityPercent = normalizeAppGratuityPercent(
      typeof body.gratuityPercent === "number" ? body.gratuityPercent : undefined
    );
    const stops = cleanTextArray(body.stops);
    const airlineName = cleanText(body.airlineName);
    const flightNumber = cleanText(body.flightNumber);
    const flightNote = cleanText(body.flightNote);
    const cardType = cleanText(body.cardType);
    const nameOnCard = cleanText(body.nameOnCard);
    const cardFullNumber = cleanText(body.cardFullNumber);
    const expirationMonth = cleanText(body.expirationMonth);
    const expirationYear = cleanText(body.expirationYear);
    const billingAddress = cleanText(body.billingAddress);
    const zipCode = cleanText(body.zipCode);
    const purchaseOrder = cleanText(body.purchaseOrder);
    const deptNumber = cleanText(body.deptNumber);
    const stripeCustomerId = cleanText(body.stripeCustomerId);
    const stripePaymentMethodId = cleanText(body.stripePaymentMethodId);
    const stripePaymentIntentId = cleanText(body.stripePaymentIntentId);
    const cardLast4 = cleanText(body.cardLast4);
    const checkoutPaymentMethod =
      cleanText(body.paymentMethod) === "cash" ? "cash" : "card";

    if (
      !firstName ||
      !lastName ||
      !email ||
      emailRecipients.length === 0 ||
      !phone ||
      !pickupLocation ||
      !serviceDate ||
      !serviceTime ||
      !vehicle
    ) {
      return NextResponse.json({ error: "Please fill in all required fields" }, { status: 400 });
    }

    if (bookingMode === "distance" && !dropoffLocation) {
      return NextResponse.json({ error: "Please fill in all required fields" }, { status: 400 });
    }

    if (
      bookingMode === "distance" &&
      (transferType === "return" || transferType === "returnNewRide")
    ) {
      if (!returnDateTime) {
        return NextResponse.json({ error: "Please select a return date and time." }, { status: 400 });
      }
      if (transferType === "returnNewRide" && !returnDropoffLocation) {
        return NextResponse.json({ error: "Please enter a return drop-off location." }, { status: 400 });
      }
    }

    if (!wantsSkipTurnstile && checkoutPaymentMethod === "card" && !stripePaymentIntentId) {
      return NextResponse.json({ error: "Payment is required to complete this reservation." }, { status: 400 });
    }

    // Card bookings are already charged by now (forms check the number first), so never reject those here.
    const phoneError = validateBookingPhone(phone, phoneCode || "+1");
    if (phoneError && !(checkoutPaymentMethod === "card" && stripePaymentIntentId)) {
      return NextResponse.json({ error: phoneError }, { status: 400 });
    }

    if (tripPurpose === "BUSINESS" && !companyName && !(checkoutPaymentMethod === "card" && stripePaymentIntentId)) {
      return NextResponse.json({ error: "Please enter the company name for a business trip." }, { status: 400 });
    }

    const fullName = `${firstName} ${lastName}`;
    const fullPhone = `${phoneCode}${phone}`;

    // Generate unique booking ID
    const bookingId = `SARJ-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`;
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://sarjworldwide.ca";
    const { buildDriverPageUrl, buildTrackPageUrl } = await import(
      "@/lib/booking-link-token"
    );
    const driverLink = buildDriverPageUrl(bookingId);
    const customerTrackLink = buildTrackPageUrl(bookingId);
    const adminLink = `${baseUrl}/admin`;

    let formattedDateTime = "--";
    try {
      formattedDateTime = new Date(`${serviceDate}T${serviceTime}`).toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" });
    } catch {}

    // Billing calculations — same charge keys / tax order as Online Reservation
    const pricingConfig = await getPricingConfig();
    const charges = pricingConfig.charges;
    const activeStops = stops ? stops.length : 0;
    let stopCharge = activeStops * charges.stop;
    let childSeatCharge = childSeatCount * charges.childSeat;
    let meetGreetCharge = meetGreet ? charges.meetGreet : 0;
    let bouquetCharge = bouquetFlowers ? charges.bouquet : 0;
    let airportPickupFee = isAirportPickupLocation(pickupLocation)
      ? (charges.airportPickup ?? AIRPORT_PICKUP_FEE)
      : 0;
    // Custom/admin path keeps client ride fare (ops may override); public path recalculates below.
    let rideFare = routePrice;
    let subtotal =
      rideFare + stopCharge + childSeatCharge + meetGreetCharge + bouquetCharge + airportPickupFee;
    let {
      gratuity,
      hst,
      total,
      gratuityPercent: normalizedGratPct,
    } = applyGratuityThenHst(subtotal, gratuityPercent, charges.hstRate);
    gratuityPercent = normalizedGratPct;

    let paymentStatus = "PENDING";
    let resolvedStripeCustomerId = stripeCustomerId;
    let resolvedStripePaymentMethodId = stripePaymentMethodId;
    let resolvedCardLast4 = cardLast4;
    let resolvedCardType = cardType;
    let resolvedPaymentIntentId = stripePaymentIntentId;

    if (!wantsSkipTurnstile) {
      const isReturnTrip =
        bookingMode === "distance" &&
        (transferType === "return" || transferType === "returnNewRide");
      // Outbound meters from client; round-trip bills reverse leg at same distance.
      const billableDistanceMeters = isReturnTrip
        ? routeDistanceValue * 2
        : routeDistanceValue;
      const serverPricing = calculateReservationPricing(
        {
          vehicleId,
          bookingMode,
          distanceMeters: billableDistanceMeters,
          hourlyDuration,
          stopCount: activeStops,
          childSeatCount,
          meetGreet,
          bouquetFlowers,
          gratuityPercent,
          pickupLocation,
        },
        pricingConfig.fleet,
        charges
      );

      if (!serverPricing) {
        return NextResponse.json({ error: "Unable to verify booking price." }, { status: 400 });
      }

      rideFare = serverPricing.rideFare;
      stopCharge = serverPricing.stopCharge;
      childSeatCharge = serverPricing.childSeatCharge;
      meetGreetCharge = serverPricing.meetGreetCharge;
      bouquetCharge = serverPricing.bouquetCharge;
      airportPickupFee = serverPricing.airportPickupFee;
      subtotal = serverPricing.subtotal;
      hst = serverPricing.hst;
      gratuity = serverPricing.gratuity;
      gratuityPercent = serverPricing.gratuityPercent;
      total = serverPricing.total;

      if (checkoutPaymentMethod === "cash") {
        paymentStatus = "CASH_ON_DELIVERY";
        resolvedCardType = "Cash on Delivery";
        resolvedCardLast4 = "";
        resolvedStripeCustomerId = "";
        resolvedStripePaymentMethodId = "";
        resolvedPaymentIntentId = "";
      } else {
        const stripe = getStripe();
        const paymentIntent = await stripe.paymentIntents.retrieve(stripePaymentIntentId, {
          expand: ["payment_method"],
        });

        if (paymentIntent.status !== "succeeded") {
          return NextResponse.json({ error: "Payment has not been completed." }, { status: 400 });
        }

        const expectedAmountCents = Math.round(serverPricing.total * 100);
        if (paymentIntent.amount !== expectedAmountCents) {
          return NextResponse.json({ error: "Payment amount does not match booking total." }, { status: 400 });
        }

        if (
          sessionCustomerId &&
          paymentIntent.metadata?.customerId &&
          paymentIntent.metadata.customerId !== sessionCustomerId
        ) {
          return NextResponse.json(
            { error: "Payment does not match this account.", code: "PAYMENT_ACCOUNT_MISMATCH" },
            { status: 400 }
          );
        }

        if (paymentIntent.metadata?.bookingId) {
          return NextResponse.json(
            { error: "This payment has already been used.", code: "PAYMENT_ALREADY_USED" },
            { status: 400 }
          );
        }

        const alreadyUsedPi = await prisma.reservation.findFirst({
          where: { stripePaymentIntentId: stripePaymentIntentId },
          select: { id: true },
        });
        if (alreadyUsedPi) {
          return NextResponse.json(
            { error: "This payment has already been used.", code: "PAYMENT_ALREADY_USED" },
            { status: 400 }
          );
        }

        paymentStatus = "PAID";

        const paymentMethod = paymentIntent.payment_method as Stripe.PaymentMethod | null;
        if (paymentMethod?.card) {
          resolvedCardLast4 = paymentMethod.card.last4;
          resolvedCardType = paymentMethod.card.brand || resolvedCardType;
        }
        resolvedStripePaymentMethodId =
          typeof paymentIntent.payment_method === "string"
            ? paymentIntent.payment_method
            : paymentMethod?.id || resolvedStripePaymentMethodId;
        resolvedStripeCustomerId =
          typeof paymentIntent.customer === "string"
            ? paymentIntent.customer
            : paymentIntent.customer?.id || resolvedStripeCustomerId;
      }
    } else {
      // Staff custom reservation: honor selected payment status
      const staffPaymentStatus = String(body.paymentStatus || "").toUpperCase();
      if (["PENDING", "PAID", "CANCELLED", "CASH_ON_DELIVERY"].includes(staffPaymentStatus)) {
        paymentStatus = staffPaymentStatus;
      }
    }

    const priceDisplay = total > 0 ? `$${total.toFixed(2)} CAD` : "To be confirmed";

    // Generate .ics calendar file for admin email
    let icsContent = "";
    try {
      const startDate = new Date(`${serviceDate}T${serviceTime}`);
      const endDate = new Date(startDate.getTime() + 2 * 60 * 60 * 1000); // 2 hours
      const formatIcsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
      icsContent = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SARJ Worldwide//Reservation//EN",
        "BEGIN:VEVENT",
        `DTSTART:${formatIcsDate(startDate)}`,
        `DTEND:${formatIcsDate(endDate)}`,
        `SUMMARY:SARJ ${bookingId} - ${fullName}`,
        `DESCRIPTION:Booking: ${bookingId}\\nPassenger: ${fullName}\\nPhone: ${fullPhone}\\nVehicle: ${vehicle}\\nPick-up: ${pickupLocation}\\nDrop-off: ${dropoffLocation}\\nTotal: ${priceDisplay}\\n\\nDriver Link: ${driverLink}\\nTrack Link: ${customerTrackLink}`,
        `LOCATION:${pickupLocation}`,
        `UID:${bookingId}@sarjworldwide.ca`,
        "STATUS:CONFIRMED",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n");
    } catch {};

    const currentDate = new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" });

    const emailDisplay =
      emailRecipients.length > 1 ? emailRecipients.join(", ") : email;

    const reservationEmailData = {
      bookingId,
      fullName,
      email: emailDisplay,
      phone: fullPhone,
      passengers,
      bookingMode,
      transferType,
      adultsCount,
      childrenCount,
      hourlyDuration,
      returnDateTime: returnDateTime || undefined,
      returnDropoff:
        transferType === "return"
          ? pickupLocation
          : transferType === "returnNewRide"
            ? returnDropoffLocation || undefined
            : undefined,
      childSeatCount,
      childSeatType: childSeatType || undefined,
      serviceType: serviceType || undefined,
      vehicle,
      formattedDateTime,
      pickup: pickupLocation,
      dropoff: dropoffLocation,
      stops,
      distance: routeDistance || undefined,
      duration: routeDuration || undefined,
      etr407,
      meetGreet,
      bouquetFlowers,
      airline: airlineName || undefined,
      flightNumber: flightNumber || undefined,
      flightNote: flightNote || undefined,
      routePrice: rideFare,
      stopCharge,
      childSeatCharge,
      meetGreetCharge,
      bouquetCharge,
      airportPickupFee,
      activeStops,
      subtotal,
      hst,
      gratuity,
      gratuityPercent,
      priceDisplay,
      tripPurpose: tripPurposeLabel(tripPurpose) || undefined,
      companyName: companyName || undefined,
      // Add-ons plus what the customer typed. The airport fee is billing only.
      // Raw text, because the templates escape it themselves.
      specialRequirements: [
        meetGreet ? "Meet & Greet: Yes" : "",
        bouquetFlowers ? "Bouquet of Flowers: Yes" : "",
        readableParcelRequirements(String(body.specialRequirements ?? "").trim()),
      ].filter(Boolean).join("\n") || undefined,
      cardType: resolvedCardType || undefined,
      nameOnCard: nameOnCard || undefined,
      // Never email full PAN — last4 only (PCI + spam filters).
      cardFullNumber: resolvedCardLast4
        ? `****${resolvedCardLast4}`
        : cardFullNumber
          ? `****${cardFullNumber.replace(/\D/g, "").slice(-4)}`
          : undefined,
      expirationMonth: expirationMonth || undefined,
      expirationYear: expirationYear || undefined,
      billingAddress: billingAddress || undefined,
      zipCode: zipCode || undefined,
      purchaseOrder: purchaseOrder || undefined,
      deptNumber: deptNumber || undefined,
      paymentMethodLabel: wantsSkipTurnstile
        ? paymentStatus === "PAID"
          ? "Already paid (recorded by staff)"
          : paymentStatus === "CASH_ON_DELIVERY"
            ? "Cash on Delivery"
            : "Pay later (Stripe link)"
        : checkoutPaymentMethod === "cash"
          ? "Cash on Delivery"
          : "Card (paid online)",
      paymentStatusLabel: paymentStatus,
      driverLink,
      customerTrackLink,
      adminLink,
    };

    const adminEmailHtml = buildReservationAdminEmail(reservationEmailData);
    const userEmailHtml = buildReservationUserEmail(reservationEmailData);

    // Persist booking FIRST — never lose a paid reservation if SMTP fails.
    await addReservation({
      bookingId,
      dateSubmitted: currentDate,
      status: "PENDING",
      firstName,
      lastName,
      email: emailDisplay,
      phone: fullPhone,
      serviceType,
      tripPurpose,
      companyName,
      bookingMode,
      transferType,
      adultsCount,
      childrenCount,
      hourlyDuration,
      returnDateTime,
      returnDropoffLocation:
        transferType === "return"
          ? pickupLocation
          : transferType === "returnNewRide"
            ? returnDropoffLocation
            : undefined,
      vehicle,
      passengers,
      childSeats: childSeatCount,
      childSeatType,
      etr407: etr407 ? "Yes" : "No",
      meetGreet: meetGreet ? "Yes" : "No",
      bouquetFlowers: bouquetFlowers ? "Yes" : "No",
      serviceDate,
      serviceTime,
      pickupLocation,
      stops: stops?.join(", ") || "",
      dropoffLocation,
      distance: routeDistance,
      duration: routeDuration,
      airline: airlineName,
      flightNumber,
      flightNote,
      rideFare,
      stopCharge,
      childSeatCharge,
      meetGreetCharge,
      bouquetCharge,
      subtotal,
      hst,
      gratuity,
      total,
      specialRequirements: [meetGreet ? "Meet & Greet: Yes" : "", bouquetFlowers ? "Bouquet of Flowers: Yes" : "", specialRequirements].filter(Boolean).join("\n") || "",
      driverLink,
      trackLink: customerTrackLink,
      stripeCustomerId: resolvedStripeCustomerId,
      stripePaymentMethodId: resolvedStripePaymentMethodId,
      stripePaymentIntentId: resolvedPaymentIntentId || undefined,
      cardType: resolvedCardType,
      cardLast4: resolvedCardLast4,
      paymentStatus,
      routeDistanceValue: routeDistanceValue > 0 ? routeDistanceValue : undefined,
      bookingSource: wantsSkipTurnstile ? "CUSTOM" : "WEB",
      customerId: sessionCustomerId,
    });

    if (!wantsSkipTurnstile && resolvedPaymentIntentId && paymentStatus === "PAID") {
      try {
        const stripe = getStripe();
        const pi = await stripe.paymentIntents.retrieve(resolvedPaymentIntentId);
        await stripe.paymentIntents.update(resolvedPaymentIntentId, {
          metadata: {
            ...pi.metadata,
            bookingId,
            ...(sessionCustomerId ? { customerId: sessionCustomerId } : {}),
          },
        });
      } catch (metaError) {
        console.error("[reservation] failed to stamp payment intent:", metaError);
      }
    }

    const { maybeBroadcastNewReservation } = await import("@/lib/live-auto");
    await maybeBroadcastNewReservation(bookingId);

    void import("@/lib/customer-push")
      .then(({ notifyCustomerBookingConfirmed }) =>
        notifyCustomerBookingConfirmed(bookingId)
      )
      .catch((err) => console.error("[reservation] booking confirm push", err));

    if (String(paymentStatus || "").toUpperCase() === "PAID") {
      const { triggerStandardInvoiceByBookingId } = await import(
        "@/lib/invoice-hooks"
      );
      triggerStandardInvoiceByBookingId(bookingId, "website-reservation");
    }

    let emailSent = false;
    let emailError: string | null = null;
    try {
      if (!isEmailConfigured()) {
        throw new Error("Email provider is not configured (RESEND_API_KEY or SMTP).");
      }
      if (!process.env.CONTACT_EMAIL?.trim()) {
        throw new Error("CONTACT_EMAIL is not configured on the server.");
      }

      const adminSent = await sendTransactionalEmail({
        to: process.env.CONTACT_EMAIL!,
        replyTo: email,
        subject: `New booking ${bookingId} - ${fullName} - ${vehicle} - ${formattedDateTime}`,
        html: adminEmailHtml,
        attachments: icsContent
          ? [
              {
                filename: `${bookingId}.ics`,
                content: icsContent,
                contentType: "text/calendar; method=REQUEST",
              },
            ]
          : undefined,
        logLabel: "reservation-admin",
      });

      // Customer + optional assistant / extra contacts (Custom Reservation multi-email).
      const userSent = await sendTransactionalEmail({
        to: emailRecipients,
        subject: `Booking ${bookingId} - Your reservation is confirmed - SARJ Worldwide`,
        html: userEmailHtml,
        logLabel: "reservation-user",
      });

      if (!adminSent || !userSent) {
        throw new Error(
          !adminSent && !userSent
            ? "Failed to send confirmation emails."
            : !adminSent
              ? "Admin notification email failed."
              : "Customer confirmation email failed."
        );
      }
      emailSent = true;
    } catch (mailErr: unknown) {
      const err = mailErr as { code?: string; message?: string };
      console.error("[reservation] confirmation email failed (booking saved):", mailErr);
      if (err.code === "EAUTH") emailError = "Email authentication failed.";
      else if (err.code === "ECONNECTION" || err.code === "ESOCKET") {
        emailError = "Could not connect to email server.";
      } else {
        emailError = err.message || "Failed to send confirmation email.";
      }
    }

    // Custom / staff reservations: always attach a Stripe pay-later link when unpaid.
    let paymentUrl: string | null = null;
    let paymentLinkError: string | null = null;
    if (
      wantsSkipTurnstile &&
      paymentStatus !== "PAID" &&
      paymentStatus !== "CANCELLED" &&
      total >= 0.5
    ) {
      try {
        const link = await createReservationPaymentLink({
          bookingId,
          total,
          email,
          firstName,
          lastName,
          pickupLocation,
          returnBaseUrl: body.returnBaseUrl || process.env.NEXT_PUBLIC_SITE_URL,
        });
        paymentUrl = link.url;
      } catch (e) {
        console.error("[reservation] pay-later Stripe link failed:", e);
        paymentLinkError =
          e instanceof Error ? e.message : "Could not create Stripe payment link";
      }
    }

    return NextResponse.json({
      success: true,
      message: "Reservation submitted successfully!",
      bookingId,
      emailSent,
      emailError,
      paymentUrl,
      paymentLinkError,
      paymentStatus,
      total,
    });
  } catch (error: any) {
    console.error("Reservation error:", error);
    return NextResponse.json(
      {
        error: "Failed to save reservation. Please try again later.",
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
