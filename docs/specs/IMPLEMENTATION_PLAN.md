# Implementation plan and specification

Written before the code it describes. Each requirement has an id; tests name the
id they cover, and [Traceability](#5-traceability) maps every id to its tests.
It extends [PROJECT_SPEC.md](../PROJECT_SPEC.md); where the two differ, §4 says why.

## 1. Audit: what was simulated, missing, or broken

| # | Area | Finding |
|---|---|---|
| A1 | Player | No seeded video had media. Play advanced a timer over the text "[ lesson video ]" |
| A2 | Upload | Without Mux there was no file upload. A new video stayed *Processing* until someone called a webhook by hand |
| A3 | Mux | Assets were created with a signed policy but nothing signed a URL, and the player never read `muxPlaybackId`: a Mux video could not play. "Publish when ready" was ignored; an unset webhook secret meant unsigned webhooks were accepted |
| A4 | Billing | No subscription record, renewal, period end, cancellation or history. Stripe: a second subscription on upgrade, no idempotency, `past_due` cut access at once |
| A5 | Docker sign-in | Members could not see their link: the page said "use the link below" but the link is hidden in production mode |
| A6 | Account takeover of data | Finishing the check-in with someone else's email overwrote *their* name, age, track and health answers with no proof of ownership |
| A7 | Gating | Progress and lesson completion were accepted for locked videos |
| A8 | Practice data | One row per video stored the *playhead* as time watched, so dragging the seek bar counted as practice, and streaks and weekly minutes only saw the last view of each video |
| A9 | Copy that was not true | "High-intensity videos are locked" (Seated track) and "Early access" (Premium) had no implementation |
| A10 | Notifications | Publish only. No change notices, email, live delivery, history, preferences or per-item read; unread count capped at 30; fan-out not durable |
| A11 | Admin | No staff invitations (required by §6.3), no announcements, no audit trail, no member support actions |
| A12 | Exports | "Download PDF" opened a print page |
| A13 | Images | Thumbnail and photo URLs were stored but never rendered, and could not be uploaded |
| A14 | Library | No search, level, plan or length filter, sorting, or paging |
| A15 | Redirects | `next` was ignored after sign-in; `returnTo` accepted `//evil.example` |
| A16 | Follows | The unique index contained NULLs, so PostgreSQL allowed duplicates |
| A17 | Roster search | Case-sensitive on PostgreSQL |
| A18 | Abuse | No rate limiting on sign-in |
| A19 | Schema | Two sources of truth (`init.sql` and Prisma migrations); an existing volume could never be upgraded |
| A20 | Tooling | `npm run lint` had no configuration; no CI; Node 20 (end of life) |

## 2. Architecture

### Publisher / subscriber

```
 server action / webhook
        │  one DB transaction
        ├── state change (video → PUBLISHED)
        └── OutboxEvent row  ◀── publisher: publish(tx, event)
                 │
   dispatcher (inline after commit, and a poller that picks up leftovers)
                 │  FOR UPDATE SKIP LOCKED · exponential backoff · dead-letter
     ┌───────────┼──────────────┐
 in-app       email         media processor        ◀── subscribers
     │
 pg NOTIFY → every app instance → SSE → the member's bell
```

The event is stored in the same transaction as the change, so a crash can delay
a notification but not lose it. Each subscriber's delivery is recorded, so a
retry re-runs only what failed. Replicas can all poll safely.

### Strategy

| Decision | Strategies |
|---|---|
| May this viewer watch this video? | `planPolicy`, `earlyAccessPolicy`, `safetyPolicy` |
| Who hears about a video, and why? | master, level, category audiences (most specific reason wins) |
| Who receives an announcement? | everyone, by class, by plan, by focus area |
| How is the catalog ordered? | recommended, newest, popular, shortest, title |

### Factory

| Factory | Produces |
|---|---|
| `createBillingProvider` | `StripeBilling` or `LocalBilling` |
| `createVideoProvider` | `MuxVideo` or `LocalVideo` |
| `createNotification` | the notification for an event type |

## 3. Requirements

### Access
- **ACC-1** Basic sees Free; Member adds Members; Premium sees all; staff see all.
- **ACC-2** During a video's early-access window only Premium may watch; it opens to its normal tier by itself.
- **ACC-3** A Seated-track member cannot play a Moderate video until they confirm they have talked to their doctor. Retaking the check-in clears that confirmation.
- **ACC-4** Locked videos expose no playable URL, and the stream, progress and lesson endpoints refuse them.

### Media
- **MED-1** Staff upload a video file without any third-party account; progress is shown.
- **MED-2** Processing probes the file, sets the real duration, makes a poster, converts formats browsers cannot play, then publishes or leaves a draft as chosen.
- **MED-3** An unreadable file ends as *Failed* with a reason staff can read.
- **MED-4** Playback supports byte ranges, so seeking works.
- **MED-5** Mux playback URLs are signed; webhooks require a valid signature.
- **MED-6** Images upload for thumbnails, posts and team photos, and are shown.

### Practice
- **PRA-1** Only time actually played counts; seeking does not. The resume position is separate.
- **PRA-2** Streak, weekly and monthly minutes come from a per-day log in the member's own time zone.

### Billing
- **BIL-1** Upgrade applies on confirmed payment, opens a 30-day period and records an invoice.
- **BIL-2** Downgrade or cancel takes effect at period end; the member can undo it before then.
- **BIL-3** Renewals and due changes are applied by the worker, once.
- **BIL-4** Webhooks are idempotent; `past_due` keeps access; `unpaid`/`canceled` removes it.
- **BIL-5** Staff can grant a complimentary plan, but not over a live Stripe subscription.

### Notifications
- **NOT-1** Publishing notifies each matching follower once, with the most specific reason.
- **NOT-2** Followers are told when a published video opens to a lower tier, or when staff choose to announce an edit.
- **NOT-3** Staff can send announcements to an audience.
- **NOT-4** Delivery is live (SSE) with polling as fallback.
- **NOT-5** Email is opt-in, with one-click unsubscribe.
- **NOT-6** History page; items can be read one at a time or all together.
- **NOT-7** A failed delivery retries with backoff, then is visible to staff for a manual retry.

### Accounts
- **AUT-1** Check-in answers attach only when the emailed link is used.
- **AUT-2** Links are single-use, even under concurrent clicks; `next` is honoured only for same-site paths.
- **AUT-3** Sign-in requests are rate limited.
- **AUT-4** Staff are invited by email and set their own password; they can reset it; the last staff account cannot be removed.
- **AUT-5** Staff can suspend and restore a member; suspension ends their sessions.
- **AUT-6** Members can edit their profile, download their data, and delete their account.
- **ACT-1** A new email address counts only once the signed-in owner confirms it from the new inbox.
- **ACT-2** The old address can undo the change for 7 days.
- **ACT-3** Members may add a password; changing one asks for the current one and signs out other devices.
- **ACT-4** Staff manage their own account too, and it is logged.
- **ACT-5** Usernames are optional, unique whatever the case, and can be used to sign in.
- **ACT-6** Profile photos are visible to their owner and staff only, and are deleted when replaced.
- **ACT-7** People can sign out their other devices.

### Catalog
- **CAT-1** Filter by focus, intensity, stance, instructor, level, plan and length; search; sort; page. All in the URL.

### Admin
- **ADM-1** Real PDF and CSV exports that match the filtered view.
- **ADM-2** Consequential staff actions are recorded in an activity log.
- **ADM-3** Lessons and the videos within a level can be reordered.

### Operations
- **OPS-1** `docker compose up` gives a migrated, seeded, working site, including email.
- **OPS-2** Prisma migrations are the only schema source; databases created from `init.sql` upgrade in place.
- **OPS-3** CI runs lint, types, unit, database, integration, image build, smoke, and end-to-end stages.

## 4. Decisions

| Decision | Reason |
|---|---|
| PostgreSQL is the queue and the realtime bus | No broker to run. `SKIP LOCKED` and `LISTEN/NOTIFY` cover this scale; `publish()` is the seam if that changes |
| The worker runs inside the app by default | One container for a developer. `WORKER_ENABLED=false` plus a second container separates them |
| Reversible member actions only (plan, suspend) | §6.11 rules out destructive member actions for staff; deletion belongs to the member |
| Email notices are opt-in | Canadian anti-spam law requires consent |
| Seeded footage is a generated breathing pacer | Real classes have to be filmed; this makes playback, seeking and progress real until then |

## 5. Traceability

Which files test each requirement, by the id in the test's name. The browser
specs in [`e2e/`](../../e2e) also walk most of these as whole journeys.

| Requirement | Tests |
|---|---|
| ACC-1 | [access.test.ts](../../src/lib/access.test.ts), [member.test.ts](../../tests/integration/member.test.ts) |
| ACC-2 | [access.test.ts](../../src/lib/access.test.ts), [member.test.ts](../../tests/integration/member.test.ts) |
| ACC-3 | [access.test.ts](../../src/lib/access.test.ts), [member.test.ts](../../tests/integration/member.test.ts) |
| ACC-4 | [media.test.ts](../../tests/integration/media.test.ts), [member.test.ts](../../tests/integration/member.test.ts) |
| MED-1 | [media.test.ts](../../tests/integration/media.test.ts) |
| MED-2 | [media.test.ts](../../tests/integration/media.test.ts) |
| MED-3 | [media.test.ts](../../tests/integration/media.test.ts) |
| MED-4 | [range.test.ts](../../src/lib/media/range.test.ts), [media.test.ts](../../tests/integration/media.test.ts) |
| MED-5 | [media.test.ts](../../tests/integration/media.test.ts) |
| MED-6 | [media.test.ts](../../tests/integration/media.test.ts) |
| PRA-1 | [practice.test.ts](../../src/lib/practice.test.ts), [player.test.tsx](../../tests/component/player.test.tsx), [member.test.ts](../../tests/integration/member.test.ts) |
| PRA-2 | [practice.test.ts](../../src/lib/practice.test.ts), [member.test.ts](../../tests/integration/member.test.ts) |
| BIL-1 | [billing.test.ts](../../tests/integration/billing.test.ts) |
| BIL-2 | [rules.test.ts](../../src/lib/billing/rules.test.ts), [billing.test.ts](../../tests/integration/billing.test.ts) |
| BIL-3 | [rules.test.ts](../../src/lib/billing/rules.test.ts), [billing.test.ts](../../tests/integration/billing.test.ts) |
| BIL-4 | [rules.test.ts](../../src/lib/billing/rules.test.ts), [stripe.test.ts](../../tests/integration/stripe.test.ts) |
| BIL-5 | [billing.test.ts](../../tests/integration/billing.test.ts) |
| NOT-1 | [rules.test.ts](../../src/lib/notifications/rules.test.ts), [notifications.test.ts](../../tests/integration/notifications.test.ts) |
| NOT-2 | [notifications.test.ts](../../tests/integration/notifications.test.ts) |
| NOT-3 | [rules.test.ts](../../src/lib/notifications/rules.test.ts), [notifications.test.ts](../../tests/integration/notifications.test.ts) |
| NOT-4 | [cards-and-bell.test.tsx](../../tests/component/cards-and-bell.test.tsx), [notifications.test.ts](../../tests/integration/notifications.test.ts) |
| NOT-5 | [notifications.test.ts](../../tests/integration/notifications.test.ts) |
| NOT-6 | [notifications.test.ts](../../tests/integration/notifications.test.ts) |
| NOT-7 | [backoff.test.ts](../../src/lib/events/backoff.test.ts), [notifications.test.ts](../../tests/integration/notifications.test.ts) |
| AUT-1 | [accounts.test.ts](../../tests/integration/accounts.test.ts) |
| AUT-2 | [urls.test.ts](../../src/lib/urls.test.ts), [accounts.test.ts](../../tests/integration/accounts.test.ts) |
| AUT-3 | [accounts.test.ts](../../tests/integration/accounts.test.ts) |
| AUT-4 | [accounts.test.ts](../../tests/integration/accounts.test.ts) |
| AUT-5 | [accounts.test.ts](../../tests/integration/accounts.test.ts) |
| AUT-6 | [accounts.test.ts](../../tests/integration/accounts.test.ts) |
| ACT-1 to ACT-7 | [account.test.ts](../../tests/integration/account.test.ts), [account.spec.ts](../../e2e/account.spec.ts) |
| CAT-1 | [catalog.test.ts](../../src/lib/catalog.test.ts), [admin.test.ts](../../tests/integration/admin.test.ts), [member.test.ts](../../tests/integration/member.test.ts) |
| ADM-1 | [admin.test.ts](../../tests/integration/admin.test.ts) |
| ADM-2 | [admin.test.ts](../../tests/integration/admin.test.ts) |
| ADM-3 | [admin.test.ts](../../tests/integration/admin.test.ts) |
| OPS-1 | [smoke.spec.ts](../../e2e/smoke.spec.ts), [ci.yml](../../.github/workflows/ci.yml) |
| OPS-2 | [schema.test.ts](../../tests/db/schema.test.ts) |
| OPS-3 | [ci.yml](../../.github/workflows/ci.yml) |
