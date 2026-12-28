# Admin console

Every screen staff can reach, what it does, and the rules it enforces. Sign in at
`/admin/login` (seeded: `admin@evergrace.example` / `EverGrace!Admin1`).

Authorization is checked three times: middleware redirects sessionless requests,
every page calls `requireStaffPage()`, which sends non-admins away, and **every
admin Server Action calls `requireAdmin()`** — a Server Action is a public
endpoint, so the UI is never the control.

## Sections

| Sidebar entry | Route | Purpose |
|---|---|---|
| Overview | `/admin` | Where staff land: what needs attention, key numbers, shortcuts, recent activity |
| Reports & Impact | `/admin/reports` | KPIs, signups chart, filterable progress report, PDF and CSV |
| Calendar | `/admin/calendar` | Classes and events by week, month, year or list |
| Videos | `/admin/videos` | Catalog, per-video editor, upload, skill levels, PDF and CSV |
| Members | `/admin/users` | Roster, filters, member detail and support, PDF and CSV |
| Content | `/admin/content` | Journal posts, team, focus areas, instructors |
| Announcements | `/admin/announcements` | Messages to members |
| Staff | `/admin/staff` | Invite and remove colleagues |
| Activity | `/admin/activity` | Who changed what; failed deliveries |
| Settings | `/admin/settings` | Connected services and changing them, totals, docs index |
| Feedback | `/admin/feedback` | Report a problem or suggest something new to the developers |

Everything is in the sidebar, which folds to icons on wide screens and opens from
**Menu** on small ones. **Ctrl K** (⌘K) opens quick search from any page: it finds
members, videos (drafts too), posts and pages. **Create** in the top bar starts a
video, post, announcement or invitation.

## Overview

Counts of members, weekly activity, practice time and paid plans, then **Needs
attention**: failed videos, undelivered messages, drafts, members at risk, and
payments that didn’t go through. Every number and row links to the list behind it,
already filtered.

## Reports & Impact

Four KPIs (total members, active this week, average progress, 30-day retention
cohort), new-members-per-month for the last 8 months, and the member progress
report.

Filters — name, class/track, plan, status, age range — are a plain GET form, so the view
is a shareable URL. **PDF** and **CSV** download exactly the rows on screen; the PDF
carries the confidentiality footer.

## Members

The roster lists name, age, track, plan, joined, progress, last activity, and
derived status. Clicking a name opens **member detail**: track and the four raw
health answers, recent sessions with progress, subscriptions, saved videos, recent
mood check-ins, and recent notifications.

Staff can **give a plan at no charge** and **suspend** or restore a member.
Suspending signs them out at once and deletes nothing. A paid Stripe plan must be
cancelled in Stripe. Only members can delete their account. Health answers are
personal data, so the panel carries the confidentiality notice.

## Calendar

`/admin/calendar` is the studio's schedule. Only staff see it; members do not.

- **Views.** Week, Month, Year and List. The address keeps the view and date, so a screen
  can be bookmarked or sent to a colleague. On a phone, a month shows a count for each day;
  tap it for the list.
- **Adding.** *Schedule*, or choose a day's number, or click an empty hour in the week view.
- **Changing.** Choose an entry. One-off entries can also be dragged to another day, or in the
  week view to another time.
- **Repeats.** Every one to four weeks, on any weekdays, with an optional last date. A change
  applies to every date. *Call off this day* removes a single one.
- **People.** Open an entry and follow *Add people to it* to keep the list of members in a class
  or event. The list shows how each person gets announcements; *Write to this class* sends one.
  Deleting the entry deletes its list. Members don't see it.
- **Finding.** Show or hide classes and events, or search title, place, instructor and notes.
- **Full screen.** The button or `F`; `Esc` leaves. Editing works there too.
- **Keys.** Arrows move, `T` today, `W` `M` `Y` `L` change the view, `N` adds.

Times are the studio's local time and are shown as entered to everyone. Every change is
recorded under Activity.

## Videos

### Catalog
The buttons above the table show one status at a time; downloads follow the choice.
Every video with inline **access level** and **status** selects. Changing status
to *Published* from anything else triggers the notification fan-out and the
message reports how many members were told. Titles link to the editor.

### Video editor — `/admin/videos/[videoId]`
Three panels:

- **Details** — title, summary, focus area, access, status, duration, master,
  level, intensity, stance, source URL. Plus counters (in progress, saved by,
  notified) and **Delete video**, which states how many member progress records
  will go with it.
- **Roadmap** — chapter and lesson builder. Add, rename, reorder (↑/↓), and
  remove chapters and lessons. Removing something that members have
  completed says so before you confirm.
- **Transcript** — one `m:ss  text` line per caption, edited as a block. Parsing
  is strict and names the offending line number; a malformed transcript is
  refused rather than partially saved. This is what drives the member-facing
  clickable transcript.

### Upload — `/admin/videos/upload`
Choose a file and its details, and whether to publish when it is ready or keep it
as a draft. It shows *Processing* while it is checked and converted. A file that
cannot be read becomes *Failed* with the reason; **Try again** repeats it.

**Early access until** keeps a video for Premium members up to and including a day.
**Tell followers about this change** sends a note with an edit; empty saves quietly.

### Skill levels — `/admin/videos/levels`
Build the Level 0 → 2 ladder: create, edit, remove, assign videos, reorder.
A video belongs to at most one level, so selecting it here moves it out of any
other level. Removing a level does **not** delete its videos — they are
unassigned, and the remaining levels' badges close up.

## Content

### Journal posts — `/admin/content/blog`
Posts are written in Markdown on a page of their own, with the finished result
beside the text. Buttons and shortcuts (Ctrl+B, Ctrl+I, Ctrl+K) add the marks, and
**How to write in Markdown** under the text lists everything available: headings,
links, pictures with captions, pictures side by side, lists, checklists, quotes,
tip and warning boxes, tables and footnotes. HTML is shown as typed, never run.

**Pictures** can be chosen, pasted or dropped into the text. Large photos are made
smaller in the browser first. The editor points out pictures without a description.

**Markdown files.** *Open a Markdown file* accepts a `.md` file together with its
pictures; each picture is uploaded and put where the file mentions it, matched by
file name. A post cannot be published while a picture is still missing. The details
at the top of the file are optional:

```markdown
---
title: Three chair exercises
category: Balance
tags: [chair, morning]
excerpt: Gentle seated movements for before breakfast.
author: Ken Ryu            # a name from the team page
date: 2027-01-15           # a later day schedules the post
cover: morning.jpg
coverCaption: The practice room
slug: chair-exercises      # only until it is published
---
```

*Download as Markdown* gives the same kind of file back, so a post can be corrected
in any text editor and opened again.

**Drafts and dates.** A draft needs only a title, and only staff can open its page.
Leave *Publish on* empty to publish at once; a later day goes live at midnight UTC.
*Move back to drafts* takes a post off the site. The web address can be changed
until the post is public, and is then **fixed**, because changing it would break
every existing link.

**Nothing gets lost.** Unsaved writing is kept in the browser and offered again. If
someone else saved the post in the meantime, saving is refused rather than
overwriting their work.

Readers can search the journal, filter by topic or tag, and follow it by RSS at
`/blog/feed.xml`.

### Team — `/admin/content/team`
CRUD plus ordering for the About page. Initials are derived from the name when
not supplied, so the placeholder avatar always has something to show.

### Focus areas — `/admin/content/categories`
The categories members filter and follow by. Each row shows how many videos and
followers it has. **A focus area with videos cannot be deleted** — `Video`
requires a category, so removing one would orphan them; the console tells you to
reassign first. Duplicate names are refused.

### Instructors — `/admin/content/masters`
Same shape. **An instructor credited on videos cannot be deleted** — the column
is nullable so it *would* succeed, but it would quietly strip the credit from
published sessions, so the console makes it deliberate.

## Announcements

A title and message to everyone, the people in one class or event, one plan, or the
followers of a focus area.

It appears in each member's notifications (the bell). An email goes only to members who
turned on *By email* in their account, which is off to begin with. Before you send, the form
shows how many people it reaches each way, and how many have turned both off. Every
announcement under *Sent* keeps its numbers.

## Staff

Invite by email; the colleague sets their own password from the link. The last
staff account cannot be removed. A forgotten password is reset from the sign-in page.

## Activity

Consequential staff actions with who and when. Deliveries that failed six times
are listed on top, with **Try again**.

## Settings

Shows which services are live and which run in local mode, and what that means.
Email, Stripe, Mux and Sentry can be changed here and work at once, without a restart.

1. **Edit** a service. A secret is never shown; leave its box empty to keep it.
2. **Check changes** tries the new values: it signs in to the mail server and sends you a
   test message, looks up the Stripe prices, tries the Mux token and signing key, or sends
   Sentry a test error. Anything that fails cannot be saved.
3. Read what will change and what it affects, then **confirm with your password**.

**Turn off** clears a service. **Back to original** returns one service to the values the server
was started with, and **Reset everything to original** returns them all. Going back is always
allowed, even if the original values no longer work; you are told if so.

Webhook secrets cannot be tried in advance, so send a test event afterwards.

The database, web address, signing secrets, media folder and background worker are only shown.
They need access to the server and a restart, and a mistake there could lock everyone out.
Changes are recorded under Activity by name, never by value.

## Feedback

For telling the developers about a problem or an idea. Choose which it is, describe it in your own
words, add pictures or files if they help (or paste a screenshot), and **Send**. Up to 5 files of
10 MB each: pictures, PDF, Word, Excel, text and short videos.

Each report becomes a GitHub issue. **Already sent** lists the last 20 and shows whether each is
waiting, done or closed. Your name and email address are not sent; Activity records who sent what.

If the repository is public, so are the reports and their files, and the page says so. Leave out
members’ names, email addresses and health details.

## Your account

`/admin/account`, also under your picture at the top right. Change your picture,
name, username, email address and password, and sign out other devices.

- **Email address:** enter the new one and your password, then open the link sent
  to the new address and press Confirm. Until then nothing changes. The old
  address is told, and can undo it for 7 days.
- **Username:** optional. Sign in with it instead of your email address.
- **Password:** at least 12 characters. Changing it signs out your other devices.

Changes to a staff address or password are recorded under Activity.

If you change the address of the first staff account, also change
`SEED_ADMIN_EMAIL` on the server. Otherwise seeding again (`SEED=always`) makes a
second staff account with the old address and the default password.

## Conventions

- **Destructive actions always confirm**, and the dialog names the collateral
  ("this also removes 4 progress records"). This audience should not lose content
  to a mis-tap.
- **Deletes are refused, not cascaded**, wherever removal would silently change
  what members see.
- **Reordering uses ↑/↓ buttons, not drag-and-drop** — keyboard- and
  touch-operable, which matters more here than the drag affordance. See
  [SPEC_COMPLIANCE.md](./SPEC_COMPLIANCE.md).
- **Every list is a real list** (`role="list"`): Chromium drops list semantics
  from a `<ul>` that is `display: flex`, so the role is declared explicitly.
- Success and failure are announced in `role="status"` / `role="alert"` regions,
  so screen readers hear the outcome.
