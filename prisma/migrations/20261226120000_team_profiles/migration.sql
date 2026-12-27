-- The same details for everyone on the About page.
ALTER TABLE "TeamMember" ADD COLUMN "position" TEXT NOT NULL DEFAULT '';
ALTER TABLE "TeamMember" ADD COLUMN "background" TEXT NOT NULL DEFAULT '';
ALTER TABLE "TeamMember" ADD COLUMN "focus" TEXT NOT NULL DEFAULT '';

-- Fill in the people a site already has. Matching the original bio leaves
-- anyone that staff have since rewritten alone.
UPDATE "TeamMember" SET
  "role" = 'Lead UX & Accessibility Designer',
  "position" = 'Associate Professor, Interactive Design · UFV Graphic + Digital Design',
  "bio" = 'Designs every screen around older eyes and hands — big targets, calm color, and no dead ends.',
  "background" = 'Co-founded the design agency ZenHouse Media in 2009 and led user experience for Granville Island Works.',
  "focus" = 'User experience, responsive web design, front-end development'
WHERE "name" = 'Miranda Ting' AND "bio" = 'Designs every screen around older eyes and hands — big targets, calm color, and no dead ends.';
UPDATE "TeamMember" SET
  "role" = 'Head Martial Arts Instructor',
  "position" = 'Instructor, Tai Chi & Balance · EverGrace',
  "bio" = 'Adapts traditional Jujutsu, Tai Chi, and Qigong into safe, gentle movements anyone can follow.',
  "background" = 'Draws on three traditional arts, and teaches EverGrace sessions on seated balance and Tai Chi weight shifts.',
  "focus" = 'Jujutsu, Tai Chi, Qigong'
WHERE "name" = 'Ken Ryu' AND "bio" = 'Adapts traditional Jujutsu, Tai Chi, and Qigong into safe, gentle movements anyone can follow.';
UPDATE "TeamMember" SET
  "role" = 'Health & Safety Lead',
  "position" = 'Assistant Professor, Nursing · UFV Faculty of Health Sciences',
  "bio" = 'Built the health check-in that keeps every session matched to your body and abilities.',
  "background" = 'Registered nurse with clinical experience in pediatric medical, surgical, and mental health care.',
  "focus" = 'Pediatrics, neonatology, communication'
WHERE "name" = 'Hannah Mak, RN' AND "bio" = 'Built the health check-in that keeps every session matched to your body and abilities.';
UPDATE "TeamMember" SET
  "role" = 'Communications & Pedagogy',
  "position" = 'Associate Professor · UFV School of Communication',
  "bio" = 'Writes clear, warm instruction so techniques are easy to understand and repeat at home.',
  "background" = 'Former journalist and public relations manager, with a PhD from the University of Waikato.',
  "focus" = 'Public relations, financial communication, international education'
WHERE "name" = 'Dr. Mai Anh Doan' AND "bio" = 'Writes clear, warm instruction so techniques are easy to understand and repeat at home.';
UPDATE "TeamMember" SET
  "role" = 'Community Impact',
  "position" = 'Assistant Professor · UFV School of Business',
  "bio" = 'Measures how the program strengthens balance, confidence, and connection over time.',
  "background" = 'Management consultant and marketing researcher, with a PhD from Bharathiar University.',
  "focus" = 'Customer behaviour, decision science, green real estate'
WHERE "name" = 'Dr. Benny Davidson' AND "bio" = 'Measures how the program strengthens balance, confidence, and connection over time.';
UPDATE "TeamMember" SET
  "role" = 'Grant Lead',
  "position" = 'Experiential Education Coordinator · UFV Centre for Experiential and Career Education',
  "bio" = 'Led the grant application that made this project possible.',
  "background" = 'Joined UFV’s History department in 2004, teaching political and cultural history.',
  "focus" = 'Experiential learning, community partnerships, student research'
WHERE "name" = 'Larissa Horne' AND "bio" = 'Led the grant application that made this project possible.';
UPDATE "TeamMember" SET
  "role" = 'Development Lead',
  "position" = 'Assistant Professor · UFV School of Computing',
  "bio" = 'Led the development team with students of COMP 370.',
  "background" = 'Software engineering researcher with a PhD from Queen’s University and an ACM SIGSOFT Distinguished Paper Award.',
  "focus" = 'Model-driven engineering, empirical software engineering, AI for software engineering'
WHERE "name" = 'Dr. Majid Babaei' AND "bio" = 'Led the development team with students of COMP 370. His work lies at the intersection of software engineering, distributed systems, and intelligent performance analytics.';

-- Names without titles, for everyone alike.
UPDATE "TeamMember" SET "name" = 'Hannah Mak' WHERE "name" = 'Hannah Mak, RN';
UPDATE "TeamMember" SET "name" = 'Mai Anh Doan' WHERE "name" = 'Dr. Mai Anh Doan';
UPDATE "TeamMember" SET "name" = 'Benny Davidson' WHERE "name" = 'Dr. Benny Davidson';
UPDATE "TeamMember" SET "name" = 'Majid Babaei' WHERE "name" = 'Dr. Majid Babaei';
