-- CreateTable
CREATE TABLE "Translation" (
    "id" TEXT NOT NULL,
    "transcriptId" TEXT NOT NULL,
    "targetLang" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "sourceLang" TEXT NOT NULL,
    "segmentsJson" JSONB NOT NULL,
    "tldrShort" TEXT,
    "tldrLong" TEXT,
    "keyPointTitles" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Translation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Translation_transcriptId_idx" ON "Translation"("transcriptId");

-- CreateIndex
CREATE UNIQUE INDEX "Translation_transcriptId_targetLang_provider_key" ON "Translation"("transcriptId", "targetLang", "provider");

-- AddForeignKey
ALTER TABLE "Translation" ADD CONSTRAINT "Translation_transcriptId_fkey" FOREIGN KEY ("transcriptId") REFERENCES "Transcript"("id") ON DELETE CASCADE ON UPDATE CASCADE;
