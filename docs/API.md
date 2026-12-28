# API and Server Actions

Mutations are Server Actions by default. Route Handlers exist where an external
caller or a browser primitive needs a URL. The spec's route map (§5) lists
`/api/checkin`, `/api/mood`, and `/api/follow`; those exist and wrap the same
actions, so both entry styles are available.

## Authentication

| Route | Method | Auth | Behaviour |
|---|---|---|---|
| `/api/auth/callback?token=` | GET | none | Consumes a magic-link token, sets an httpOnly session cookie, redirects to the page the member asked for, else `/dashboard` (or `/onboarding` if the member has no track). Invalid, expired, or already-used tokens redirect to `/login?error=expired`. |

Tokens are single-use with a 20-minute expiry. Only a SHA-256 hash is stored.

### Actions

| Action | Notes |
|---|---|
| `requestMagicLink(email)` | Creates the token and sends the email. In local mode returns `devUrl` so sign-in works with no mailbox. Never reveals whether the address exists. |
| `adminSignIn(email, password)` | bcrypt. Compares against a dummy hash for unknown or non-admin accounts so response timing doesn't reveal which emails are staff. One generic error message. |
| `passwordSignIn(email, password)` | For members who added a password. `email` may be a username, here and in `adminSignIn`. |
| `changeEmail`, `resendEmailChange`, `cancelEmailChange`, `confirmEmail`, `keepEmail` | `src/actions/account.ts`. See [Business rules](BUSINESS_RULES.md#changing-sign-in-details). `keepEmail` works signed out, with the signed link from the old inbox. |
| `changePassword`, `removePassword`, `chooseAvatar`, `endSessions` | The signed-in person’s own account only. Staff cannot remove their password. |
| `requestPasswordReset`, `setStaffPassword` | Staff only, by emailed single-use link. The same page accepts an invitation. |
| `signOut()` | Deletes the session row and clears the cookie. |

## Member endpoints

| Route | Method | Notes |
|---|---|---|
| `/api/search?q=&area=` | GET | Quick search: `{ groups }`. 401 signed out. Members and drafts only for staff with `area=admin` |
| `/api/notifications` | GET | `{ items, unread }` |
| `/api/notifications` | PATCH | `{ id }` marks one read; no id marks all. Returns the fresh list |
| `/api/notifications/stream` | GET | Server-sent events; `update` means "fetch the list again" |
| `/api/videos/[videoId]/stream` | GET | Local video, with byte ranges. Access checked on every request |
| `/api/progress` | PATCH, POST | Position, and seconds actually played. Works with `sendBeacon`. 403 for a locked video |
| `/api/account/export` | GET | The member's own data as JSON |
| `/api/account/avatar` | PUT | Saves the signed-in person’s photo (raw body, PNG/JPEG/WebP, up to 1 MB) |
| `/api/account/avatar/[name]` | GET | A profile photo; its owner and staff only |
| `/api/checkin`, `/api/mood`, `/api/follow` | POST (`follow` also DELETE) | Same rules as the actions below |
| `/api/images/[name]` | GET | Uploaded pictures; public |
| `/api/health` | GET | 200 when the database answers, otherwise 503 |

### Actions

| Action | Effect |
|---|---|
| `submitHealthCheckIn` | Scores the answers on the server. Signed in: saved. Otherwise kept in a cookie |
| `createAccountFromCheckIn` | Emails a link. The answers attach only when it is used |
| `setFollow` | Paid plans only |
| `recordMood`, `setSavedVideo`, `recordProgress`, `setLessonComplete` | Activity; refused for locked videos |
| `confirmSafety` | Lifts the Seated-track hold on moderate videos |
| `markNotificationsRead`, `updateNotificationSettings` | |
| `updateProfile`, `deleteAccount`, `savePreferences` | |
| `startPlanChange` | Checkout for an upgrade; schedules a downgrade or cancellation for the period's end |
| `keepPlan` | Undoes a scheduled change |
| `confirmLocalPlanChange` | Without Stripe only |

## Staff endpoints

| Route | Method | Notes |
|---|---|---|
| `/api/admin/uploads/video`, `/image` | PUT | The file as the request body |
| `/api/admin/feedback` | POST | Multipart form: `kind`, `title`, `details`, `where`, `files`. Creates a GitHub issue and returns `{ number, url }` |
| `/api/admin/export/[report]` | GET | PDF or CSV of the filtered view |

### Actions

Every one checks the staff role first; a test calls each of them signed out and
as a member.

| File | Actions |
|---|---|
| [`admin.ts`](../src/actions/admin.ts) | `setVideoAccess`, `setVideoStatus`, `requestUploadTarget`, `createVideo`, `retryProcessing`, `saveLevel`, `deleteLevel`, `reorderLevels` |
| [`admin-video.ts`](../src/actions/admin-video.ts) | `updateVideo`, `deleteVideo`; save, move and delete for chapters and lessons; `saveTranscript` |
| [`admin-calendar.ts`](../src/actions/admin-calendar.ts) | `saveScheduleEvent`, `skipScheduleDay`, `deleteScheduleEvent`, `findPeopleForClass`, `setClassMember` |
| [`admin-settings.ts`](../src/actions/admin-settings.ts) | `checkSettings` tries values without saving; `saveSettings` needs the password and the check’s stamp |
| [`admin-content.ts`](../src/actions/admin-content.ts) | Save and delete for categories, masters, posts and team; `reorderTeam` |
| [`admin-people.ts`](../src/actions/admin-people.ts) | `setMemberPlan`, `setMemberSuspended`, `inviteStaff`, `cancelInvite`, `removeStaff`, `announcementReach`, `sendAnnouncement`, `retryDelivery` |

Publishing, opening a video to a lower plan, or writing a note with an edit
publishes an event; the reply says how many members were told.

## Webhooks and schedule

| Route | Notes |
|---|---|
| `POST /api/stripe/webhook` | Signature required, at most five minutes old, each event applied once. 503 without Stripe |
| `POST /api/mux/webhook` | Signature required. Ready: published or left as a draft. Errored: *Failed*. 503 without Mux |
| `GET`, `POST /api/cron/recompute-status` | `x-cron-secret` or `Authorization: Bearer`. Delivers waiting events, prunes, reports member statuses |

## Conventions

- **Validation** — every entry point parses input with a Zod schema from
  `src/lib/validation.ts`, shared with the client forms.
- **Errors** — actions return `{ ok, message }` rather than throwing, so forms
  can render a message. `401` for unauthenticated, `403` for plan-gated, `400`
  for malformed, `503` for an unconfigured integration.
- **Shared secrets** — compared with `timingSafeEqual`, never `===`.
