-- 时间统计支持归档（仅管理员可见、不可再投票）
ALTER TABLE "TimePoll" ADD COLUMN "isArchived" BOOLEAN NOT NULL DEFAULT false;
