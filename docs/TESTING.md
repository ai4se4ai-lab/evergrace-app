# Testing

| Stage | Command | Needs | Covers |
|---|---|---|---|
| Static | `npm run lint`, `npm run typecheck` | nothing | |
| Unit | `npm run test:unit` | nothing | Rules: access, billing periods, practice time, transcripts, byte ranges |
| Component | `npm run test:component` | nothing | Player, video cards, bell |
| Database | `npm run test:db` | PostgreSQL | Migrations match the schema, old databases upgrade, seed is repeatable |
| Integration | `npm run test:integration` | PostgreSQL, ffmpeg | Every action and route against a real database |
| Smoke | `npm run test:smoke` | running stack | Every public page, health, video bytes, headers |
| End to end | `npm run test:e2e` | running stack, Chrome | Member and staff journeys, every plan against every video and page, axe accessibility checks |

`npm test` runs unit and component tests. Requirement ids in test names (`BIL-2`)
come from the [implementation plan](./specs/IMPLEMENTATION_PLAN.md), whose
traceability table lists the test files for each.

## Database and integration tests

```bash
npm run services
npm run test:db
npm run test:integration
```

Each test file gets its own copy of a migrated template database, so files run in
parallel and your development data is untouched. `TEST_DATABASE_URL` points them
at another server. Without ffmpeg the media tests are skipped; `REQUIRE_FFMPEG=1`
makes that a failure, as in CI.

## Smoke and end to end

```bash
BILLING_TEST_MODE=true docker compose up -d --build --wait
npx playwright install chrome
npm run test:smoke
npm run test:e2e
```

| Variable | Default |
|---|---|
| `E2E_BASE_URL` | `http://localhost:3000` |
| `E2E_MAIL_URL` | `http://localhost:8025` |
| `E2E_BROWSER` | path to a Chromium with H.264, if Chrome is not installed |

Playwright's own Chromium cannot play H.264, so the player tests need Chrome.
The specs add and change content: use a stack you can throw away. They run one
at a time because they share a database. To go faster, run the groups CI uses
against separate stacks (`docker compose -p name`, with other ports).

## Continuous integration

[`ci.yml`](../.github/workflows/ci.yml) runs on pull requests and on pushes to
`main` and `dev`:

```
lint+types+audit ─┐
unit+component   ─┤
database         ─┼─▶ smoke ─▶ end to end (4 parallel groups) ─▶ publish
integration      ─┤                                       main and v* tags only
image build      ─┘
```

The image is built once, and the published image is the one that was tested.
Require the check **All checks passed** in branch protection. When an end-to-end
group fails, its report and traces are attached to the run.

## Things worth knowing when writing tests

- `getByRole("alert")` also matches Next's route announcer; the suites have an `alerts()` helper.
- `getByRole("link", { name: "Content" })` also matches "Skip to main content". Use `exact: true`.
- `toHaveCount` counts hidden nodes.
- Do not add a `loading.tsx` above pages that save; see [ARCHITECTURE.md](./ARCHITECTURE.md#suspense-boundaries).

## Not covered

- Live Stripe, Mux and Sentry accounts. Their code is tested with signed sample events and local stand-ins.
- Safari and Firefox.
- Load testing.
- Screen readers. axe finds only some accessibility problems; walk the checklist in [ACCESSIBILITY.md](./ACCESSIBILITY.md).
