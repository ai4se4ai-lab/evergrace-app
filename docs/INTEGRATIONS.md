# Integrations

Everything works without third-party accounts. Setting the variables below
switches a part over; nothing else changes. `/admin/settings` shows which are live.

| Part | Without keys | With keys |
|---|---|---|
| Email | Compose: a local mailbox. Otherwise printed, with the link on the page (development only) | SMTP |
| Payments | Plan changes are free and say so; periods, renewals and invoices still work | Stripe |
| Video | Files in `MEDIA_ROOT`, processed by ffmpeg | Mux |
| Errors | Server log | Sentry |

Providers are chosen by two factories: `createBillingProvider`
([`src/lib/billing/index.ts`](../src/lib/billing/index.ts)) and
`createVideoProvider` ([`src/lib/media/index.ts`](../src/lib/media/index.ts)).

> The Stripe, Mux and Sentry code is tested against signed sample events and
> local stand-ins for their servers, not against live accounts. Try each in its
> test mode before relying on it.

## Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and
`SMTP_SECURE=true` for port 465. Any SMTP provider works.

Sign-in, invitation and reset messages are sent at once. Notification emails are
opt-in, go through the event queue with retries, and carry an unsubscribe link.

## Stripe

```
STRIPE_SECRET_KEY=sk_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_MEMBER=price_...      # $9 a month
STRIPE_PRICE_PREMIUM=price_...     # $19 a month
```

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
