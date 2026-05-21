-- Add wsId to task_ws_user_cache
ALTER TABLE "task_ws_user_cache" ADD COLUMN "wsId" TEXT;

-- Add approver fields to task_approvals
ALTER TABLE "task_approvals" ADD COLUMN "approverWsUserId" TEXT;
ALTER TABLE "task_approvals" ADD COLUMN "approverName" TEXT;

-- Create team_approvers table
CREATE TABLE "team_approvers" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "wsGroupId" TEXT NOT NULL,
    "wsUserId" TEXT NOT NULL
);
CREATE UNIQUE INDEX "team_approvers_wsGroupId_wsUserId_key" ON "team_approvers"("wsGroupId", "wsUserId");

-- Redefine BotSettings to drop wsManagerRoles
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BotSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "scanCronExpr" TEXT NOT NULL DEFAULT '0 20 * * *',
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Kyiv',
    "wsDomain" TEXT,
    "wsAdminKey" TEXT,
    "aiProvider" TEXT NOT NULL DEFAULT 'anthropic',
    "aiModel" TEXT,
    "aiApiKey" TEXT
);
INSERT INTO "new_BotSettings" ("aiApiKey", "aiModel", "aiProvider", "id", "scanCronExpr", "timezone", "wsAdminKey", "wsDomain")
    SELECT "aiApiKey", "aiModel", "aiProvider", "id", "scanCronExpr", "timezone", "wsAdminKey", "wsDomain" FROM "BotSettings";
DROP TABLE "BotSettings";
ALTER TABLE "new_BotSettings" RENAME TO "BotSettings";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
