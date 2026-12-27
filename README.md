# EverGrace — Senior-Friendly Martial Arts Platform

An accessible, multi-user web application for online martial-arts training built
for seniors. It pairs a warm, large-type **member experience** with a full
**admin console**, and ships with first-class accessibility controls (text
scaling, high contrast, read-aloud) and light / dark / auto theming throughout.

Built with **Next.js (App Router)**, TypeScript, Tailwind CSS, Prisma, and Radix
UI. The interface is a direct port of the interactive prototype in
[`index.html`](./index.html) — its copy, layout, design tokens, and business
rules are preserved rather than reinterpreted.

📖 **Full documentation lives in [`docs/`](./docs/README.md).**

---

## Getting started

```bash
docker compose up --build
```

- **http://localhost:3000**: the site
- **http://localhost:8025**: its mailbox, where sign-in links arrive

That is all: the first start creates the database and adds demo content with
playable videos. No `.env` and no accounts are needed.

| Who | How |
|---|---|
| **Staff** | `/admin/login` with `admin@evergrace.example` / `EverGrace!Admin1` |
| **Basic member** | `/login` with `basic@evergrace.example` |
| **Member** | `/login` with `member@evergrace.example` |
| **Premium member** | `/login` with `premium@evergrace.example` |
| **Seated track** (Margaret, Premium, with a longer history) | `/login` with `margaret-ellison@example.com` |
| **New member** | `/onboarding`, any email address |

To develop with Node, or to put it on a server, see
[Getting started](./docs/GETTING_STARTED.md) and
[Deployment](./docs/DEPLOYMENT.md).

---

## Member features

### Landing page
Auto-advancing hero **feature carousel** (5s, pauses on hover and focus,
disabled entirely under `prefers-reduced-motion`), social-proof testimonials, and
an **"Explore our library"** category grid.

### Onboarding — health check-in
Four plain-language questions — movement preference, recent surgery or fall,
dizziness, joint pain — scored **server-side** into a recommended track
(**Seated**, **Supported**, or **Active**), then account creation via magic link.
On the Seated track, moderate videos stay locked until the member confirms they
have talked to their doctor. Answers are attached only once the emailed link is used.

### Dashboard
- **Practice-minutes** line chart (last 8 weeks) and **focus-area** donut, both
  from time actually played, day by day, in the member's own time zone.
- Stat cards: current streak, minutes this month, sessions done, lessons complete.
- **Today's suggested session** — the first unstarted video matching your track.
- **Mood check-in** — a 1–5 slider, saved as you move it.
- **Your access level** — current plan, what it unlocks, and *Manage / upgrade plan*.
- **Your subscriptions** — follow categories, masters, and levels.
- **New for you** — fresh videos matching what you follow, with the reason shown.
- **My Library** — tabbed **Subscribed / Liked / Favorites** with progress bars.

### Categories, levels, subscriptions
Focus areas **Balance, Breathing, Joint health, Safety** (plus a *Seated only*
filter), and a progression ladder: **Level 0 Foundations → Level 1 Building
Support → Level 2 Confident Movement**. Members follow any category, master, or
level; following drives both New-for-you and notifications. Available on the
Member and Premium plans.

### Plans and access levels
| Plan | Price | Unlocks |
|---|---|---|
| **Basic** | Free | All Free videos, progress tracking, health check-in |
| **Member** | $9/mo | + Members-only classes, subscribe to masters & levels |
| **Premium** | $19/mo | + Premium masterclasses, early access to new videos |

Every video is tagged **Free**, **Members**, or **Premium**. Basic sees Free;
Member sees Free + Members; Premium sees everything. Opening a locked video shows
an upgrade modal naming the video, its required tier, and the plan cards.

Locked videos still display intensity, stance, focus, duration, master, and tier
— you always know what a session involves before committing. The playback URL is
never sent, and the stream checks access on every request.

Upgrades apply once payment is confirmed. Downgrades and cancellations take effect
at the end of the paid period and can be undone before then.

### Video library and player
Search, filter by focus area, intensity, stance, instructor, level, plan and
length, and sort; it all lives in the URL, so any view can be shared. The player has large-target controls, a
seek bar, a caption overlay, an **interactive transcript** (tap a line to jump),
and a sticky **syllabus accordion** with per-lesson completion tracking.

### Notifications
Header bell that updates live, a history page, and optional emails. Each notification names
its reason — *"New from Master Ken Ryu"*, *"New in Balance"* — and its access
tier, showing **🔒 Upgrade to watch** when your plan doesn't cover it.
They are sent when staff publish a video in something you follow, open one to more
plans, or announce a change, and as staff announcements.

### Supporting pages
**About** (mission, team), **Blog** — *The Steady Path Journal*, six full
articles — **Account** (plan, invoices, profile, notification choices, data
download, account deletion), member **Login**, and a link
through to admin sign-in.

---

## Admin features

Reached via **Staff member? → Admin sign-in**. Role is enforced in middleware,
re-checked on every admin page, and re-checked again inside every admin action.

### Reports & Impact
Program KPIs (total members, active this week, average progress, 30-day retention
cohort), a **new-members-per-month** chart, and a filterable **member progress
report** that downloads as **PDF or CSV**.

### Videos
- **Catalog** — every video with inline editing of **access level** and
  **status**. Moving a video to Published notifies every subscribed member and
  reports how many were told.
- **Video editor** — full metadata edit and delete, plus a **syllabus builder**
  (chapters → lessons, reorderable) and a **transcript editor**. Transcripts are
  edited as `m:ss  text` lines and parsed strictly, naming any bad line rather
  than dropping a caption silently.
- **Upload** — a video file, processed on the server (or by Mux when configured),
  then published or left as a draft. A file that cannot be read says why.
- **Skill levels** — build the Level 0 → 2 ladder: create, edit, remove, assign
  videos, and reorder with keyboard-operable ↑/↓ controls.

### Members
Full roster — name, age, track, plan, joined, progress, last activity, and
derived **status** (Active / At risk / Inactive) — with filters by name, track,
plan, and age range, plus PDF and CSV export. Clicking a name opens **member detail**:
track, the raw health answers, session history, subscriptions, saved videos,
recent moods, and recent notifications. Staff can give a plan at no charge, and
suspend or restore a member; only members can delete their account.

### Announcements, staff, and activity
**Announcements** go to everyone, one plan, or the followers of a focus area.
**Staff** are invited by email and set their own password. **Activity** records who
changed what, and lists deliveries that failed so they can be retried.

### Content
CRUD for everything that isn't a video: **journal posts** (Markdown with
live preview, pictures, drafts, scheduling, and `.md` import and export; addresses
are fixed once public so links never break), the **team**
on the About page, **focus areas**, and **instructors**. Deletes are refused
rather than cascaded where removal would silently change what members see — a
focus area with videos, or an instructor credited on a session.

### Settings
Read-only diagnostics: which integrations are live versus running in local mode
and the concrete consequence of each, which environment variables to set, content
totals, and an index of the docs. Secret *values* are never displayed.

Every PDF export carries the confidentiality footer
*"Confidential — member health data. Handle per HIPAA / PIPEDA policy."*

Full walkthrough: [docs/ADMIN_GUIDE.md](./docs/ADMIN_GUIDE.md).

---

## Accessibility

Accessibility is a core requirement, not a pass at the end. Controls live in the
**Accessibility** panel in the header and persist per user (and in a cookie for
anonymous visitors, so there's no flash of the wrong theme):

- **Text size** — 16 / 20 / 24px, applied at the root so the entire UI scales.
- **High contrast** — maximum-legibility palette that overrides light *and* dark.
- **Read aloud** — speaks each page's heading on navigation.
- **Light / Dark / Auto** — Auto follows the system preference and live-updates.
- **Large touch targets** — 44px minimum, 52–64px for primary actions.
- **Full keyboard navigation** with a visible focus ring; skip link on every page.
- **Reduced motion** honoured, including switching carousel autoplay off.
- **Colour is never the only signal** — locks, tiers, and statuses are labelled.

Details and a verification checklist: [docs/ACCESSIBILITY.md](./docs/ACCESSIBILITY.md).

---

## Quality

Every push runs lint, types, a vulnerability check, unit, component, database and
integration tests, an image build, a smoke test, and end-to-end tests with
accessibility checks; `main` then publishes the tested images. See
[docs/TESTING.md](./docs/TESTING.md).

Where the build differs from the original specification, and why, is in
[docs/SPEC_COMPLIANCE.md](./docs/SPEC_COMPLIANCE.md).

---

## Repository layout

```
src/lib/domain.ts        Every business rule — framework-free, unit-tested
src/lib/queries.ts       Read models for Server Components
src/lib/auth.ts          Sessions, magic links, admin credentials
src/lib/events/          Event outbox and its subscribers
src/lib/notifications/   Who is told about what, and how
src/lib/{billing,media}/ Stripe and Mux, with local providers
src/actions/             Server Actions (all mutations)
src/app/                 Routes, API handlers, webhooks, cron
src/components/          UI ported from the prototype
prisma/schema.prisma     Data model
prisma/seed.ts           Demo content
tests/, e2e/             Database, integration, component and browser tests
docs/                    Documentation — start at docs/README.md
index.html               The original prototype (UI/UX reference, not built)
```

`index.html`, `support.js`, and `image-slot.js` are the original single-file
Design Component prototype. They remain as the UI reference and are not part of
the Next.js build.

---

## Technical notes

- **Server-first.** Server Components read; Server Actions write; Route Handlers
  exist only where an external caller or browser primitive needs a URL.
- **One home for the rules.** `canView`, `computeTrack`, `deriveMemberStatus`,
  streaks, and progress live in `src/lib/domain.ts` and nowhere else.
- **Sessions are database-backed**, so plan and role changes take effect on the
  next request. Session and magic-link tokens are stored only as SHA-256 hashes.
- **Plans change only on the server**, when payment is confirmed or a period ends.
- **Derived, not stored.** Member status and practice totals are computed on read.
- **Changes are published as events** saved in the same transaction, so a crash can
  delay a notification but not lose it. See [Architecture](./docs/ARCHITECTURE.md).

Built for COMP 370. Always talk to your doctor before starting a new exercise
programme.
