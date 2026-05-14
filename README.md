# tg-team-assistant

A Telegram bot that captures tasks from conversations and creates them in [Worksection](https://worksection.com) after admin approval.

Designed as a **Bot Gateway + HTTP microservices** monorepo so new features (smart notifications, etc.) can be added as independent services.

## Architecture

```
Telegram
    │
[gateway]  — thin Grammy bot, routes updates to services
    │
[task-service]  — AI parsing, Worksection API, approval queue
    │
[Shared DB]  — SQLite (dev) / Postgres (cloud)
```

## Packages

| Package | Description |
|---|---|
| `packages/gateway` | Telegram bot — receives updates and routes to services |
| `packages/task-service` | Task extraction, approval flow, Worksection integration |
| `packages/shared` | Prisma DB client and shared TypeScript types |

## Prerequisites

1. **BotFather setup** — after creating the bot, disable privacy mode so it can read group messages:
   `/mybots` → select your bot → Bot Settings → Group Privacy → Turn Off

2. **Credentials** — copy `.env.example` to `.env` and fill in all required values.

## Local Development

```bash
npm install
npm run db:generate
npm run db:push
npm run dev
```

## Docker

```bash
cp .env.example .env   # fill in values
docker compose up --build
```

## Cloud Migration (SQLite → Postgres)

Update `DATABASE_URL` in `.env` to a Postgres connection string, then run:

```bash
npm run db:migrate
```

No code changes required — Prisma handles it.

## Environment Variables

See [`.env.example`](.env.example) for the full list with descriptions.

## Features

- **Direct message** → AI extracts task → admin approval → Worksection
- **Forwarded message** → source metadata used to suggest project + assignee
- **Group @mention** → task extracted from conversation context
- **Nightly scan** → observed group chats analyzed for potential tasks (deduped against existing WS tasks)
- **Admin approval flow** — inline Approve / Edit / Reject on every proposed task
- **Role system** — ADMIN, MANAGER, USER
- **Bilingual** — Ukrainian primary, English fallback (per-user preference)
- **External HTTP API** — optional, for embedding in larger systems (`API_ENABLED=true`)
