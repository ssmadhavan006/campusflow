-- AlterTable
ALTER TABLE "Club" ADD COLUMN "department" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "registrationDeadline" TIMESTAMP(3),
ADD COLUMN "category" TEXT;

-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN "clientScanId" TEXT;
CREATE UNIQUE INDEX "Attendance_clientScanId_key" ON "Attendance"("clientScanId");

-- CreateTable
CREATE TABLE "RevokedAttendance" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "clientScanId" TEXT,
    "revokedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevokedAttendance_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RevokedAttendance_registrationId_key" ON "RevokedAttendance"("registrationId");
CREATE UNIQUE INDEX "RevokedAttendance_clientScanId_key" ON "RevokedAttendance"("clientScanId");
CREATE INDEX "RevokedAttendance_eventId_idx" ON "RevokedAttendance"("eventId");

-- AlterTable
ALTER TABLE "ODLetter" ALTER COLUMN "filePath" DROP NOT NULL,
ADD COLUMN "referenceNumber" TEXT,
ADD COLUMN "academicTerm" TEXT,
ADD COLUMN "revocationReason" TEXT,
ADD COLUMN "revokedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "ODLetter_referenceNumber_key" ON "ODLetter"("referenceNumber");

-- CreateTable
CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX "AuthToken_userId_idx" ON "AuthToken"("userId");
CREATE INDEX "AuthToken_expiresAt_idx" ON "AuthToken"("expiresAt");
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateSequence
CREATE SEQUENCE IF NOT EXISTS "od_reference_seq" START 1;
