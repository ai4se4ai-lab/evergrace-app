import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";
import * as fx from "../setup/fixtures";
import { onServer, PREFIX, recreate, run, urlFor } from "../setup/server";

const FIRST = readFileSync("prisma/migrations/20260802165017_init/migration.sql", "utf8");

describe("OPS-2 migrations", () => {
  it("match schema.prisma exactly", () => {
    const args = ["migrate", "diff", "--from-url", process.env.DATABASE_URL!, "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"];
    expect(() => execFileSync("npx", ["prisma", ...args], { stdio: "pipe" })).not.toThrow();
  });

  it("upgrade a database that was made from init.sql, keeping its data", async () => {
    const old = `${PREFIX}db_upgrade_${process.pid}`;
    await recreate(old);
    await onServer(async (client) => {
      await client.query(FIRST);
      await client.query(`
        INSERT INTO "User" ("id","email","name","plan") VALUES ('u1','a@example.com','Ann','MEMBER');
        INSERT INTO "Category" ("id","name") VALUES ('c1','Balance');
        INSERT INTO "Video" ("id","title","slug","categoryId","intensity","stance","duration","status")
          VALUES ('v1','Old video','old-video','c1','GENTLE','SEATED',600,'PUBLISHED');
        INSERT INTO "Follow" ("id","userId","kind","categoryId","createdAt") VALUES
          ('f1','u1','CATEGORY','c1','2026-01-01'), ('f2','u1','CATEGORY','c1','2026-01-02');
        INSERT INTO "Notification" ("id","userId","videoId","reason","createdAt") VALUES
          ('n1','u1','v1','New in Balance','2026-01-01'), ('n2','u1','v1','New in Balance','2026-01-02');
        INSERT INTO "Progress" ("id","userId","videoId","secondsWatched","percent","updatedAt")
          VALUES ('p1','u1','v1',300,50,'2026-01-03T10:00:00Z');`);
    }, old);

    const upgrade = () => run("tsx", ["scripts/setup-db.ts"], { DATABASE_URL: urlFor(old), SEED: "never" });
    upgrade();
    upgrade(); // Nothing left to do the second time.

    await onServer(async (client) => {
      const rows = async (sql: string) => (await client.query(sql)).rows;
      expect(await rows(`SELECT "id" FROM "Follow"`)).toEqual([{ id: "f1" }]);
      expect(await rows(`SELECT "id","dedupeKey" FROM "Notification" ORDER BY "id"`)).toEqual([
        { id: "n1", dedupeKey: "video-published:v1" },
        { id: "n2", dedupeKey: "n2" },
      ]);
      expect(await rows(`SELECT "secondsWatched","percent" FROM "Progress"`)).toEqual([{ secondsWatched: 300, percent: 50 }]);
      expect(await rows(`SELECT "plan" FROM "User"`)).toEqual([{ plan: "MEMBER" }]);
      expect(await rows(`SELECT "userId","plan","status" FROM "Subscription"`)).toEqual([
        { userId: "u1", plan: "MEMBER", status: "ACTIVE" },
      ]);
      expect(await rows(`SELECT "seconds" FROM "PracticeDay"`)).toEqual([{ seconds: 300 }]);
    }, old);
  });
});

describe("rules the database itself enforces", () => {
  beforeEach(fx.reset);

  it("rejects values outside each list", async () => {
    const person = await fx.member();
    await expect(fx.member({ plan: "GOLD" })).rejects.toThrow();
    await expect(fx.member({ role: "ROOT" })).rejects.toThrow();
    await expect(fx.video({ access: "SECRET" })).rejects.toThrow();
    await expect(fx.video({ duration: 0 })).rejects.toThrow();
    await expect(prisma.moodCheckIn.create({ data: { userId: person.id, score: 6 } })).rejects.toThrow();
  });

  it("allows a follow once, with exactly one target", async () => {
    const [person, cat, teacher] = [await fx.member(), await fx.category(), await fx.master()];
    const follow = (data: object) => prisma.follow.create({ data: { userId: person.id, kind: "CATEGORY", ...data } });
    await follow({ categoryId: cat.id });
    await expect(follow({ categoryId: cat.id })).rejects.toThrow();
    await expect(follow({})).rejects.toThrow();
    await expect(follow({ categoryId: cat.id, masterId: teacher.id })).rejects.toThrow();
  });

  it("removes a member's rows with the member, and a video's with the video", async () => {
    const [person, clip] = [await fx.member(), await fx.video()];
    const rows = { userId: person.id, videoId: clip.id };
    await prisma.progress.create({ data: rows });
    await prisma.savedVideo.create({ data: { ...rows, kind: "liked" } });
    await prisma.notification.create({ data: { ...rows, reason: "New" } });
    await prisma.video.delete({ where: { id: clip.id } });
    expect(await prisma.progress.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
    await prisma.moodCheckIn.create({ data: { userId: person.id, score: 3 } });
    await prisma.user.delete({ where: { id: person.id } });
    expect(await prisma.moodCheckIn.count()).toBe(0);
  });
});
