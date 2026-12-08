# Phase 4 — Integration: browser suites and gates

Starts when phases 1-3 are finished. From then on this phase owns every file in the repository (except `.local/`,
which is never touched, and `plans/reports/lecturer-qa-drill-261208-1358.md`, which belongs to another session).

## 1. Make the whole tree compile

`npm --prefix apps/candidate-web run typecheck`, `npm run typecheck`. Fix integration mismatches between the student
app, the admin page and the server payloads of phase 3 (the shapes are fixed in phase 2's "Server payloads").

## 2. Update the browser suites to the new flows

Never delete an assertion without an equivalent or stronger one for the new behaviour. Keep each suite's existing
coverage (answers, reloads, clocks, submissions, leaks, console errors).

- `scripts/verify-student-web-browser.mjs`: the home shows three `catalog-item` cards and `full-test-card`; a section
  starts from its card (`start-<DOMAIN>`), with the guest session created by that click; `/student/?mode=practice`
  shows exactly three `catalog-item` and no `full-test-card`; hiding the board with `panel-hide` gives the question the
  full width and `panel-show` brings it back (and `panel-toggle` still works); during a full test no masthead (no
  `admin-link`, no `mode-practice` link, no brand link) and the masthead is back on the full-test home.
- `scripts/verify-uni-demo-browser.mjs`: the local home shows `admin-link` as a button; admin tabs are questions,
  coverage, AI studio (and Live site only when available); `admin-tab-inbox` is absent; difficulty badges
  (`admin-difficulty`) render; the difficulty filter narrows the list; pagination: last page, page jump and first page
  work (when the rehearsal Bank has more than one page; otherwise lower the page size).
- `scripts/verify-student-web-public.mjs`: public home shows the four cards, `landing-intro`, the notice and
  `admin-link`; the admin page signs in view-only.
- `scripts/verify-real-pool-browser.mjs`: adapt the selectors to the new flow (it is not run by default).
- `tests/` suites that assert texts or test ids of changed screens.

## 3. Gates, one at a time, in this order (`PG_BIN=/usr/lib/postgresql/18/bin`)

1. `npm run verify`
2. `npm run verify:student`
3. `npm run test:admin`
4. `npm run test:demo:uni`
5. `npm run test:demo:public`
6. `npm run test:demo:uni:browser`
7. `npm run test:student-web:browser`
8. `npm run test:student-web:public`
9. `npm run verify:db` (about 10 minutes; shared admin and difficulty modules changed)

On a failure: find the cause, fix it in the right place (product code for a product bug, the suite only when the suite
encodes the old flow), and rerun that gate. Record each command and its final result line.

## 4. Clean up

No demo, PostgreSQL cluster or browser started by this phase is left running (`ss -ltnp`, `ps`). The owner's demo on
port 4180 (started before this work) is not ours: never stop it.

## Report

For each gate: command, result (PASS or FAIL with the failing test), duration. Files changed, and for every suite
assertion that was replaced, what replaced it.
