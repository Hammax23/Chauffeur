-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "emailOpenedAt" TIMESTAMP(3);
