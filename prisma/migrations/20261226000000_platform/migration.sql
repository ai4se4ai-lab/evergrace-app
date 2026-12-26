-- Existing databases may hold duplicate follows: the old unique index contained
-- NULLs, so it never rejected any. Keep the oldest of each.
DELETE FROM "Follow" f USING "Follow" older
WHERE f."userId" = older."userId"
  AND f."kind" = older."kind"
  AND f."categoryId" IS NOT DISTINCT FROM older."categoryId"
  AND f."masterId" IS NOT DISTINCT FROM older."masterId"
  AND f."levelId" IS NOT DISTINCT FROM older."levelId"
  AND (older."createdAt", older."id") < (f."createdAt", f."id");

-- DropIndex
DROP INDEX "Follow_userId_idx";

-- DropIndex
DROP INDEX "Follow_userId_kind_categoryId_masterId_levelId_key";

-- AlterTable
ALTER TABLE "MagicLinkToken" ADD COLUMN     "pending" JSONB,
ADD COLUMN     "redirectTo" TEXT;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "dedupeKey" TEXT,
ADD COLUMN     "title" TEXT,
ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'VIDEO_PUBLISHED',
ALTER COLUMN "videoId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Progress" ADD COLUMN     "lastHeartbeatAt" TIMESTAMP(3),
ADD COLUMN     "positionSeconds" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "intensityClearedAt" TIMESTAMP(3),
ADD COLUMN     "notifyEmail" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notifyInApp" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "suspendedAt" TIMESTAMP(3),
ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'UTC';

-- AlterTable
ALTER TABLE "Video" ADD COLUMN     "earlyAccessUntil" TIMESTAMP(3),
ADD COLUMN     "levelOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "mediaError" TEXT,
ADD COLUMN     "mediaKey" TEXT,
ADD COLUMN     "publishOnReady" BOOLEAN NOT NULL DEFAULT true;

-- Backfill notification keys before the column becomes required and unique. The
-- first notice per member and video takes the key new publishes use, so an old
-- video is not announced again; any duplicate keeps a key of its own.
UPDATE "Notification" n SET "dedupeKey" = CASE
    WHEN r.rn = 1 THEN 'video-published:' || n."videoId" ELSE n."id" END
FROM (SELECT "id", row_number() OVER (PARTITION BY "userId", "videoId" ORDER BY "createdAt", "id") rn
      FROM "Notification") r
WHERE r."id" = n."id";
ALTER TABLE "Notification" ALTER COLUMN "dedupeKey" SET NOT NULL;

-- CreateTable
CREATE TABLE "StaffToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "purpose" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3),
    "pendingPlan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessedWebhook" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "dedupeKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventDelivery" (
    "eventId" TEXT NOT NULL,
    "subscriber" TEXT NOT NULL,
    "result" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventDelivery_pkey" PRIMARY KEY ("eventId","subscriber")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "audienceValue" TEXT,
    "audienceLabel" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticeDay" (
    "userId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PracticeDay_pkey" PRIMARY KEY ("userId","videoId","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffToken_tokenHash_key" ON "StaffToken"("tokenHash");

-- CreateIndex
CREATE INDEX "StaffToken_email_idx" ON "StaffToken"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_userId_key" ON "Subscription"("userId");

-- CreateIndex
CREATE INDEX "Subscription_currentPeriodEnd_idx" ON "Subscription"("currentPeriodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_externalId_key" ON "Invoice"("externalId");

-- CreateIndex
CREATE INDEX "Invoice_userId_createdAt_idx" ON "Invoice"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_dedupeKey_key" ON "OutboxEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_availableAt_idx" ON "OutboxEvent"("status", "availableAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "PracticeDay_userId_day_idx" ON "PracticeDay"("userId", "day");

-- CreateIndex
CREATE INDEX "Follow_categoryId_idx" ON "Follow"("categoryId");

-- CreateIndex
CREATE INDEX "Follow_masterId_idx" ON "Follow"("masterId");

-- CreateIndex
CREATE INDEX "Follow_levelId_idx" ON "Follow"("levelId");

-- CreateIndex
CREATE UNIQUE INDEX "Follow_userId_categoryId_key" ON "Follow"("userId", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Follow_userId_masterId_key" ON "Follow"("userId", "masterId");

-- CreateIndex
CREATE UNIQUE INDEX "Follow_userId_levelId_key" ON "Follow"("userId", "levelId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventDelivery" ADD CONSTRAINT "EventDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OutboxEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeDay" ADD CONSTRAINT "PracticeDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeDay" ADD CONSTRAINT "PracticeDay_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Carry existing data into the new tables.
UPDATE "Progress" SET "positionSeconds" = "secondsWatched";

INSERT INTO "PracticeDay" ("userId", "videoId", "day", "seconds")
SELECT "userId", "videoId", "updatedAt"::date, "secondsWatched" FROM "Progress" WHERE "secondsWatched" > 0;

INSERT INTO "Subscription" ("id", "userId", "provider", "plan", "status", "currentPeriodEnd", "updatedAt")
SELECT 'legacy_' || "id", "id",
       CASE WHEN "stripeSubscriptionId" IS NULL THEN 'local' ELSE 'stripe' END,
       "plan", 'ACTIVE', CURRENT_TIMESTAMP + INTERVAL '30 days', CURRENT_TIMESTAMP
FROM "User" WHERE "role" = 'MEMBER' AND "plan" <> 'BASIC';

-- Enumerated values, enforced by the database as well as by Zod.
ALTER TABLE "User" ADD CONSTRAINT "User_role_check" CHECK ("role" IN ('MEMBER','ADMIN'));
ALTER TABLE "User" ADD CONSTRAINT "User_plan_check" CHECK ("plan" IN ('BASIC','MEMBER','PREMIUM'));
ALTER TABLE "User" ADD CONSTRAINT "User_track_check" CHECK ("track" IN ('SEATED','SUPPORTED','ACTIVE'));
ALTER TABLE "Video" ADD CONSTRAINT "Video_access_check" CHECK ("access" IN ('FREE','MEMBERS','PREMIUM'));
ALTER TABLE "Video" ADD CONSTRAINT "Video_status_check" CHECK ("status" IN ('DRAFT','PROCESSING','PUBLISHED','FAILED'));
ALTER TABLE "Video" ADD CONSTRAINT "Video_intensity_check" CHECK ("intensity" IN ('GENTLE','MODERATE'));
ALTER TABLE "Video" ADD CONSTRAINT "Video_stance_check" CHECK ("stance" IN ('SEATED','SUPPORTED','FREE_STANDING'));
ALTER TABLE "Video" ADD CONSTRAINT "Video_duration_check" CHECK ("duration" > 0);
ALTER TABLE "MoodCheckIn" ADD CONSTRAINT "MoodCheckIn_score_check" CHECK ("score" BETWEEN 1 AND 5);
ALTER TABLE "SavedVideo" ADD CONSTRAINT "SavedVideo_kind_check" CHECK ("kind" IN ('subscribed','liked','favorite'));
ALTER TABLE "Progress" ADD CONSTRAINT "Progress_percent_check" CHECK ("percent" BETWEEN 0 AND 100);
ALTER TABLE "Progress" ADD CONSTRAINT "Progress_secondsWatched_check" CHECK ("secondsWatched" >= 0);
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_plan_check" CHECK ("plan" IN ('BASIC','MEMBER','PREMIUM'));
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_status_check" CHECK ("status" IN ('ACTIVE','PAST_DUE','CANCELED'));
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_provider_check" CHECK ("provider" IN ('local','stripe','comp'));
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_pendingPlan_check" CHECK ("pendingPlan" IN ('BASIC','MEMBER'));
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_status_check" CHECK ("status" IN ('PENDING','DONE','DEAD'));
ALTER TABLE "Follow" ADD CONSTRAINT "Follow_one_target_check" CHECK (
  ("kind" = 'CATEGORY' AND "categoryId" IS NOT NULL AND "masterId" IS NULL AND "levelId" IS NULL) OR
  ("kind" = 'MASTER'   AND "masterId"   IS NOT NULL AND "categoryId" IS NULL AND "levelId" IS NULL) OR
  ("kind" = 'LEVEL'    AND "levelId"    IS NOT NULL AND "categoryId" IS NULL AND "masterId" IS NULL));
