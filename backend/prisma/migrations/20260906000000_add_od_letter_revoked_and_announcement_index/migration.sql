-- AlterTable
ALTER TABLE "ODLetter" ADD COLUMN "revoked" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "EventAnnouncement_eventId_idx" ON "EventAnnouncement"("eventId");
