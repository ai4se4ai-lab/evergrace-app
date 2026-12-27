-- Settings staff have changed from the console. Adds a table; changes nothing else.
CREATE TABLE "Setting" (
    "name" TEXT NOT NULL,
    "sealed" TEXT NOT NULL,
    "changedBy" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("name")
);
