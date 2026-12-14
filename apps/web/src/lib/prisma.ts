import "server-only";

import { PrismaClient } from "@prisma/client";
import { decodeResult } from "@/lib/stored-text";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/** Single shared client — hot reload was spawning many pools (P2024 timeouts). */
function createClient(): PrismaClient {
  const client = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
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
