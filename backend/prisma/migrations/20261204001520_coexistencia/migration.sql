-- CreateEnum
CREATE TYPE "OutboundSource" AS ENUM ('SISTEMA', 'CELULAR');

-- AlterTable
ALTER TABLE "ServiceRequest" ADD COLUMN     "answeredFromPhoneAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OutboundMessage" (
    "id" TEXT NOT NULL,
    "waId" TEXT,
    "clientId" TEXT NOT NULL,
    "requestId" TEXT,
    "source" "OutboundSource" NOT NULL,
    "type" TEXT NOT NULL,
    "text" TEXT,
    "raw" JSONB,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboundMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutboundMessage_waId_key" ON "OutboundMessage"("waId");

-- CreateIndex
CREATE INDEX "OutboundMessage_clientId_sentAt_idx" ON "OutboundMessage"("clientId", "sentAt");

-- AddForeignKey
ALTER TABLE "OutboundMessage" ADD CONSTRAINT "OutboundMessage_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessage" ADD CONSTRAINT "OutboundMessage_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ServiceRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
