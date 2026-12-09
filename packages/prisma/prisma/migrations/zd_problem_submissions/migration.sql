-- Additive only: one new table + two enums, no existing table touched.

-- CreateEnum
CREATE TYPE "ProblemVerdict" AS ENUM ('ACCEPTED', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'RUNTIME_ERROR', 'CONSTRAINT_VIOLATED');

-- CreateEnum
CREATE TYPE "ProblemEvaluationOrigin" AS ENUM ('BROWSER');

-- CreateTable
CREATE TABLE "ProblemSubmission" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "verdict" "ProblemVerdict" NOT NULL,
    "passedCases" INTEGER NOT NULL,
    "totalCases" INTEGER NOT NULL,
    "failedCase" JSONB,
    "batteryHash" TEXT,
    "elapsedMs" INTEGER NOT NULL,
    "evaluatedBy" "ProblemEvaluationOrigin" NOT NULL DEFAULT 'BROWSER',
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProblemSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProblemSubmission_userId_problemId_createdAt_idx" ON "ProblemSubmission"("userId", "problemId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "ProblemSubmission" ADD CONSTRAINT "ProblemSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemSubmission" ADD CONSTRAINT "ProblemSubmission_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
