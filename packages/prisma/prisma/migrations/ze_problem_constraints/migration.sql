-- Additive only: one nullable column. Existing problems keep NULL (no constraints).

-- AlterTable
ALTER TABLE "Problem" ADD COLUMN "constraints" JSONB;
