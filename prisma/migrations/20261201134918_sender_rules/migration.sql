-- CreateEnum
CREATE TYPE "SenderRuleKind" AS ENUM ('WATCH', 'IGNORE');

-- CreateTable
CREATE TABLE "SenderRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "SenderRuleKind" NOT NULL,
    "pattern" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SenderRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SenderRule_userId_kind_pattern_key" ON "SenderRule"("userId", "kind", "pattern");

-- AddForeignKey
ALTER TABLE "SenderRule" ADD CONSTRAINT "SenderRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
