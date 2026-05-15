/*
  Warnings:

  - You are about to drop the column `wsManagerGroupId` on the `BotSettings` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "task_ws_user_cache" ADD COLUMN "wsRole" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BotSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "scanCronExpr" TEXT NOT NULL DEFAULT '0 20 * * *',
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Kyiv',
    "wsDomain" TEXT,
    "wsAdminKey" TEXT,
    "wsManagerRoles" TEXT,
    "aiProvider" TEXT NOT NULL DEFAULT 'anthropic',
    "aiModel" TEXT,
    "aiApiKey" TEXT
);
INSERT INTO "new_BotSettings" ("aiApiKey", "aiModel", "aiProvider", "id", "scanCronExpr", "timezone", "wsAdminKey", "wsDomain") SELECT "aiApiKey", "aiModel", "aiProvider", "id", "scanCronExpr", "timezone", "wsAdminKey", "wsDomain" FROM "BotSettings";
DROP TABLE "BotSettings";
ALTER TABLE "new_BotSettings" RENAME TO "BotSettings";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
