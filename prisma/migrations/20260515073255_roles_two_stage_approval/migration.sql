-- CreateTable
CREATE TABLE "shared_users" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "telegramId" BIGINT NOT NULL,
    "username" TEXT,
    "firstName" TEXT,
    "language" TEXT NOT NULL DEFAULT 'uk',
    "role" TEXT NOT NULL DEFAULT 'UNASSIGNED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "shared_chats" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "telegramChatId" BIGINT NOT NULL,
    "title" TEXT,
    "type" TEXT NOT NULL,
    "isObserved" BOOLEAN NOT NULL DEFAULT false,
    "wsProjectId" TEXT,
    "wsProjectName" TEXT,
    "lastScannedAt" DATETIME,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "BotSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "scanCronExpr" TEXT NOT NULL DEFAULT '0 20 * * *',
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Kyiv',
    "wsDomain" TEXT,
    "wsAdminKey" TEXT,
    "aiProvider" TEXT NOT NULL DEFAULT 'anthropic',
    "aiModel" TEXT,
    "aiApiKey" TEXT
);

-- CreateTable
CREATE TABLE "task_incoming_messages" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "chatId" BIGINT NOT NULL,
    "messageId" INTEGER NOT NULL,
    "fromId" BIGINT,
    "fromName" TEXT,
    "text" TEXT NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed" BOOLEAN NOT NULL DEFAULT false
);

-- CreateTable
CREATE TABLE "task_approvals" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "wsProjectId" TEXT,
    "wsProjectName" TEXT,
    "wsAssigneeEmail" TEXT,
    "wsAssigneeName" TEXT,
    "dateStart" TEXT,
    "dateEnd" TEXT,
    "priority" INTEGER,
    "sourceType" TEXT NOT NULL,
    "sourceForwardFrom" TEXT,
    "sourceChatId" BIGINT,
    "sourceMessageId" INTEGER,
    "sourceText" TEXT NOT NULL,
    "aiConfidence" REAL,
    "authorTelegramId" BIGINT,
    "verificationMsgId" INTEGER,
    "approvalMsgId" INTEGER,
    "reviewedBy" INTEGER,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "task_approvals_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "shared_users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "task_approval_notifications" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "approvalId" INTEGER NOT NULL,
    "recipientTelegramId" BIGINT NOT NULL,
    "messageId" INTEGER NOT NULL,
    CONSTRAINT "task_approval_notifications_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "task_approvals" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "task_ws_project_cache" (
    "wsId" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "members" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "task_ws_user_cache" (
    "email" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "telegramUsername" TEXT,
    "isClient" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "task_ws_group_cache" (
    "wsId" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "isClient" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "shared_users_telegramId_key" ON "shared_users"("telegramId");

-- CreateIndex
CREATE UNIQUE INDEX "shared_chats_telegramChatId_key" ON "shared_chats"("telegramChatId");

-- CreateIndex
CREATE UNIQUE INDEX "task_incoming_messages_chatId_messageId_key" ON "task_incoming_messages"("chatId", "messageId");

-- CreateIndex
CREATE UNIQUE INDEX "task_approval_notifications_approvalId_recipientTelegramId_key" ON "task_approval_notifications"("approvalId", "recipientTelegramId");
