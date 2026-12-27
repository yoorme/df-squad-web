BEGIN;

-- CreateTable
CREATE TABLE "TimePoll" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT,

    CONSTRAINT "TimePoll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimePollOption" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "slot" VARCHAR(16) NOT NULL,

    CONSTRAINT "TimePollOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeVote" (
    "optionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "TimeVote_pkey" PRIMARY KEY ("optionId","userId")
);

-- CreateIndex
CREATE INDEX "TimePoll_createdAt_id_idx" ON "TimePoll"("createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TimePollOption_pollId_slot_key" ON "TimePollOption"("pollId", "slot");

-- CreateIndex
CREATE INDEX "TimeVote_userId_idx" ON "TimeVote"("userId");

-- AddForeignKey
ALTER TABLE "TimePoll" ADD CONSTRAINT "TimePoll_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimePollOption" ADD CONSTRAINT "TimePollOption_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "TimePoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeVote" ADD CONSTRAINT "TimeVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "TimePollOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeVote" ADD CONSTRAINT "TimeVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
