-- The calendar of classes and events. Adds a table; changes nothing else.
CREATE TABLE "ScheduleEvent" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'CLASS',
    "title" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "masterId" TEXT,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "everyWeeks" INTEGER NOT NULL DEFAULT 0,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "repeatUntil" DATE,
    "skipped" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduleEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ScheduleEvent_startsOn_idx" ON "ScheduleEvent"("startsOn");

ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_masterId_fkey"
  FOREIGN KEY ("masterId") REFERENCES "Master"("id") ON DELETE SET NULL ON UPDATE CASCADE;
