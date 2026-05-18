# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Local development (runs both services with hot reload)
npm install
npm run db:generate
npm run db:push
npm run dev

# Build all packages
npm run build

# Tests (task-service only, vitest)
npm run test -w packages/task-service          # run once
npm run test:watch -w packages/task-service    # watch mode

# DB schema changes
npm run db:generate   # regenerate Prisma client after schema edits
npm run db:push       # apply schema to dev DB without migrations

# Docker (primary deployment method)
docker compose up --build
docker compose build --no-cache task-service   # force rebuild after source changes
docker compose up -d task-service              # restart single service
docker compose logs task-service               # check logs
```

## Architecture

```
Telegram
    │
[gateway]           — thin Grammy bot, long-polls Telegram, forwards all updates via HTTP
    │  POST /events/{message,callback,chat_member}
    │  X-Internal-Secret header
[task-service]      — Fastify, all business logic
    │
[SQLite / Postgres] — Prisma ORM, schema in root /prisma/schema.prisma
```

**gateway** (`packages/gateway`) has no business logic — `router.ts` routes every update type to a `task-service` endpoint. Nothing else lives there.

**task-service** (`packages/task-service/src/`) is the entire application:
- `index.ts` — Fastify boot, registers bot commands, warms WS cache, starts scheduler
- `routes/events.ts` — HTTP endpoints that call the three handler entry points
- `handlers/message.ts` — all text message routing (commands, Reply Keyboard buttons, task extraction)
- `handlers/callback.ts` — all inline button callback routing
- `handlers/admin.ts` — `/team`, `/tasks`, `/chats`, `/pending`, `/sync`, role sync engine
- `handlers/setup.ts` — `/setup` wizard, manager-role config, all `task:setup:*` callbacks
- `handlers/nav.ts` — shared keyboard helpers (`backReplyKeyboard`)
- `handlers/chat-member.ts` — bot added/removed from groups
- `approval.ts` — card builder, verification flow, `performApprove/Reject/PickProject`
- `ai.ts` — Anthropic / OpenAI adapter, `extractTask()`
- `worksection.ts` — WS REST API, project/user cache refresh
- `settings.ts` — DB settings with env-var fallback
- `scheduler.ts` — nightly scan cron job
- `telegram.ts` — thin wrappers around Telegram Bot API (raw fetch, not Grammy)
- `i18n/` — `t(key, lang, vars)` with `uk.ts` and `en.ts`

**shared** (`packages/shared`) — only exports the Prisma client singleton and `Lang` type. The Prisma schema is in the root `/prisma/` directory.

## Key Patterns

### Settings: env vars vs DB
`settings.ts` reads from `BotSettings` (singleton row, id=1) and falls back to env vars. WS credentials, AI provider/model/key, and scan schedule are all configurable at runtime via the `/setup` flow without redeployment.

### Reply Keyboard navigation
All persistent UI uses Telegram's `ReplyKeyboardMarkup` (bottom keyboard panel), not inline buttons. The central routing table is `MENU_BTN_MAP` in `handlers/message.ts` — a `Record<string, string>` built at module load from i18n keys for both languages, mapping button text → action name. When adding a new keyboard button, add its i18n text to `MENU_BTN_MAP` and handle the action in the menu button block of `handleMessage`.

Inline keyboards are only used for stateless callbacks: project selection list, role toggles in older flows (now migrated), and author verification (submit/cancel).

### Task context for Reply Keyboard actions
`taskViewContext: Map<bigint, number>` (userId → taskId) stores which task a manager is currently viewing. Approve/Reject/Edit/PickProject buttons read from this map since Reply Keyboard buttons carry no payload. Must be set when sending a task card and cleared on approve/reject/home.

### Two-stage approval
Tasks start as `DRAFT` (author sees a verification card), then become `PENDING` (manager approval queue) after author confirms. `approval.ts` contains `sendVerificationCard`, `handleVerificationCallback`, `handleApprovalCallback`, and the extracted `performApprove/performReject/performPickProject` helpers (callable without a callback query, used by Reply Keyboard handlers).

### i18n
Every user-facing string must go through `t(key, lang, vars?)`. Both `uk.ts` and `en.ts` must have identical key sets — the `i18n.test.ts` test enforces this. Ukrainian is primary; English is fallback.

### Role system
Five roles: `ADMIN` (hardcoded by `ADMIN_TELEGRAM_ID`), `MANAGER`, `TEAM_MEMBER`, `CLIENT_MEMBER`, `UNASSIGNED`. Role is derived from Worksection cache (`TaskWsUserCache`): if the user's WS role matches a configured manager role → MANAGER; if `isClient` → CLIENT_MEMBER; otherwise TEAM_MEMBER. Users who can't be matched are UNASSIGNED until re-checked. `/sync` re-evaluates all non-admin users.

### Docker data volume
`./data/` on the host maps to `/app/data` in the container. The SQLite file lives there. Schema migrations run automatically on container start (`prisma migrate deploy` in the Dockerfile entrypoint).
