# Data model

Source of truth: [`prisma/schema.prisma`](../prisma/schema.prisma). This
implements spec §4, with two documented departures noted at the end.

## Entities

### Identity

**User** — one row per member and per staff account, distinguished by `role`.

| Field | Notes |
|---|---|
| `email` | Unique, lower-cased on write |
| `role` | `MEMBER` \| `ADMIN` |
| `plan` | `BASIC` \| `MEMBER` \| `PREMIUM`. Written **only** by the billing layer. |
| `track` | `SEATED` \| `SUPPORTED` \| `ACTIVE`, or null before the check-in |
| `username` | Optional, unique, lower-case. Another way to sign in with a password. |
| `avatar` | A drawing in `public/avatars`, or `/api/account/avatar/<key>` for a photo |
| `passwordHash`, `passwordChangedAt` | bcrypt. Always for staff; members may add one, and can always use an emailed link. |
| `preferences` | JSON string of the accessibility panel state |
| `stripeCustomerId`, `stripeSubscriptionId` | Set by the Stripe webhook |
| `lastActiveAt` | Touched on progress, mood, and lesson writes. Feeds member status. |

**Session** — database-backed sessions. `sessionToken` stores a SHA-256 hash of
the cookie value, never the value itself. `userAgent` names the device in the
account page; `byLink` says it was opened from an emailed link.

**EmailChange** — a new address waiting to be confirmed (24 hours), then kept so
the old address can take the account back (7 days). Its links are signed from
the row’s id, so no token is stored.

**MagicLinkToken** — single-use passwordless sign-in. Hashed like sessions,
20-minute expiry, `usedAt` stamped on consumption.

**StaffToken** — invitations and password resets, hashed. **RateLimit** — sign-in attempts per window.

**HealthCheckIn** — one per user (`userId` is unique). Stores the four raw
answers *and* `computedTrack`, so a later change to the scoring rule doesn't
silently rewrite history — the original answers can be rescored.

### Catalog

**Category** (Balance, Breathing, Joint health, Safety) · **Master** (instructor)
· **Level** (ordered progression rung, `order` 0..n).

**Video** — the central content row.

| Field | Notes |
|---|---|
| `slug` | Unique, URL-facing. `/library/[videoId]` accepts a slug or an id. |
| `categoryId` | Required |
| `masterId`, `levelId` | Optional. A video belongs to at most one level. |
| `intensity` | `GENTLE` \| `MODERATE` |
| `stance` | `SEATED` \| `SUPPORTED` \| `FREE_STANDING` |
| `duration` | Seconds |
| `access` | `FREE` \| `MEMBERS` \| `PREMIUM` |
| `status` | `DRAFT` \| `PROCESSING` \| `PUBLISHED` \| `FAILED` |
| `muxAssetId`, `muxPlaybackId` | Set by the Mux webhook |
| `mediaKey`, `mediaError` | The uploaded file, and why it could not be processed |
| `sourceUrl` | An external file to play instead of an upload |
| `publishOnReady`, `earlyAccessUntil`, `levelOrder` | Set by staff |
| `publishedAt` | Stamped on first publish; kept on later status changes |

**Chapter → Lesson** — the syllabus, both ordered by `order`. **TranscriptLine** —
`startSeconds` + `text`, driving the clickable transcript.

### Member activity

| Model | Key | Purpose |
|---|---|---|
| `Progress` | unique `(userId, videoId)` | `secondsWatched` + `percent`. Never decreases. |
| `LessonCompletion` | unique `(userId, lessonId)` | Syllabus ticks |
| `SavedVideo` | unique `(userId, videoId, kind)` | `kind` = `subscribed` \| `liked` \| `favorite` → My Library tabs |
| `Follow` | unique per user and target | Drives "New for you" and notifications |
| `Notification` | unique `(userId, dedupeKey)` | What, why, and whether it was read |
| `MoodCheckIn` | — | Score 1–5, one row per check-in (a history, not a snapshot) |
| `PracticeDay` | one per member, day and video | Seconds actually played |

### Billing

**Subscription** — one per member: provider (`local`, `stripe`, `comp`), plan,
status, period end, and `pendingPlan` for a scheduled change. **Invoice** — payment
history. **ProcessedWebhook** — events already applied.

### Events and audit

**OutboxEvent** — what happened, saved with the change. **EventDelivery** — which
subscriber has handled it. **Announcement** — messages from staff, and how many people each reached in the app and by email. **AuditLog** —
consequential staff actions.

### Marketing

**BlogPost** (slug-addressed; `body` is Markdown; no `publishedAt` means draft, a future
one scheduled; its optional author is a TeamMember) and **TeamMember** (ordered; everyone
has the same fields: role, position, bio, background, focus).
Landing-page copy — hero, features, testimonials, pillars — lives in
`src/content/site.ts` instead, because it is versioned with the design rather
than edited by staff. The spec permits either (§6.1).

### Schedule

**ClassMember** — a member on the list of one class or event. Staff keep the list, and
announcements can be sent to it. Deleting the event or the member removes the row.

**ScheduleEvent** — a class or event on the staff calendar. Days are dates and times are
minutes after midnight, with no timezone; no start time means all day. `everyWeeks` 0 means
once, otherwise it repeats on `weekdays` (0 is Monday) until `repeatUntil`, except on the days
in `skipped`. Repeats are worked out when shown ([`calendar.ts`](../src/lib/calendar.ts)), never
stored. The optional instructor is a Master; deleting one keeps the event.

### Settings

**Setting** — a value staff changed at `/admin/settings`, named after the environment variable it
replaces and encrypted. No row means the variable applies. Read through
[`env.ts`](../src/lib/env.ts), filled by [`settings.ts`](../src/lib/settings.ts).

## Derived values — computed, never stored

| Value | Rule | Where |
|---|---|---|
| Member status | `INACTIVE` if inactive > 14 days; `AT_RISK` if > 7 days **or** avg progress < 25%; else `ACTIVE` | `deriveMemberStatus` |
| Streak | Consecutive days with activity, ending today or yesterday | `computeStreak` |
| Minutes this month | Σ `PracticeDay` seconds since the 1st | `getDashboardData` |
| Weekly minutes | Σ per 7-day bucket, last 8 buckets | `buildWeeklyMinutes` |
| Focus breakdown | Σ `PracticeDay` seconds grouped by category, as a percentage | `getDashboardData` |
| 30-day retention | Of members who joined 60–30 days ago, the share active in the last 30 | `getReportSummary` |
| `canView` | `planRank(plan) >= accessRank(access)` | `canView` |

The spec is explicit that member status must not be a stored column, and it
isn't: the nightly cron reports the distribution and prunes expired rows, but
writes nothing to `User`.

## Referential integrity

Everything hanging off a user or a video cascades on delete
(`onDelete: Cascade`) — sessions, progress, follows, notifications, saved
videos, chapters, lessons, transcript lines. Deleting a `Level` does **not**
delete its videos: `deleteLevel` first nulls `Video.levelId`, then closes the gap
in `order` so the LVL badges stay contiguous.

## Migrations

[`prisma/migrations`](../prisma/migrations) is the only source of the schema. After
editing `schema.prisma`, run `npm run db:migrate`; a test fails if the two differ.

## Two documented departures from spec §4

1. **String columns for spec enums** — rather than using Postgres native enum types,
   every field the spec declares as an enum is stored as a `String` whose permitted
   values are defined once in `src/lib/domain.ts` and validated with Zod at every
   write. Column names and value strings are exactly the spec's. This is optional;
   they can be promoted to native enums in a later migration.
2. **Added fields**, all additive: `User.passwordHash` and `User.preferences`,
   `Video.slug` / `summary` / `sourceUrl` / `publishedAt`, `Category.blurb`,
   `TeamMember.initials`, plus the `Session` and `MagicLinkToken` models the
   spec implies through `User.sessions` and its magic-link flow.
