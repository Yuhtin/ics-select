-- Additive only: one new table, no existing table touched. The last statement
-- fills the new table from submissions already stored and writes nowhere else.

-- CreateTable
CREATE TABLE "ProblemProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "firstOpenedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "solutionViewedAt" TIMESTAMP(3),
    "firstSolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProblemProgress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProblemProgress_userId_problemId_key" ON "ProblemProgress"("userId", "problemId");

-- CreateIndex
CREATE INDEX "ProblemProgress_problemId_idx" ON "ProblemProgress"("problemId");

-- AddForeignKey
ALTER TABLE "ProblemProgress" ADD CONSTRAINT "ProblemProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemProgress" ADD CONSTRAINT "ProblemProgress_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: one row per member and problem that already has an accepted
-- submission. First solved = the earliest accepted one; first opened = the
-- member's earliest submission on the problem. Inserts nothing when there are
-- no submissions, and skips a pair that already has a row.
INSERT INTO "ProblemProgress" ("id", "userId", "problemId", "firstOpenedAt", "firstSolvedAt", "createdAt", "updatedAt")
SELECT
    'c' || md5(s."userId" || ':' || s."problemId"),
    s."userId",
    s."problemId",
    MIN(s."createdAt"),
    MIN(s."createdAt") FILTER (WHERE s."verdict" = 'ACCEPTED'),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "ProblemSubmission" s
GROUP BY s."userId", s."problemId"
HAVING COUNT(*) FILTER (WHERE s."verdict" = 'ACCEPTED') > 0
ON CONFLICT ("userId", "problemId") DO NOTHING;
