/** Detect Postgres/Prisma pool exhaustion (P2024 timed out, P2037 too many connections). */
export function isPrismaPoolExhausted(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code?: string }).code || "") : "";
  if (code === "P2024" || code === "P2037") return true;
  const message =
    "message" in error ? String((error as { message?: string }).message || "") : String(error);
  return /too many database connections|connection slots|connection pool|P2024|P2037/i.test(
    message
  );
}

export function prismaPoolBusyResponse() {
  return {
    status: 503 as const,
    body: {
      success: false as const,
      error: "Server is busy. Please wait a moment and try again.",
      code: "DB_POOL_BUSY" as const,
    },
  };
}
