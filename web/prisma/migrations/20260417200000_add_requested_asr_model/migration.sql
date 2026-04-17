-- AlterTable
ALTER TABLE "Transcript" ADD COLUMN "requestedAsrModel" TEXT NOT NULL DEFAULT 'parakeet-1.1b-rnnt-multilingual';

-- Preserve original model selection for rows that never fell back. Rows with
-- asrFallback=true already had asrModel overwritten to the fallback model, so
-- the pre-migration value is lost; we leave those at the DEFAULT, which is
-- the catalog default and therefore the most likely original selection.
UPDATE "Transcript" SET "requestedAsrModel" = "asrModel" WHERE "asrFallback" = false;
