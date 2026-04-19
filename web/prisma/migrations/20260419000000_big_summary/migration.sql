-- AlterTable: replace summary String? with summaryJson Json? + actionsState Json?
ALTER TABLE "Transcript" DROP COLUMN "summary";

-- AddColumn
ALTER TABLE "Transcript" ADD COLUMN "summaryJson" JSONB;

-- AddColumn
ALTER TABLE "Transcript" ADD COLUMN "actionsState" JSONB;
