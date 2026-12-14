import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { isValidInvoiceViewKey } from "@/lib/invoice-view";

export const dynamic = "force-dynamic";

/** 1×1 transparent GIF: invoice emails load it when the recipient opens them. */
const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    if (
      isValidInvoiceViewKey(id, req.nextUrl.searchParams.get("k")) &&
      !(await verifyAdminAuth(req)).authenticated
    ) {
      // First open only.
      await prisma.invoice.updateMany({
        where: { id, emailOpenedAt: null, status: { not: "DRAFT" } },
        data: { emailOpenedAt: new Date() },
      });
    }
  } catch (e) {
    console.error("[invoice-open]", e);
  }
  // Always the same image, so the address reveals nothing and the email never shows a broken one.
  return new NextResponse(PIXEL, {
    headers: { "Content-Type": "image/gif", "Cache-Control": "private, no-store" },
  });
}
