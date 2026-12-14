import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyAdminAuth } from "@/lib/admin-auth";
import { buildInvoiceEmailHtml } from "@/lib/invoice-email";
import { parseSnapshot } from "@/lib/invoice-engine";
import { isValidInvoiceViewKey } from "@/lib/invoice-view";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function findInvoice(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isValidInvoiceViewKey(id, req.nextUrl.searchParams.get("k"))) return null;
  const invoice = await prisma.invoice.findUnique({ where: { id } });
  return invoice && invoice.status.toUpperCase() !== "DRAFT" ? invoice : null;
}

/**
 * The view is reported by the page itself (POST), not by this GET, so mail
 * scanners that only fetch links are not counted.
 */
const BEACON = `<script>
(function () {
  function report() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", report);
    fetch(location.href, { method: "POST", keepalive: true });
  }
  document.addEventListener("visibilitychange", report);
  report();
})();
</script>`;

export async function GET(req: NextRequest, ctx: Ctx) {
  const invoice = await findInvoice(req, ctx);
  if (!invoice) return new NextResponse("Invoice not found", { status: 404 });

  const html = buildInvoiceEmailHtml({
    invoiceNumber: invoice.invoiceNumber,
    bookingId: invoice.bookingId,
    snapshot: parseSnapshot(invoice.snapshotJson),
    kind: invoice.kind,
    isWebView: true,
  }).replace("</body>", () => `${BEACON}</body>`);

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const invoice = await findInvoice(req, ctx);
  if (!invoice) return new NextResponse(null, { status: 404 });

  // Staff checking the link must not mark the invoice as seen by the customer.
  if (!(await verifyAdminAuth(req)).authenticated) {
    const now = new Date();
    await prisma.$transaction([
      prisma.invoice.updateMany({
        where: { id: invoice.id, firstViewedAt: null },
        data: { firstViewedAt: now },
      }),
      prisma.invoice.update({
        where: { id: invoice.id },
        data: { lastViewedAt: now, viewCount: { increment: 1 } },
      }),
    ]);
  }
  return new NextResponse(null, { status: 204 });
}
