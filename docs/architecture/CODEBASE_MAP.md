# Codebase map

Where code lives and which suite proves it. Verified against the tree on 2026-11-29 (UI rows again on 2026-12-11); student home, admin page and
Jev rows updated on 2026-12-08. Architecture rationale is in
[system architecture](SYSTEM_ARCHITECTURE.md); contracts are in [API contracts](API_CONTRACTS.md) and
[database design](DATABASE_DESIGN.md).

## Runtime path

`npm start` builds the React student app, then `scripts/start-uni-demo.mjs` calls `startUniDemo` in
`src/local/uni-demo.mjs`. That starts a persistent PostgreSQL 18.6 cluster in the ignored `.local/track-b` folder
(`src/local/postgres.mjs`), runs migrations (`src/modules/database/migrate.mjs`, `db/migrations/`), builds the runtime in
`src/local/track-b.mjs` and serves HTTP through `apps/practice-prototype/server.mjs` on port 4180. `DEMO_PUBLIC=true` turns
on the public student-only mode used on the server (guests only, admin read-only, staff paths 404).

| Area | Code | Notes |
|---|---|---|
| Student UI (current) | `apps/candidate-web/` (React, Vite) served at `/student/` | Home with four cards, section tests, full simulation, results, About, admin page (`src/admin/` holds its badges, pagination, list filters and Jev's settings line; unit-tested without a build in `test/admin-helpers.test.mjs`) and AI studio screens. Own `package.json`. |
| HTTP host | `apps/practice-prototype/` | The HTTP server for every mode. Also holds the student app's API client (`public/app/persistent-api.js`) and server notice (`demo-notice.js`), bundled by Vite, and the in-memory `/mock/` API. |
| Shared contracts | `packages/contracts/src/` (zod schemas, routes, OpenAPI in `openapi/`) | Frozen public contracts; change only through an ADR. Generated OpenAPI is checked by `contracts:check`. |
| HTTP handlers | `src/http/` | Bank, attempts, attempt assets, local auth, guest rate limit, client IP. |
| Domain modules | `src/modules/{bank,assembly,attempts,scoring,media,identity,jobs,sources,topic-practice,generation}` | Bank lifecycle and publication gates, allocation and snapshots, attempts, binary scoring, image inspection. |
| Local demo and owner tools | `src/local/` | Launcher, seeding, practice pool, inbox import, exchange import, corrections, backups, public speedups, ZIP reader. |
| Admin page and AI studio | `src/local/admin/` + `AdminScreen.tsx`, `AiStudio.tsx` | Loopback-only writes; agent CLIs (`codex`, `claude`, `agy`) run on the owner's computer; `jev-rater.mjs` calls Jev on OpenRouter when `OPENROUTER_API_KEY` is set. |
| Owner CLI commands | `scripts/*.mjs` (`bank:*`, `questions:*`, `images`) | Each wraps a `src/local` module. Write commands back up the Bank first. |
| Question format and AI tooling | `tools/question-bank/`, `tools/question-factory/`, `tools/corpus-ingest/`, `tools/answer-verification/` | Offline only; never part of exam delivery. |
| Database schema | `db/migrations/001…034` | Append-only. Never edit an applied migration. |
| Server deployment | `infra/server/` | Release bundle, Bank upload, systemd unit, nginx. Runbook: [public demo runbook](../guides/PUBLIC_DEMO_RUNBOOK.md). |
| Browser journeys | `scripts/verify-{student-web,uni-demo,real-pool}*.mjs` | `verify-student-web-*` use Playwright from `apps/candidate-web`; the others drive headless Chromium over DevTools. Each starts its own disposable demo. |
| Visual progress board | `tools/progress-board/` ([guide](../../tools/progress-board/README.md)) | Static Vietnamese cockpit generated to gitignored `tools/progress-board/index.html` via `npm run progress:build`; parses `docs/tasks/TASK_BACKLOG.md`, `plans/`, `board.config.json`, and GitHub Issues/PRs. Deployed via `.github/workflows/progress-board*.yml`. |

`apps/staff-web`, `packages/ui` and `packages/scoring-spec` are empty placeholders.

## Student protocols

Each API version is a frozen protocol; a database connection opts into one (`withTransaction` flags in
`src/modules/database/pool.mjs`). The student app uses only the two mixed ones (ADR-009).

| API | Blueprint | Questions | Use |
|---|---|---|---|
| `/api/v4` | `blueprint/4`, `practice-binary-v3` | question/1, /2 and /3 (all six types; migration 035) | Section tests |
| `/api/v5` | `blueprint/5`, `practice-binary-v3`, chess clocks | question/1, /2 and /3 (migration 036) | Full test |
| `/api/v1`, `/api/v2`, `/api/v3` | `blueprint/1`, `/2`, `/3` | choice; numeric; choice | Older protocols; kept for history and server suites |

## Data locations (all ignored by Git)

- `.local/track-b`: the retained Bank, the owner's real content. Never write to it from tests or experiments; copy it
  with `cp -a` (parent folder mode 700) and work on the copy. Owner write commands make their own backup in
  `.local/track-b-backups/`.
- `TSA_Example_Questions/`, `data/corpus-ingest/`, `question-inbox/`: private corpus, audit evidence and pasted
  answer keys. CI never sees them, so no tracked test may depend on them (`test:corpus:private` is the opt-in exception).

## Which suite proves which area

Run the narrowest row first. Suites marked PG need PostgreSQL 18.6 binaries (`PG_BIN=/usr/lib/postgresql/18/bin` on
the owner's machine) and create their own disposable clusters.

| Change touches | Run |
|---|---|
| Anything (before every commit) | `npm run verify` (the CI gate, no PostgreSQL) |
| `packages/contracts` | `npm run verify`; after a deliberate contract change, `npm run contracts:generate` first |
| `apps/candidate-web` | `npm run verify:student`, then `npm run test:student-web:browser` for visible behaviour |
| Bank, publication, corrections (`src/modules/bank`, `src/local/*publication*`, `bank-correction`) | PG: `test:bank`, `test:question-change`, `test:owner-twins` |
| Assembly, attempts, scoring | PG: `test:assembly`, `test:attempts`, `test:grading`, `test:scoring`, `test:simulation` |
| Launcher, demo seed, public mode | PG: `test:demo:uni`, `test:demo:public`, then `test:demo:uni:browser` |
| Admin page, inbox, AI studio | PG: `test:admin`, `test:question-inbox`, `test:exchange-import` |
| Gap planning and thinking demand (`src/local/admin/coverage-targets.mjs`, `bank-coverage.mjs`, `thinking-lint.mjs`) | `node --test tests/ai/bank-coverage.test.mjs tests/ai/thinking-lint.test.mjs` (in `verify`), then PG: `test:admin` |
| Difficulty ratings (`src/local/admin/difficulty-rating.mjs`, `jev-rater.mjs`, `src/local/difficulty-store.mjs`, `bank:rate-difficulty`) | `node --test tests/ai/difficulty-rating.test.mjs tests/ai/jev-rater.test.mjs` (in `verify`), then PG: `test:admin` |
| Images | PG: `test:media`, `test:image-library` |
| Security and privacy boundaries | `node --test tests/ai/child-environment.test.mjs` (keys kept from child processes; in `verify`), then PG: `test:auth`, `test:critical:privacy`, `test:critical:student` |
| Corpus import into the Bank | PG: `test:corpus:import` |
| Documentation | `npm run docs:check` (part of `verify`) |
| Progress board (`tools/progress-board/`, `plans/`, `docs/tasks/TASK_BACKLOG.md`) | `npm run test:progress-board` (part of `verify`), then `npm run progress:build` to refresh `tools/progress-board/index.html` |

`npm run verify:db` runs the PostgreSQL suites above in sequence and prints one line per suite (`-- name ...` runs only
those, `-- --except name ...` all others). The suites share 28 test files, so the quickest full run is
`npm run build && npm run verify:db -- --shard 1/1`: every file once, five at a time, one line per file. CI runs four such
shards side by side, and skips them when a change touches only documents, plans or the progress board.
`VERIFY_DB_STREAM=1` prints output as it runs and `VERIFY_DB_SUITE_MINUTES=n` stops a suite (in a shard, a file) after n
minutes and names the test file it hangs in (CI sets 8). Suites in `verify`
must never need PostgreSQL: GitHub's runner has a different PostgreSQL version and the suites accept only PostgreSQL 18.6 or a later 18.x.
