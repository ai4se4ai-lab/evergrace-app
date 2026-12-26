# Getting started

## With Docker

```bash
docker compose up --build
```

| Address | What |
|---|---|
| http://localhost:3000 | The site |
| http://localhost:8025 | The mailbox: every email the site sends arrives here, including sign-in links |

The first start creates the database, applies the migrations, and adds demo
content with playable videos. No `.env` and no accounts are needed. If a port is
taken, set `APP_PORT` or `MAIL_PORT`: `APP_PORT=3100 docker compose up --build`.

`docker compose down` stops it and keeps the data; `docker compose down -v` also
deletes the database and uploads.

## With Node, for development

Needs Node 22.12 or newer, Docker (for the database), and ideally `ffmpeg`.
Without ffmpeg the demo videos have no footage and uploads cannot be processed.

```bash
npm install
cp .env.example .env
npm run services      # PostgreSQL on 55432, mailbox on http://localhost:58025
npm run setup         # migrations and demo content
npm run dev           # http://localhost:3000
```

With `SMTP_HOST` empty the sign-in link is shown on the page and in the terminal.

## Demo logins

| Who | How |
|---|---|
| **Staff** | `/admin/login` with `admin@evergrace.example` / `EverGrace!Admin1` |
| **Premium member** (Margaret) | `/login` with `margaret-ellison@example.com` |
| **Basic member** (Frank) | `/login` with `frank-alvarez@example.com` |
| **New member** | `/onboarding`, any email address |

Members have no password; they use a link sent by email. Frank and Margaret side
by side show what each plan opens.

## A short tour

1. **`/onboarding`**: answer the check-in with "Seated in a chair" to land on the Seated track.
2. **`/library`**: search, filter and sort. Locked cards still say what a session involves.
3. **Upgrade** a member from `/account`. Nothing is charged without Stripe keys.
4. **`/dashboard`** as that member: follow *Breathing*.
5. **`/admin/videos/upload`** in another browser: upload a clip in *Breathing*. When processing ends, the member's bell changes without a reload.
6. **`/admin/reports`**: filter the roster, then download it as PDF or CSV.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build and server |
| `npm run services`, `services:stop` | Local database and mailbox |
| `npm run setup` | Apply migrations; fill an empty database. Safe to repeat |
| `npm run db:migrate` | Create a migration after editing `schema.prisma` |
| `npm run db:reset` | **Deletes the data**, then sets up again |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm test` | Unit and component tests |
| `npm run test:db`, `test:integration`, `test:smoke`, `test:e2e` | See [TESTING.md](./TESTING.md) |
