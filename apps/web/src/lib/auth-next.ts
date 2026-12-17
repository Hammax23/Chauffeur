/**
 * Safe post-login redirect: same-origin relative path only (open-redirect safe).
 * Examples: /reservation, /account/rides, /reservation?mode=distance
 */
export function safeAuthNextPath(
  raw: string | null | undefined,
  fallback = "/account"
): string {
  const next = String(raw || "").trim();
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("://")) {
    return fallback;
  }
  if (next.includes("\\") || next.includes("\n") || next.includes("\r")) {
    return fallback;
  }
  return next;
}
