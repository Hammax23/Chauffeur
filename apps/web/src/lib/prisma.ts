import "server-only";

import { PrismaClient } from "@prisma/client";
import { decodeResult } from "@/lib/stored-text";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Cap the pool so Next/Turbopack hot-reload + parallel routes don't exhaust
 * remote Postgres (P2024). Production keeps a moderate limit.
 */
function datasourceUrl(): string | undefined {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    const isProd = process.env.NODE_ENV === "production";
    if (!u.searchParams.has("connection_limit")) {
      u.searchParams.set("connection_limit", isProd ? "10" : "5");
    }
    if (!u.searchParams.has("pool_timeout")) {
      u.searchParams.set("pool_timeout", "30");
    }
    if (!u.searchParams.has("connect_timeout")) {
      u.searchParams.set("connect_timeout", "15");
    }
    return u.toString();
  } catch {
    return raw;
  }
}

/** Single shared client — hot reload was spawning many pools (P2024 timeouts). */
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
