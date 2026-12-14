-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "tripPurpose" TEXT;
ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "companyName" TEXT;
