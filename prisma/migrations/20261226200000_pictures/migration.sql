-- Every demo video had the same plain disc for a picture. Without it, each shows
-- its own drawing (src/lib/art.ts). Pictures that staff added are not touched.
UPDATE "Video" SET "thumbnailUrl" = NULL WHERE "thumbnailUrl" IN (
  '/api/images/6b2999fe-df51-b31e-0826-8e11b7f889b8.jpg',
  '/api/images/a5b7a6d5-3beb-5fe6-8a63-35e4aa893d10.jpg',
  '/api/images/5cf023e0-d355-4dce-bc5d-952dbb1fc3e1.jpg',
  '/api/images/ad72a795-7551-196f-37f9-9e971fa3097a.jpg',
  '/api/images/148e0745-b694-3d04-a884-467bfb2beb3a.jpg',
  '/api/images/0cb4865a-0647-48ce-0725-f4d9395ab2dc.jpg',
  '/api/images/669e3410-64c9-55bc-2855-7c5f7eb6de04.jpg',
  '/api/images/3b0e1040-44f4-0bee-f277-86ce787949eb.jpg',
  '/api/images/edb9280b-f8ff-5408-6fbb-192ddf3ea13d.jpg',
  '/api/images/be6b2983-3e2b-6db3-7c0a-b577b396617c.jpg',
  '/api/images/d17f6b56-2f7f-c93c-fe7e-06b2423b80ec.jpg',
  '/api/images/1a2072df-5b89-5495-287a-466ffdc2f619.jpg',
  '/api/images/6c376f57-ab65-0d30-6cf0-603bbdd5e644.jpg',
  '/api/images/9fe3852f-09e2-8270-8a31-f21aae478cd4.jpg'
);

-- A drawing of each person's field, for those who have no photo yet.
UPDATE "TeamMember" SET "photoUrl" = '/art/team-design.svg' WHERE "name" = 'Miranda Ting' AND "photoUrl" IS NULL;
UPDATE "TeamMember" SET "photoUrl" = '/art/team-instructor.svg' WHERE "name" = 'Ken Ryu' AND "photoUrl" IS NULL;
UPDATE "TeamMember" SET "photoUrl" = '/art/team-health.svg' WHERE "name" = 'Hannah Mak' AND "photoUrl" IS NULL;
UPDATE "TeamMember" SET "photoUrl" = '/art/team-communication.svg' WHERE "name" = 'Mai Anh Doan' AND "photoUrl" IS NULL;
UPDATE "TeamMember" SET "photoUrl" = '/art/team-impact.svg' WHERE "name" = 'Benny Davidson' AND "photoUrl" IS NULL;
UPDATE "TeamMember" SET "photoUrl" = '/art/team-education.svg' WHERE "name" = 'Larissa Horne' AND "photoUrl" IS NULL;
UPDATE "TeamMember" SET "photoUrl" = '/art/team-software.svg' WHERE "name" = 'Majid Babaei' AND "photoUrl" IS NULL;
