import "server-only";

import { PrismaClient } from "@prisma/client";
import { decodeResult } from "@/lib/stored-text";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Cap the pool so Next/Turbopack hot-reload + parallel routes don't exhaust
 * remote Postgres (P2024 / P2037 "remaining connection slots…SUPERUSER").
 *
 * Dev always forces a tiny limit (overrides DATABASE_URL) because Turbopack
 * can keep multiple module graphs alive briefly — each with its own pool.
 */
function datasourceUrl(): string | undefined {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    const isProd = process.env.NODE_ENV === "production";
    if (!isProd) {
      // Force low — ignore a higher connection_limit baked into .env.local
      u.searchParams.set("connection_limit", "2");
    } else {
      const existing = Number(u.searchParams.get("connection_limit") || "8");
      const capped = Number.isFinite(existing) ? Math.min(Math.max(existing, 1), 8) : 8;
      u.searchParams.set("connection_limit", String(capped));
    }
    if (!u.searchParams.has("pool_timeout")) {
      u.searchParams.set("pool_timeout", "20");
    }
    if (!u.searchParams.has("connect_timeout")) {
      u.searchParams.set("connect_timeout", "10");
    }
    return u.toString();
  } catch {
    return raw;
  }
}

/** Single shared client — hot reload was spawning many pools (P2024/P2037). */
function createClient(): PrismaClient {
  const url = datasourceUrl();
  const client = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    ...(url ? { datasources: { db: { url } } } : {}),
  });
  // This file is also bundled into the Edge middleware, where $use throws and no query runs.
  if (process.env.NEXT_RUNTIME !== "edge") {
    client.$use(async (params, next) => decodeResult(params.model, await next(params)));
  }
  return client;
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;
