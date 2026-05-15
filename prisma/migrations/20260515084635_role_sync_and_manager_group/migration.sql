-- AlterTable
ALTER TABLE "BotSettings" ADD COLUMN "wsManagerGroupId" INTEGER;

-- AlterTable
ALTER TABLE "task_ws_user_cache" ADD COLUMN "wsGroupId" INTEGER;
