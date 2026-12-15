/** Client-safe referral code normalize (no Prisma / server-only deps). */

export function normalizeReferralCode(input: unknown): string {
  return String(input || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
}
