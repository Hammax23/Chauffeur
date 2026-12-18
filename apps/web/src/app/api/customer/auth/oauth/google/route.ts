import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import jwt from "jsonwebtoken";
import { getAppJwtSecret } from "@/lib/app-jwt-secret";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { OAuth2Client } from "google-auth-library";
import { blockedCustomerResponse, deactivatedCustomerResponse, isCustomerBlocked, isCustomerDeactivated } from "@/lib/customer-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/**
 * Always accept the mobile app's current Google OAuth client IDs (iOS + Web).
 * VPS env often lags behind app.json / eas.json — missing/old audiences cause
 * "Sign in with Google failed" after a successful Google UI login.
 */
const APP_GOOGLE_CLIENT_IDS = [
  "339504428086-votguml8g694jfcej359pq7l6j68klcd.apps.googleusercontent.com", // iOS
  "339504428086-ii7547k8d5fn33rnotbn2al49b7j7mvq.apps.googleusercontent.com", // Web / Expo
];

function getAllowedAudiences(): string[] {
  const raw =
    process.env.GOOGLE_OAUTH_CLIENT_IDS ||
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    "";
  const fromEnv = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([...fromEnv, ...APP_GOOGLE_CLIENT_IDS])];
}

/** Peek JWT `aud` without verifying — for clearer logs / client errors only. */
function peekTokenAudience(idToken: string): string | string[] | null {
  try {
    const parts = idToken.split(".");
    if (parts.length < 2) return null;
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(json) as { aud?: string | string[] };
    return payload.aud ?? null;
  } catch {
    return null;
  }
}

function issueCustomerJwt(customer: { id: string; email: string }) {
  return jwt.sign(
    { id: customer.id, email: customer.email, type: "customer" },
    getAppJwtSecret(),
    { expiresIn: "30d" }
  );
}

function customerPayload(customer: {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string | null;
  photo: string | null;
}) {
  return {
    id: customer.id,
    firstName: customer.firstName,
    lastName: customer.lastName,
    email: customer.email,
    phone: customer.phone,
    city: customer.city,
    photo: customer.photo,
  };
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(`oauth-google:${ip}`, {
      maxRequests: 20,
      windowMs: 15 * 60 * 1000,
    });
    if (!rl.success) {
      return NextResponse.json(
        {
          success: false,
          error: `Too many attempts. Try again in ${rl.resetIn} seconds.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { idToken } = body;
    const registrationSource =
      body?.source === "web" || body?.registrationSource === "web" ? "web" : "app";
    if (!idToken || typeof idToken !== "string") {
      return NextResponse.json(
        { success: false, error: "Missing Google token" },
        { status: 400 }
      );
    }

    const allowedAud = getAllowedAudiences();
    if (allowedAud.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Google Sign In is temporarily unavailable. Please use email login.",
        },
        { status: 503 }
      );
    }

    const tokenAudience = peekTokenAudience(idToken);
    const client = new OAuth2Client();
    let payload;
    try {
      const ticket = await client.verifyIdToken({
        idToken,
        audience: allowedAud,
      });
      payload = ticket.getPayload();
    } catch (err: unknown) {
      console.error("[google-oauth] token verify failed", {
        allowedAud,
        tokenAudience,
        message: err instanceof Error ? err.message : String(err),
      });
      return NextResponse.json(
        {
          success: false,
          error: "Sign in with Google failed. Please try again or use email login.",
          tokenAudience,
          ...(process.env.NODE_ENV !== "production"
            ? { allowedAudiences: allowedAud }
            : {}),
        },
        { status: 401 }
      );
    }

    if (!payload?.sub || !payload.email) {
      return NextResponse.json(
        { success: false, error: "Invalid Google token" },
        { status: 401 }
      );
    }

    if (payload.email_verified !== true) {
      return NextResponse.json(
        {
          success: false,
          error: "Google email is not verified. Please verify your email with Google and try again.",
        },
        { status: 403 }
      );
    }

    const oauthProvider = "google";
    const oauthSub = payload.sub;
    const email = payload.email.toLowerCase();

    const existingLinked = await prisma.customer.findFirst({
      where: { oauthProvider, oauthSub },
    });

    if (existingLinked) {
      if (isCustomerBlocked(existingLinked)) {
        return NextResponse.json(blockedCustomerResponse(), { status: 403 });
      }
      if (isCustomerDeactivated(existingLinked)) {
        return NextResponse.json(
          deactivatedCustomerResponse({
            canReactivate: false,
            reactivatesUntil: null,
          }),
          { status: 403 }
        );
      }
      const token = issueCustomerJwt(existingLinked);
      return NextResponse.json({
        success: true,
        message: "Login successful",
        token,
        customer: customerPayload(existingLinked),
      });
    }

    const existingByEmail = await prisma.customer.findUnique({
      where: { email },
    });
    if (existingByEmail && !existingByEmail.oauthProvider) {
      return NextResponse.json(
        {
          success: false,
          error: "Account already exists with this email. Please login with password.",
        },
        { status: 409 }
      );
    }

    if (existingByEmail?.oauthProvider && existingByEmail.oauthProvider !== "google") {
      return NextResponse.json(
        {
          success: false,
          error:
            "This email is already linked to a different sign-in method. Please use your original login.",
        },
        { status: 409 }
      );
    }

    if (existingByEmail?.oauthProvider === "google" && existingByEmail.oauthSub === oauthSub) {
      if (isCustomerBlocked(existingByEmail)) {
        return NextResponse.json(blockedCustomerResponse(), { status: 403 });
      }
      if (isCustomerDeactivated(existingByEmail)) {
        return NextResponse.json(
          deactivatedCustomerResponse({
            canReactivate: false,
            reactivatesUntil: null,
          }),
          { status: 403 }
        );
      }
      const token = issueCustomerJwt(existingByEmail);
      return NextResponse.json({
        success: true,
        message: "Login successful",
        token,
        customer: customerPayload(existingByEmail),
      });
    }

    const randomPassword = crypto.randomBytes(24).toString("base64url");
    const hashedPassword = await bcrypt.hash(randomPassword, 12);

    const firstName =
      (payload.given_name || payload.name?.split(" ")[0] || "Customer").slice(0, 60);
    const lastName =
      (payload.family_name || payload.name?.split(" ").slice(1).join(" ") || "")
        .trim()
        .slice(0, 60);

    const customer = await prisma.customer.create({
      data: {
        firstName,
        lastName,
        email,
        phone: "",
        password: hashedPassword,
        photo: (payload.picture as string | undefined) || null,
        oauthProvider,
        oauthSub,
        registrationSource,
      },
    });

    const token = issueCustomerJwt(customer);
    return NextResponse.json({
      success: true,
      message: "Login successful",
      token,
      customer: customerPayload(customer),
    });
  } catch (error: unknown) {
    console.error("Google OAuth error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Sign in with Google failed. Please try again or use email login.",
        ...(process.env.NODE_ENV !== "production" && error instanceof Error
          ? { details: error.message }
          : {}),
      },
      { status: 500 }
    );
  }
}
