# Pre-playback safety notice: demo guide

Feature: a safety notice appears before any higher-intensity (provisionally
`MODERATE`) or Premium video plays, and the video starts only after the member
confirms it (Nursing checklist item 28). The server withholds the playable
source until the confirmation is stored, so the dialog is not the enforcement;
see `getVideoDetail` in `src/lib/queries.ts` and the gate in
`src/lib/playback-gate.ts`.

## Set up

```bash
npm run setup      # first time: schema + seed
npm run db:seed    # before each demo: also clears the demo acknowledgements
npm run dev
```

Run it with `npm run dev` (not a production build) for the demo: in local mode
the sign-in dialog shows a **Sign in now (local link)** button, so no mailbox is
needed.

## Demo data

| Video | Intensity | Access | What it shows |
|---|---|---|---|
| `/library/standing-balance-practice` | Moderate | Free | Intensity notice, also for signed-out visitors |
| `/library/tai-chi-weight-shifts` | Moderate | Premium | Both notices in one dialog |
| `/library/seated-balance-and-breathing` | Gentle | Free | No notice: plays straight away |

| Account | Plan | Use |
|---|---|---|
| `frank-alvarez@example.com` | Basic | Signed-out sign-in from the dialog |
| `doris-nakamura@example.com` | Premium | Both notices |
| `admin@evergrace.example` / `EverGrace!Admin1` | Admin | Backup if magic links fail |

## Demo script (about 3 minutes)

1. **Gentle video plays as before.** Open *Seated Balance & Breathing*. No
   dialog; the player is there. "Only videos that need a notice are affected."
2. **Signed-out visitor.** Sign out, open *Standing Balance Practice*. The
   *Before you play* dialog lists the Moderate intensity notice and a sign-in
   form, and there is no player behind it. Close the dialog: the video still
   does not play, and *Read the safety notice* reopens it.
3. **Sign in and come back.** Enter `frank-alvarez@example.com`, press
   *Send my magic link*, then *Sign in now (local link)*. You land back on the
   same video, now with *I understand, start the video* and *Go back to the
   library*. Confirm: the player appears. Reload: it still plays, because the
   acknowledgement is stored (one row per member, video and notice version).
4. **Both notices.** Sign in as `doris-nakamura@example.com` and open
   *Tai Chi Weight Shifts*. One dialog shows the intensity **and** the Premium
   notice. This is the Decorator stack from Mini-Project 2: each rule adds its
   own notice, with no special case for "both".
5. **Accessibility.** Open the Accessibility panel, choose *Large* text and
   *High contrast*, and reopen the notice. It scales and re-tones with the
   rest of the app; the dialog traps focus and closes with Escape.

To repeat the demo, run `npm run db:seed` again.

## Notice wording (input needed from Nursing and Communication)

The wording is placeholder text in one file, `src/content/playback-notices.ts`.
We need one entry per notice in this format: **version, label, body** (for
example `intensity-v1`, "Moderate intensity", one or two plain sentences).
Fixing a typo keeps the same version. A change members must read again needs a
new version (for example `intensity-v2`), added both there and in
`PLAYBACK_NOTICE_VERSIONS` in `src/lib/playback-gate.ts`, so every member is
asked to confirm it again. The build fails if a version has no wording.

## Tests

```bash
npm test                                         # includes src/content/playback-notices.test.ts
npx playwright test e2e/playback-notices.spec.ts # needs a seeded database
```

The end-to-end spec covers the signed-out dialog and its sign-in return path,
closing the dialog without playing, confirming both notices as a signed-in
viewer (including after a reload), and a gentle video with no notice. It
cleans up the acknowledgements it creates, so it can be run repeatedly.
