import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getAppJwtSecret } from "@/lib/app-jwt-secret";
import { siteBaseUrl } from "@/lib/invoice-format";

/** Unguessable per-invoice key, derived so nothing extra needs storing. */
function viewKey(invoiceId: string): string {
  return createHmac("sha256", getAppJwtSecret()).update(`invoice-view:${invoiceId}`).digest("base64url");
}

export function isValidInvoiceViewKey(invoiceId: string, key: string | null): boolean {
  const expected = Buffer.from(viewKey(invoiceId));
  const given = Buffer.from(key || "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Link placed in invoice emails. */
export function invoiceViewUrl(invoiceId: string): string {
  return `${siteBaseUrl()}/api/invoice-view/${encodeURIComponent(invoiceId)}?k=${viewKey(invoiceId)}`;
}

/** Invisible image placed in invoice emails to record that they were opened. */
export function invoiceOpenPixelUrl(invoiceId: string): string {
  return `${siteBaseUrl()}/api/invoice-view/${encodeURIComponent(invoiceId)}/open?k=${viewKey(invoiceId)}`;
}
