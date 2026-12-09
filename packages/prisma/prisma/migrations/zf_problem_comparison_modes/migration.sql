-- Additive only: two new values on an existing enum, no table touched.

-- AlterEnum
ALTER TYPE "ProblemComparison" ADD VALUE IF NOT EXISTS 'ANY_ORDER_OUTER';
ALTER TYPE "ProblemComparison" ADD VALUE IF NOT EXISTS 'ANY_ORDER_NESTED';
