# Architecture

## Shape of the app

A single Next.js App Router application. Server Components read; Server Actions
write; Route Handlers exist only where an external caller or a browser primitive
needs a URL (webhooks, cron, `sendBeacon`, polling).

```
                    ┌─────────────────────────────────────────┐
   Browser ────────▶│ Server Components (src/app/**/page.tsx)  │
                    │   read through src/lib/queries.ts        │
                    └───────────────┬─────────────────────────┘
                                    │
   Client Components ──────────────▶│ Server Actions (src/actions/*)
   (forms, chips, player)           │   validate with Zod, enforce auth,
                                    │   revalidatePath()
                                    ▼
   Stripe / Mux ───▶ Route Handlers ├──▶ src/lib/domain.ts   (pure rules)
   Vercel Cron ───▶ (src/app/api/**)└──▶ Prisma ──▶ database
```

### Layers

| Layer | Location | Rule |
|---|---|---|
| Domain | `src/lib/domain.ts` | Pure functions and enums. No Prisma, React, or Next imports, so it is directly unit-testable. |
| Read models | `src/lib/queries.ts` | Every query a page needs, returning view-ready shapes. `server-only`. |
| Mutations | `src/actions/*.ts` | Validate → authorize → write → revalidate. |
| Policies | `src/lib/{access,catalog}.ts`, `src/lib/notifications/audience.ts` | Strategies: who may watch, how the catalog sorts, who is told. |
| Events | `src/lib/events/*` | Outbox publisher, dispatcher and subscribers. |
| Adapters | `src/lib/billing/`, `src/lib/media/`, `src/lib/mail.ts` | One interface per third party, chosen by a factory, each with a local provider. |
| Presentation | `src/components/**` | Ported from the prototype. Client Components only where interactive. |

The point of the domain layer is that the rules the spec cares about —
`canView`, `computeTrack`, `deriveMemberStatus` — live in exactly one place and
are covered by tests, rather than being re-derived in each component.

## Route map

Public:

| Route | Notes |
|---|---|
| `/` | Landing. Categories from the database; marketing copy from `src/content/site.ts`. |
| `/onboarding` | Health check-in wizard → account creation |
| `/login` | Member magic-link sign-in |
| `/admin/login` | Staff credentials sign-in |
| `/library` | Catalog. Search, filters, sort and page are query params. |
| `/unsubscribe` | Stops notification emails, from a signed link |
| `/admin/forgot-password`, `/admin/set-password` | Staff reset and invitation |
| `/library/[videoId]` | Player, transcript, syllabus. Accepts a slug or an id. |
| `/about`, `/blog`, `/blog/[slug]` | Marketing. Rendered on request; Markdown goes through `src/lib/markdown.ts`. |

Authenticated:

| Route | Guard |
|---|---|
| `/dashboard` | Signed-in member |
| `/account`, `/account/confirm` | Signed-in member |
| `/notifications` | Signed-in member |
| `/admin`, `/admin/reports`, `/admin/calendar` | `role = ADMIN` |
| `/admin/users`, `/admin/users/[userId]` | `role = ADMIN` |
| `/admin/videos`, `/admin/videos/[videoId]` (+ `/upload`, `/levels`) | `role = ADMIN` |
| `/admin/content/{blog,team,categories,masters}` | `role = ADMIN` |
| `/admin/announcements`, `/admin/staff`, `/admin/activity`, `/admin/settings`, `/admin/feedback` | `role = ADMIN` |

**`/admin/login` deliberately lives outside `app/admin/`**, in the
`(staff-auth)` route group. `app/admin/layout.tsx` redirects anyone without an
admin session to the login page; if the login page were inside that layout, it
would redirect to itself forever. The URL is unchanged — route groups don't
appear in the path — and `e2e/admin-console.spec.ts` guards against a
regression.

API:

| Route | Purpose |
|---|---|
| `GET /api/auth/callback` | Consumes a magic-link token, creates the session |
| `GET|PATCH /api/notifications` | List; mark one or all read |
| `GET /api/notifications/stream` | Live updates (server-sent events) |
| `GET /api/videos/[id]/stream`, `/api/images/[name]` | Local media; access is checked on each video request |
| `PUT /api/admin/uploads/{video,image}` | Staff uploads |
| `GET /api/admin/export/[report]` | PDF and CSV |
| `GET /api/account/export` | A member's own data |
| `GET /api/health` | Readiness |
| `PATCH|POST /api/progress` | Watch-progress heartbeat (works with `sendBeacon`) |
| `POST /api/checkin`, `/api/mood`, `/api/follow` | Spec-mandated endpoints wrapping the same actions |
| `POST /api/stripe/webhook` | Subscription changes from Stripe |
| `POST /api/mux/webhook` | `video.asset.ready` → publish + notify |
| `GET|POST /api/cron/recompute-status` | Status report, waiting events, pruning; optional when the worker runs |

See [API.md](./API.md) for payloads.

## Authorization

Three independent checks, deliberately:

1. **`src/middleware.ts`** (Edge) — redirects when no session cookie is present.
   It cannot query the database, so it never decides *roles*; it only avoids
   rendering a signed-out shell. It imports `SESSION_COOKIE` from
   `src/lib/session-cookie.ts` rather than `lib/auth`, because the Edge runtime
   cannot bundle `node:crypto`.
2. **Page level** — every page under `/admin` starts with `requireStaffPage()`,
   which redirects non-admins. A check in the layout alone is not enough: Next.js
   leaves the layout out when moving between pages, and the request decides that.
   `admin-pages.test.ts` fails if a page forgets. Member pages call
   `getViewer()` and redirect.
3. **Action level** — every admin action calls `requireAdmin()`; every member
   action calls `requireViewer()`. This is the check that actually matters: a
   Server Action is a public endpoint, so the client is never trusted.

### Sessions

Database-backed, not JWTs, so a plan or role change takes effect on the next
request (spec §6.3). The cookie holds random bytes; only a SHA-256 hash of the
token is stored, so a database leak does not yield live sessions. Magic-link
tokens are hashed the same way and are single-use with a 20-minute expiry —
verified in [TESTING.md](./TESTING.md).

## Access gating

`checkAccess` in [`src/lib/access.ts`](../src/lib/access.ts) asks a list of
policies in order; the first that objects gives the reason shown to the member:
the plan, a running early-access window, or the Seated-track safety hold.

It is enforced on the server in three places: the page payload carries no
playable address for a locked video, the stream route checks on every request,
and progress and lesson ticks are refused. The lock on a card is presentation.

A session's intensity, stance, focus and length are never hidden (§6.7).

## Events: publisher and subscribers

```
 staff action / webhook
        │  one transaction
        ├── the change (video → PUBLISHED)
        └── OutboxEvent row            publish(tx, event)
                 │
   dispatched right after commit, and by the worker for anything left over
     ┌───────────┼───────────────┐
  in-app       email       media processor        subscribers
     │
  NOTIFY → every app process → SSE → the member's bell
```

- The event is saved with the change, so a crash delays a notification but does not lose it.
- Each subscriber's delivery is recorded; a retry repeats only what failed, with growing waits. After six attempts it stops and appears on `/admin/activity` for a manual retry.
- `Notification` is unique on `(userId, dedupeKey)`, so a repeat cannot notify twice.
- A member following several things that match hears once, with the most specific reason (master, then level, then category).
- PostgreSQL is both queue and message bus: rows are claimed with `SKIP LOCKED`, so replicas are safe. To move to a broker, replace `publish()`.

To add a reaction to an event, add a subscriber in
[`src/lib/events/subscribers.ts`](../src/lib/events/subscribers.ts).

The worker ([`src/lib/worker.ts`](../src/lib/worker.ts)) starts with the server and
also applies renewals and due plan changes, and prunes expired rows.

## Derived, never stored

Two values are computed on read rather than persisted, as the spec requires:

- **Member status** (`ACTIVE` / `AT_RISK` / `INACTIVE`) — from `lastActiveAt` and
  average progress. `POST /api/cron/recompute-status` therefore writes nothing
  to `User`; it reports the current distribution and prunes expired sessions and
  tokens.
- **Practice totals** — streak, minutes, weekly buckets, and the focus donut, from
  `PracticeDay` rows: time actually played per day, in the member's time zone.

## Caching, revalidation, and refresh

Pages that read per-viewer data are dynamic by necessity (they call `cookies()`).
Blog posts are rendered on request too, so scheduled ones appear on time. Mutations call
`revalidatePath` for the views they invalidate — an access-level change, for
instance, revalidates `/admin/videos`, `/library`, and `/dashboard`.

`revalidatePath` clears the server's cache but does not repaint the page you are
looking at, so the admin list screens also re-fetch their Server Component after
a mutation. That refresh goes through
[`useDataRefresh`](../src/components/admin/use-data-refresh.ts) rather than a
bare `router.refresh()`, for two reasons found the hard way:

1. the call happens after an `await`, so it lands outside the transition React
   was tracking and can be coalesced away under load; and
2. delete buttons live *inside* the row they remove, so the component unmounts
   mid-flight and takes its pending work with it.

Bumping a counter and refreshing from an effect makes it deterministic — the
effect belongs to the list, which stays mounted. The symptom was lists
intermittently keeping a deleted row until a manual reload.

Reordering (levels, team, chapters, lessons) writes through
`prisma.$transaction` rather than `Promise.all`. A half-applied
reorder would leave `order` inconsistent.

## Suspense boundaries

There is no `loading.tsx` in this app, on purpose. Two problems came from it:

1. `notFound()` can only answer 404 before the response starts. A boundary above
   the page starts it, so every missing page answered 200.
2. With `loading.tsx` above the dashboard or the console, about one save in eight
   left the page on "Saving…" for good on Next 15.5 (also on 15.5.31), although
   the server had answered. Without it: none in over 1,200 saves.

Both have browser tests. Try the second one again before adding the file back.
