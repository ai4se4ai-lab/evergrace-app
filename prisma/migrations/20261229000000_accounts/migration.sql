-- Usernames, profile pictures, optional passwords for members, named devices,
-- and email addresses that change only once confirmed. Only adds; changes no data.
ALTER TABLE "User" ADD COLUMN "username" TEXT,
ADD COLUMN "avatar" TEXT,
ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
ALTER TABLE "User" ADD CONSTRAINT "User_username_check" CHECK ("username" ~ '^[a-z][a-z0-9._-]{2,29}$');

ALTER TABLE "Session" ADD COLUMN "userAgent" TEXT,
ADD COLUMN "byLink" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "EmailChange" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "oldEmail" TEXT NOT NULL,
    "newEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "EmailChange_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmailChange_userId_idx" ON "EmailChange"("userId");
CREATE INDEX "EmailChange_oldEmail_idx" ON "EmailChange"("oldEmail");
ALTER TABLE "EmailChange" ADD CONSTRAINT "EmailChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
