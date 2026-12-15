ALTER TABLE "User" ADD COLUMN "monthlyFee" INTEGER;
CREATE TABLE "DriverPayment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "driverId" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "note" TEXT
);
CREATE UNIQUE INDEX "DriverPayment_driverId_period_key" ON "DriverPayment"("driverId", "period");
ALTER TABLE "DriverPayment" ADD CONSTRAINT "DriverPayment_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
