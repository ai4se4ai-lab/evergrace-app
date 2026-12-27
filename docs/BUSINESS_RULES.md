# Business rules

The core rules are in [`src/lib/domain.ts`](../src/lib/domain.ts); access, billing and
practice rules are in the files named below. All are unit tested. The spec names the
prototype's `renderVals()` logic as the executable specification, so the core rules
are ports, not reinterpretations.

## Access gating

Two ordinal scales:

| Plan | Rank | | Access tier | Rank |
|---|---|---|---|---|
| `BASIC` (free) | 0 | | `FREE` | 0 |
| `MEMBER` ($9/mo) | 1 | | `MEMBERS` | 1 |
| `PREMIUM` ($19/mo) | 2 | | `PREMIUM` | 2 |

```ts
canView(video, viewer) === planRank(viewer.plan) >= accessRank(video.access)
```

- A signed-out visitor is treated as `BASIC`: they may browse, and Free videos
  play, but anything higher is locked.
- An `ADMIN` can view any tier, so staff can preview what they publish.
- `requiredPlanFor(access)` gives the cheapest unlocking plan, which is what the
  upgrade modal names in its banner.

Two more policies apply after the plan ([`src/lib/access.ts`](../src/lib/access.ts)):

- **Early access.** Until its date passes, only Premium may watch the video. It then opens to its normal plan by itself.
- **Seated safety hold.** A Seated-track member cannot play a Moderate video until they confirm they have talked to their doctor. Retaking the check-in clears that.

**What is never gated:** intensity, stance, focus, duration, master, level, and
the access tier itself are shown on every card and detail page regardless of
plan. Spec §6.7 calls this "no surprises", and it is enforced structurally —
`toCard()` builds the metadata line before it evaluates `locked`.

## Following is a paid feature

```ts
canFollow(plan) === planRank(plan) >= planRank("MEMBER")
```

Basic members see the follow chips disabled with an upsell. `toggleFollow`
re-checks the same predicate server-side and returns a refusal, so the disabled
attribute is a courtesy rather than the control.

## Health check-in → track

Scored server-side from four answers. Ported rule-for-rule from the prototype's
`computeTier()`, **in this order** — the first matching branch wins:

1. `surgery = yes` **or** `dizzy = often` **or** `mobility = seated` → **`SEATED`**
2. `mobility = supported` **or** `dizzy = sometimes` **or** `joints ∈ {significant, little}` → **`SUPPORTED`**
3. otherwise → **`ACTIVE`**

Two consequences worth stating because they look like bugs but are the specified
behaviour:

- Ordering matters. Recent surgery routes someone to `SEATED` even if they say
  they prefer standing with support — the safest branch wins.
- *Any* joint pain, including "a little", is enough for `SUPPORTED`. `ACTIVE`
  requires every answer to be unrestricted.

The `SEATED` result screen explains the safety hold described above.

Raw answers and the computed track are both persisted, so a future change to the
rule can rescore existing members rather than being applied retroactively by
accident.

### Track → suggested session

`stancesForTrack` widens as capability increases: `SEATED` → seated only;
`SUPPORTED` → seated + supported; `ACTIVE` → all three. "Today's suggested
session" is the first published video in that stance set which the member hasn't
started, ordered by level then age, falling back to the earliest published video
if they've started everything.

## Member status (derived)

```
INACTIVE  if lastActiveAt older than 14 days
AT_RISK   if lastActiveAt older than 7 days, or average Progress.percent < 25
ACTIVE    otherwise
```

Checked in that order, so the more severe classification wins. Thresholds are
exported as constants (`AT_RISK_AFTER_DAYS`, `INACTIVE_AFTER_DAYS`,
`AT_RISK_PROGRESS_THRESHOLD`) rather than inlined. On the seeded roster this
yields 9 active / 2 at risk / 1 inactive, matching the prototype's fixture.

## Practice and progress

- Only time actually played counts. Seeking does not, and neither does time that could not have passed since the last report.
- The resume position is stored apart from the time played, and progress never goes down.
- Played time is added to a row per day in the member's own time zone.

## Streak

Consecutive days with practice, counting back from today, or from yesterday when
there is none yet today. Rules: [`src/lib/practice.ts`](../src/lib/practice.ts).

## Changing sign-in details

- A new email address counts only after someone who is signed in to the account
  opens the link sent to it and presses Confirm. Signing in is required so that a
  mistyped address cannot hand the account to a stranger.
- The old address is told when a change is asked for and when it is made. For 7
  days its owner can press “This wasn’t me”: the old address comes back, every
  device is signed out, and the password is removed. Meanwhile nobody can open a
  new account on the old address.
- An address that is already in use gets the same answer on screen. Only its
  owner is told, by email.
- Changing the email or password asks for the current password, if there is one,
  unless the person signed in from an emailed link in the last 15 minutes.
- Profile photos are shown only to their owner and to staff.

## Notification reasons

Built with the prototype's exact strings:

| Follow | Reason |
|---|---|
| Category | `New in Balance` |
| Master | `New from Master Ken Ryu` |
| Level | `New in Level 0 — Foundations` |

A member who follows several matching axes receives **one** notification, with
the most specific reason (master > level > category). A notification is locked —
showing "🔒 Upgrade to watch" — exactly when `!canView(video, user)`.

Followers also hear when a published video opens to a lower plan, and when staff
write a note with an edit. Republishing a video does not announce it again.

## Plan changes

- **Upgrade:** applies when payment is confirmed. Opens a 30-day period and records an invoice.
- **Downgrade or cancel:** takes effect when the period ends; the member can undo it before then.
- **Renewal:** applied once, by the worker or by Stripe.
- **Late payment:** keeps access while Stripe retries. `unpaid` or `canceled` returns to Basic.
- **Given by staff:** has no end date, and is refused over a live Stripe subscription.

Without Stripe nobody can upgrade, and a dialog says why; moving down still
works. `BILLING_TEST_MODE=true` makes upgrades free, for testing. Rules:
[`src/lib/billing/rules.ts`](../src/lib/billing/rules.ts).
