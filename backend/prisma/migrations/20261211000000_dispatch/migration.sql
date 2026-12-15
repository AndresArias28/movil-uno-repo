CREATE TYPE "Role" AS ENUM ('ADMIN', 'CONDUCTOR');

CREATE TABLE "User" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "phone" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "movilNumber" TEXT,
  "plate" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

ALTER TABLE "ServiceRequest" ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "assignedDriverId" TEXT,
  ADD COLUMN "assignedAt" TIMESTAMP(3),
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "finishedAt" TIMESTAMP(3);
CREATE INDEX "ServiceRequest_assignedDriverId_createdAt_idx" ON "ServiceRequest"("assignedDriverId", "createdAt");
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_assignedDriverId_fkey" FOREIGN KEY ("assignedDriverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "RequestInterest" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "requestId" TEXT NOT NULL,
  "driverId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "RequestInterest_requestId_driverId_key" ON "RequestInterest"("requestId", "driverId");
ALTER TABLE "RequestInterest" ADD CONSTRAINT "RequestInterest_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ServiceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequestInterest" ADD CONSTRAINT "RequestInterest_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "ServiceRequest" SET "status" = 'PUBLICADA', "publishedAt" = "createdAt" WHERE "status" = 'NUEVA';
