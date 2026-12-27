-- The journal: drafts and scheduled posts, tags, authors and picture captions.
ALTER TABLE "BlogPost"
  ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "coverCaption" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "authorId" TEXT,
  ALTER COLUMN "publishedAt" DROP NOT NULL,
  ALTER COLUMN "publishedAt" DROP DEFAULT;

-- Otherwise every existing post would say it was updated today.
UPDATE "BlogPost" SET "updatedAt" = "publishedAt";

CREATE INDEX "BlogPost_publishedAt_idx" ON "BlogPost"("publishedAt");

ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
