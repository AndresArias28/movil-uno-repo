-- AlterTable
ALTER TABLE "ServiceRequest" ADD COLUMN     "phoneNumberId" TEXT;

-- AlterTable
ALTER TABLE "InboundMessage" ADD COLUMN     "phoneNumberId" TEXT;

-- AlterTable
ALTER TABLE "OutboundMessage" ADD COLUMN     "phoneNumberId" TEXT;
