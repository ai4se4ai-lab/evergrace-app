# Integrations

The site runs without third-party accounts. Setting the variables below
switches a part over. Where a feature cannot work without them, a gray dialog
says so ([`src/lib/setup.ts`](../src/lib/setup.ts)); staff also see which are missing. `/admin/settings` shows which are live.

Staff can also change these values at `/admin/settings`
([guide](ADMIN_GUIDE.md#settings)). Such a change is kept in the `Setting` table and wins
over the variable of the same name until it is reset, **even if you later edit `.env`**. Other
instances pick it up within 10 seconds. Values are encrypted with a key made from
`AUTH_SECRET`: if that changes, they can no longer be read and the variables apply again.
`STRIPE_API_BASE` can only be set on the server.

| Part | Without keys | With keys |
|---|---|---|
| Email | Compose: a local mailbox. Otherwise printed, and a dialog says nothing was sent; in development the link is on the page too | SMTP |
| Payments | A dialog says payments are not set up. `BILLING_TEST_MODE=true` makes upgrades free instead, for testing | Stripe |
| Video | Files in `MEDIA_ROOT`, processed by ffmpeg. Partly set: uploads are refused, with a dialog | Mux |
| Errors | Server log | Sentry |
| Staff feedback | The page says it isn’t connected | GitHub issues |

Providers are chosen by two factories: `createBillingProvider`
([`src/lib/billing/index.ts`](../src/lib/billing/index.ts)) and
`createVideoProvider` ([`src/lib/media/index.ts`](../src/lib/media/index.ts)).

> The Stripe, Mux and Sentry code is tested against signed sample events and
> local stand-ins for their servers, not against live accounts. Try each in its
> test mode before relying on it.

## Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and
`SMTP_SECURE=true` for port 465. Any SMTP provider works.

Every message uses one template, [`src/lib/email-template.ts`](../src/lib/email-template.ts),
which makes both the designed and the plain-text version. The logo travels inside
the message, so it shows without fetching anything.

Sign-in, invitation and reset messages are sent at once. Notification emails are
opt-in, go through the event queue with retries, and carry an unsubscribe link.

## Stripe

```
STRIPE_SECRET_KEY=sk_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRO_MONTHLY_PRICE_ID=price_...       # Member, $9 a month
STRIPE_PROPLUS_MONTHLY_PRICE_ID=price_...   # Premium, $19 a month
```

All four are needed. The older names `STRIPE_PRICE_MEMBER` and
`STRIPE_PRICE_PREMIUM` still work. `STRIPE_PUBLISHABLE_KEY` and the yearly price
ids are placeholders: the app has no yearly plans yet.

Point a webhook at `/api/stripe/webhook` for `checkout.session.completed`,
`customer.subscription.created`, `customer.subscription.updated`,
`customer.subscription.deleted` and `invoice.paid`. To try it locally:
`stripe listen --forward-to localhost:3000/api/stripe/webhook`.

A plan changes only when Stripe confirms it. A late payment keeps access while
Stripe retries; `unpaid` or `canceled` removes it.

## Mux

```
MUX_TOKEN_ID=...
MUX_TOKEN_SECRET=...
MUX_WEBHOOK_SECRET=...             # required: unsigned webhooks are refused
MUX_SIGNING_KEY_ID=...             # required: playback addresses are signed
MUX_SIGNING_PRIVATE_KEY=...        # base64, as the Mux dashboard gives it
```

Point a webhook at `/api/mux/webhook` for `video.asset.ready` and
`video.asset.errored`. The browser uploads straight to Mux.

## Local video

The upload is streamed to disk. The worker then checks it with ffprobe, sets the
real duration, makes a poster, converts what browsers cannot play to H.264, and
publishes. A file it cannot read becomes *Failed*, with the reason shown to staff.

## Sentry

Set `SENTRY_DSN`. Errors from pages, routes, actions and the worker are sent
without the SDK ([`src/lib/error-reporting.ts`](../src/lib/error-reporting.ts)).
Query strings are left out, because sign-in links carry their token there.
Errors that happen only in the browser are not reported.

## GitHub (staff feedback)

```
GITHUB_PERSONAL_ACCESS_TOKEN=github_pat_...
FEEDBACK_GITHUB_REPO=owner/name
```

Use a fine-grained token limited to that repository, with **Issues** and **Contents** set to
*Read and write*. Both are server-only and need a restart. When the token expires, reports are
refused with a message to tell the developer.

Reports from `/admin/feedback` become issues labelled `feedback` plus `bug` or `enhancement`
([`src/lib/github.ts`](../src/lib/github.ts)). GitHub has no API for attaching files to an issue,
so they are committed to the branch `feedback-attachments`, which shares no history with the code.
Do not merge or delete it. In a public repository those files are public, and removing one for
good means rewriting that branch.
