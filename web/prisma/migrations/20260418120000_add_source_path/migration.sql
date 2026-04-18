-- Split audioPath into sourcePath (original upload) + audioPath (normalized wav)
ALTER TABLE "Transcript" ADD COLUMN "sourcePath" TEXT;

-- Backfill: existing rows only know one path. Treat it as the source for any
-- future retries; normalization will rewrite audioPath on next run.
UPDATE "Transcript" SET "sourcePath" = "audioPath" WHERE "sourcePath" IS NULL;
