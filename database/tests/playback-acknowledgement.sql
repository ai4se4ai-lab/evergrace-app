BEGIN;
DO $$
DECLARE m text; v text; k text := 'smoke-' || txid_current()::text;
BEGIN
 SELECT id INTO m FROM "User" WHERE role = 'MEMBER' LIMIT 1;
 SELECT id INTO v FROM "Video" LIMIT 1;
 IF m IS NULL OR v IS NULL THEN RAISE EXCEPTION 'Seed a member and video first'; END IF;
 INSERT INTO "PlaybackAcknowledgement" (id,"memberId","videoId","noticeVersion") VALUES (k||'-1',m,v,k||'-intensity-v1');
 BEGIN
  INSERT INTO "PlaybackAcknowledgement" (id,"memberId","videoId","noticeVersion") VALUES (k||'-2',m,v,k||'-intensity-v1');
  RAISE EXCEPTION 'Duplicate should have failed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO "PlaybackAcknowledgement" (id,"memberId","videoId","noticeVersion") VALUES (k||'-3',m,v,k||'-premium-v1'),(k||'-4',m,v,k||'-intensity-v2');
 IF (SELECT count(*) FROM "PlaybackAcknowledgement" WHERE "memberId"=m AND "videoId"=v AND "noticeVersion" LIKE k||'-%') <> 3 THEN RAISE EXCEPTION 'Expected three separate versions'; END IF;
 BEGIN
  INSERT INTO "PlaybackAcknowledgement" (id,"memberId","videoId","noticeVersion") VALUES (k||'-5',k||'-missing-user',v,k);
  RAISE EXCEPTION 'Invalid user should have failed';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 RAISE NOTICE 'PASS: duplicate rejected, distinct versions accepted, invalid user rejected';
END $$;
ROLLBACK;
