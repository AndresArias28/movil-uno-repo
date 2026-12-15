-- Fase 2: la solicitud se publica a los conductores, ellos se reportan y la administradora asigna.
ALTER TABLE "ServiceRequest" ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "assignedDriverId" TEXT,
  ADD COLUMN "assignedAt" TIMESTAMP(3),
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "finishedAt" TIMESTAMP(3);
CREATE INDEX "ServiceRequest_assignedDriverId_createdAt_idx" ON "ServiceRequest"("assignedDriverId", "createdAt");
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_assignedDriverId_fkey" FOREIGN KEY ("assignedDriverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "RequestInterest" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestInterest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RequestInterest_requestId_driverId_key" ON "RequestInterest"("requestId", "driverId");
ALTER TABLE "RequestInterest" ADD CONSTRAINT "RequestInterest_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ServiceRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RequestInterest" ADD CONSTRAINT "RequestInterest_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Fase 3: pagos de la mensualidad de los conductores.
CREATE TABLE "DriverPayment" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "DriverPayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DriverPayment_driverId_period_key" ON "DriverPayment"("driverId", "period");
ALTER TABLE "DriverPayment" ADD CONSTRAINT "DriverPayment_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Las solicitudes abiertas de la fase 1 pasan a estar publicadas, para que los conductores las vean.
UPDATE "ServiceRequest" SET "status" = 'PUBLICADA', "publishedAt" = "createdAt" WHERE "status" = 'NUEVA';
