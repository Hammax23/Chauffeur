import { NextRequest, NextResponse } from "next/server";
import { cleanText, isValidEmail } from "@/lib/sanitize";
import { validateBookingPhone } from "@/lib/booking-phone";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { buildContactAdminEmail, buildContactUserEmail } from "@/lib/email-templates";
import { isEmailConfigured, sendTransactionalEmail } from "@/lib/email-delivery";
import prisma from "@/lib/prisma";

function contactRecipientEmail(): string | undefined {
  return (
    process.env.CONTACT_EMAIL?.trim() ||
    process.env.ADMIN_EMAIL?.trim() ||
    process.env.SMTP_USER?.trim() ||
    undefined
  );
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimit(`contact:${clientIp}`, { maxRequests: 5, windowMs: 60 * 1000 });
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: `Too many requests. Please try again in ${rateLimit.resetIn} seconds.` },
        { status: 429 }
      );
    }

    const body = await request.json();

    const turnstileResult = await verifyTurnstile(body.turnstileToken, clientIp);
    if (!turnstileResult.success) {
      return NextResponse.json({ error: turnstileResult.error }, { status: 403 });
    }

    const fullName = cleanText(body.fullName || body.passengerName);
    const email = cleanText(body.email);
    const phone = cleanText(body.phone);
    const phoneCode = cleanText(body.phoneCode) || "+1";
    const additionalNotes = cleanText(body.additionalNotes);

    if (!fullName || !email || !phone) {
      return NextResponse.json({ error: "Please fill in all required fields" }, { status: 400 });
    }

    const phoneError = validateBookingPhone(phone, phoneCode);
    if (phoneError) {
      return NextResponse.json({ error: phoneError }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
    }

    const adminTo = contactRecipientEmail();
    if (!isEmailConfigured()) {
      console.error("Contact form: email provider not configured (RESEND_API_KEY or SMTP)");
      return NextResponse.json(
        { error: "Email service is not configured. Please try again later or call us directly." },
        { status: 503 }
      );
    }

    if (!adminTo) {
      console.error("Contact form: no CONTACT_EMAIL / ADMIN_EMAIL / SMTP_USER");
      return NextResponse.json(
        { error: "Email service is not configured. Please try again later or call us directly." },
        { status: 503 }
      );
    }

    const fullPhone = `${phoneCode}${phone}`;

    const payload = {
      fullName,
      email,
      phone: fullPhone,
      notes: additionalNotes || undefined,
    };

    const adminEmailHtml = buildContactAdminEmail(payload);
    const userEmailHtml = buildContactUserEmail(payload);

    const adminSent = await sendTransactionalEmail({
      to: adminTo,
      replyTo: email,
      subject: `New contact form: ${fullName}`,
      html: adminEmailHtml,
      logLabel: "contact-admin",
    });
    const userSent = await sendTransactionalEmail({
      to: email,
      subject: "We received your message - SARJ Worldwide",
      html: userEmailHtml,
      logLabel: "contact-user",
    });
    if (!adminSent || !userSent) {
      console.error("Contact form: email incomplete", { adminSent, userSent });
      return NextResponse.json(
        { error: "Failed to send email. Please try again later." },
        { status: 500 }
      );
    }

    const quoteId = `CF-${Date.now().toString(36).toUpperCase()}`;
    await prisma.quote.create({
      data: {
        quoteId,
        passengerName: fullName,
        passengers: "N/A",
        phone: fullPhone,
        email,
        serviceType: "Contact enquiry",
        vehicle: null,
        pickupLocation: "Not provided",
        dropoffLocation: "Not provided",
        additionalNotes: additionalNotes || null,
        status: "NEW",
      },
    });

    return NextResponse.json({
      success: true,
      message: "Your message has been sent successfully!",
    });
  } catch (error: unknown) {
    console.error("Contact form error:", error);
    const err = error as { code?: string; message?: string };

    let errorMessage = "Failed to send message. Please try again later.";
    if (err.code === "EAUTH") {
      errorMessage = "Email authentication failed. Please try again later or call us directly.";
    } else if (err.code === "ECONNECTION" || err.code === "ESOCKET") {
      errorMessage = "Could not connect to email server. Please try again later.";
    }

    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
