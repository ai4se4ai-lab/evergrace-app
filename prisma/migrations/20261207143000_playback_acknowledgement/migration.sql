-- CreateTable
CREATE TABLE "PlaybackAcknowledgement" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "noticeVersion" TEXT NOT NULL,
    "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlaybackAcknowledgement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlaybackAcknowledgement_memberId_videoId_noticeVersion_key" ON "PlaybackAcknowledgement"("memberId", "videoId", "noticeVersion");
CREATE INDEX "PlaybackAcknowledgement_videoId_idx" ON "PlaybackAcknowledgement"("videoId");
ALTER TABLE "PlaybackAcknowledgement" ADD CONSTRAINT "PlaybackAcknowledgement_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlaybackAcknowledgement" ADD CONSTRAINT "PlaybackAcknowledgement_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
