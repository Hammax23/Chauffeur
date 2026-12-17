import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import jwt from "jsonwebtoken";
import { getAppJwtSecret } from "@/lib/app-jwt-secret";
import { customerInactiveHttpResponse } from "@/lib/customer-auth";
import {
  destroyOurCustomerPhoto,
  isAllowedCustomerPhotoUrl,
} from "@/lib/customer-photo";

function getCustomerFromToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  try {
    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, getAppJwtSecret()) as { id: string; email: string; type: string };
    if (decoded.type !== "customer") return null;
    return decoded;
  } catch {
    return null;
  }
}

// GET - Get customer profile
export async function GET(req: NextRequest) {
  try {
    const tokenData = getCustomerFromToken(req);
    if (!tokenData) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const customer = await prisma.customer.findUnique({
      where: { id: tokenData.id },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        city: true,
        photo: true,
        accountStatus: true,
        deactivatedAt: true,
        oauthProvider: true,
        createdAt: true,
      },
    });

    if (!customer) {
      return NextResponse.json(
        { success: false, error: "Customer not found" },
        { status: 404 }
      );
    }

    const inactive = customerInactiveHttpResponse(customer);
    if (inactive) {
      return NextResponse.json(inactive.body, { status: inactive.status });
    }

    const { accountStatus: _s, deactivatedAt: _d, oauthProvider: _o, ...safeCustomer } = customer;
    return NextResponse.json({ success: true, customer: safeCustomer });
  } catch (error) {
    console.error("Profile fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch profile" },
      { status: 500 }
    );
  }
}

// PATCH - Update customer profile (name / city / photo only — phone requires OTP)
export async function PATCH(req: NextRequest) {
  try {
    const tokenData = getCustomerFromToken(req);
    if (!tokenData) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const existing = await prisma.customer.findUnique({
      where: { id: tokenData.id },
      select: {
        id: true,
        photo: true,
        accountStatus: true,
        deactivatedAt: true,
        oauthProvider: true,
      },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Customer not found" },
        { status: 404 }
      );
    }
    const inactive = customerInactiveHttpResponse(existing);
    if (inactive) {
      return NextResponse.json(inactive.body, { status: inactive.status });
    }

    const body = await req.json();
    const { firstName, lastName, city, photo } = body;
    // Intentionally ignore `phone` on this endpoint (even if a stale client sends it).
    // Phone is identity-sensitive and may only change via /customer/phone/verify-otp.

    const updateData: Record<string, string | null> = {};
    if (typeof firstName === "string" && firstName.trim()) {
      updateData.firstName = firstName.trim();
    }
    if (typeof lastName === "string" && lastName.trim()) {
      updateData.lastName = lastName.trim();
    }
    if (city !== undefined) {
      updateData.city = typeof city === "string" ? city.trim() || null : null;
    }

    let nextPhoto: string | null | undefined;
    if (photo !== undefined) {
      if (photo === null || photo === "") {
        nextPhoto = null;
        updateData.photo = null;
      } else if (typeof photo === "string" && isAllowedCustomerPhotoUrl(photo)) {
        nextPhoto = photo.trim();
        updateData.photo = nextPhoto;
      } else {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid profile photo. Upload a photo from Account settings.",
          },
          { status: 400 }
        );
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { success: false, error: "No profile fields to update." },
        { status: 400 }
      );
    }

    const customer = await prisma.customer.update({
      where: { id: tokenData.id },
      data: updateData,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        city: true,
        photo: true,
      },
    });

    // Drop previous Cloudinary asset when replaced or removed (OAuth avatars left alone).
    if (
      nextPhoto !== undefined &&
      existing.photo &&
      existing.photo !== nextPhoto
    ) {
      void destroyOurCustomerPhoto(existing.photo);
    }

    return NextResponse.json({
      success: true,
      message: "Profile updated successfully",
      customer,
    });
  } catch (error) {
    console.error("Profile update error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update profile" },
      { status: 500 }
    );
  }
}
