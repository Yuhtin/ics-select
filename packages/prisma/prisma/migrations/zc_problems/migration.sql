-- Additive only: two new tables + two enums, no existing table touched.

-- CreateEnum
CREATE TYPE "ProblemComparison" AS ENUM ('EXACT');

-- CreateEnum
CREATE TYPE "ProblemHarness" AS ENUM ('FUNCTION');

-- CreateTable
CREATE TABLE "Problem" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "libraryItemId" TEXT,
    "statement" TEXT NOT NULL,
    "functionName" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "returnType" TEXT NOT NULL,
    "starterCode" TEXT NOT NULL,
    "comparison" "ProblemComparison" NOT NULL DEFAULT 'EXACT',
    "harness" "ProblemHarness" NOT NULL DEFAULT 'FUNCTION',
    "wave" INTEGER NOT NULL DEFAULT 1,
    "hints" JSONB NOT NULL DEFAULT '[]',
    "solutionCode" TEXT NOT NULL,
    "solutionExplanation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Problem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProblemTestCase" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "args" JSONB NOT NULL,
    "expected" JSONB NOT NULL,
    "isExample" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ProblemTestCase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Problem_slug_key" ON "Problem"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Problem_libraryItemId_key" ON "Problem"("libraryItemId");

-- CreateIndex
CREATE UNIQUE INDEX "ProblemTestCase_problemId_order_key" ON "ProblemTestCase"("problemId", "order");

-- AddForeignKey
ALTER TABLE "Problem" ADD CONSTRAINT "Problem_libraryItemId_fkey" FOREIGN KEY ("libraryItemId") REFERENCES "LibraryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemTestCase" ADD CONSTRAINT "ProblemTestCase_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
