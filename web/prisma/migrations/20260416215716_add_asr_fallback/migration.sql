-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Transcript" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "folderId" TEXT,
    "title" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "sourceName" TEXT,
    "audioPath" TEXT NOT NULL,
    "language" TEXT,
    "translate" BOOLEAN NOT NULL DEFAULT false,
    "diarize" BOOLEAN NOT NULL DEFAULT false,
    "asrModel" TEXT NOT NULL DEFAULT 'parakeet-1.1b-rnnt-multilingual',
    "asrFallback" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "stage" TEXT,
    "error" TEXT,
    "durationSec" REAL,
    "segments" TEXT,
    "text" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Transcript_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Transcript_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "Folder" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Transcript" ("asrModel", "audioPath", "createdAt", "diarize", "durationSec", "error", "folderId", "id", "language", "progress", "segments", "sourceName", "sourceType", "sourceUrl", "stage", "status", "text", "title", "translate", "updatedAt", "userId") SELECT "asrModel", "audioPath", "createdAt", "diarize", "durationSec", "error", "folderId", "id", "language", "progress", "segments", "sourceName", "sourceType", "sourceUrl", "stage", "status", "text", "title", "translate", "updatedAt", "userId" FROM "Transcript";
DROP TABLE "Transcript";
ALTER TABLE "new_Transcript" RENAME TO "Transcript";
CREATE INDEX "Transcript_userId_createdAt_idx" ON "Transcript"("userId", "createdAt");
CREATE INDEX "Transcript_folderId_idx" ON "Transcript"("folderId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
