-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('ENVIADO', 'ENTREGADO', 'LEIDO', 'FALLIDO');

-- AlterTable
ALTER TABLE "OutboundMessage" ADD COLUMN     "deliveryStatus" "DeliveryStatus",
ADD COLUMN     "deliveryStatusAt" TIMESTAMP(3),
ADD COLUMN     "errorCode" INTEGER;
