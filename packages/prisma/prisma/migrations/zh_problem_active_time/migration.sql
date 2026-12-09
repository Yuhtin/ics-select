-- Additive only: three new columns on "ProblemProgress". Existing rows keep
-- every value they have; they start with 0 active seconds, no time at first
-- solve and no last activity.

-- AlterTable
ALTER TABLE "ProblemProgress"
    ADD COLUMN "activeSeconds" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "activeSecondsAtFirstSolve" INTEGER,
    ADD COLUMN "lastActiveAt" TIMESTAMP(3);
