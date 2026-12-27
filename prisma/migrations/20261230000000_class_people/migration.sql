-- Who is in each class, and how many people each announcement reached.
-- Only adds; changes no data.
CREATE TABLE "ClassMember" (
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassMember_pkey" PRIMARY KEY ("eventId", "userId")
);

CREATE INDEX "ClassMember_userId_idx" ON "ClassMember"("userId");

ALTER TABLE "ClassMember" ADD CONSTRAINT "ClassMember_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "ScheduleEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassMember" ADD CONSTRAINT "ClassMember_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Announcement" ADD COLUMN "inAppCount" INTEGER,
ADD COLUMN "emailCount" INTEGER;
