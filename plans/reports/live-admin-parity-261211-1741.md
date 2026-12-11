# Live admin parity audit: PC demo vs live-writable admin (OPS-109)

- Date: 2026-12-11 17:41 +07:00. Agent: GitHub Copilot (implementer, phase 2 of
  [roomier admin and live admin](../261211-1233-roomy-admin-and-live-admin/phase-02-live-admin-parity.md)).
- Question: with `DEMO_PUBLIC=true DEMO_LIVE_ADMIN_ENABLED=true` and a fake free AI key, does `AdminBao` on the
  live site see the same workbench as on the PC demo, except the deliberate differences?

## Method

- Two disposable demos from one rehearsal archive, each restored into a fresh Bank directory (the mechanism the
  public-demo tests use) plus practice-pool setup: one loopback PC demo, one public live-writable demo behind a
  TLS proxy. The retained Bank (`.local/track-b`) was never a writable source; every publish, withhold, move and
  draft below happened on a copy.
- Live admin environment: strong per-run owner password, one env-seeded contributor (`LiveHelper`), and
  `OPENROUTER_FREE_API_KEY` set to a fake value. No generation call was made and no paid call is possible with a
  fake key; opening the AI studio may fetch the public OpenRouter model list server-side, which fails closed to
  the `openrouter/free` router entry. A real free-model check is phase 4 (`AI-107`), with the owner's key.
- Evidence: a temporary API audit script (56 checks, all passed; not committed) driving both demos over HTTP,
  plus the committed browser pass in `scripts/verify-uni-demo-browser.mjs` and the suites listed at the end.

## Matrix (AdminBao unless noted)

| Area | PC demo | Live-writable | Verdict |
|---|---|---|---|
| Sign-in, language toggle, sign-out | Full workbench after login | Same screens and flow | Same (browser, both modes) |
| Startup with the default AdminBao password | Default hash accepted locally | Startup refused: no explicit password, short password, and committed default hash each rejected | Deliberate guard, proven |
| Header overview, traffic strip, section strip | Shown | Shown identically | Same |
| Tabs | Kho câu hỏi, Tạo câu hỏi, Bản nháp, Độ phủ, AI studio, Góp ý, Tài khoản, Live site | Same except **Live site** absent | Live site tab PC-only (deliberate) |
| Question list, search, filters, pagination | Same server snapshot and UI | Same | Same (browser on live) |
| Question detail (key, explanation, images) | Full | Full | Same |
| Difficulty line | Rating or studio rating as recorded | Adds “(chưa chấm độ khó bằng Jev)” when nothing rated the question | Was silent; fixed (below) |
| Publish, withhold, restore, move | Proven on the PC copy | All four proven on the live copy (API audit); publish + withhold also through the browser UI | Same |
| Bulk publish / withhold | Same route and jobs | Proven on live copy | Same |
| Inline batch edit (AI studio) | Proven (API audit) | Proven (API audit) | Same |
| Manual composer + drafts | Owner/submit same routes | Contributor submit proven (`GPT-` ids); owner publish of those drafts proven | Same |
| Coverage tab | Owner only | Owner only; GET proven | Same |
| Feedback inbox | Owner (or permitted contributor) | Round trip proven on live; default contributor gets 403 | Same |
| Accounts, sessions, audit, TOTP | Owner routes | Same routes; owner GETs and audit entries proven, contributor 403 | Same |
| Refresh button | Owner, re-reads the Bank | Owner, re-reads the live Bank; POST proven | Same |
| Update live exams button | Never shown (PC publishes through the Live site tab) | Shown after live writes; confirm proven in browser and API | Live-only counterpart of the Live site tab (deliberate) |
| Live site tab and `/api/admin/live/*` | Loopback owner publish | 404 | PC-only (deliberate) |
| Free-AI banner | Not shown | Shown to owner and contributor | Deliberate, plain in UI |
| Publish confirm free-AI checkbox | Only for free-AI questions | Every publish | Existing behaviour; phase 3 (`WEB-113`) strengthens the notice |
| AI catalog | `claude, codex, agy, openai, openrouter-free` (this machine) | `openrouter-free` only; writer select offers only it | Deliberate (free provider only) |
| AI studio web research toggle | Works through agent CLIs | Shown but the server forced it off | Was misleading; fixed (hidden on live) |
| AI studio auto-publish toggle | Owner option | Already hidden on live; server forces off (proven on chat create) | Same after the fix |
| AI studio difficulty rating | Sonnet + Hydrogen raters, Jev tie-break | Raters and Jev do not run; levels are the writer's labels | UI claimed otherwise; fixed (below) |
| Jev settings line | Status line with spending | Absent with no explanation | Was silent; fixed (explicit Jev-off line) |
| Studio attachment limits | 10 files, 24 MB/message, PDFs/text allowed | Images only, 2 MB/file, 4 MB/message, per-user session/submit caps (ADR-011) | Deliberate server caps |
| Studio send body limit | Fits the PC message cap | 4 MiB cap rejected a largest valid live message before the studio saw it | Gap; fixed (below) |
| `generate` route | Provider generation exists | 404 (no CLI or paid provider on the server) | Deliberate |
| Figure/archive upload routes | Larger body limits | Default 1 MiB limit; no current screen uses these routes on either mode | Listed for the owner (below) |
| Contributor (`SUB_ADMIN`) | Tabs: questions, create, drafts, AI (+feedback only with permission); publish routes 403 | Same tabs derived on live; publish, bulk, live-apply, accounts, coverage all `403 ROLE_FORBIDDEN`/403 proven | Same |
| Read-only public site (live admin off) | — | One tab (Kho câu hỏi), write routes 404 | Contrast proven; unchanged |

No unexplained difference remains after the fixes below: every row is either identical, a deliberate difference
shown plainly (banner, catalog, absent Live site tab, Update live exams), or listed for the owner.

## Gaps fixed in this phase

1. **Studio send body limit (live).** `ADMIN_LIVE_BODY_LIMITS` capped `ai/session/send` at 4 MiB, but the live
   studio itself accepts a 4 MiB message (two 2 MB images) which is ~5.6 MB base64-encoded — a largest valid
   message got `413` before validation. The limit now derives from the studio cap
   (`MAX_PUBLIC_IMAGE_BYTES × 2`, base64 + overhead) in `src/local/admin/admin-routes.mjs`, which also raises the
   pre-body gate for that route only (cookie + CSRF still required first). Behavioural check added to
   `uni-demo-public.test.mjs`: an authenticated oversized attachment is refused by studio validation (not 413);
   the unauthenticated same-size POST is still stopped pre-body (413).
2. **Honest live AI settings (`AiStudio.tsx`).** On live the rate-difficulty hint claimed “Sonnet, Hydrogen +
   Jev” and the web toggle was shown, while the server skips both in free mode. The hint/tooltip now say rating
   does not run on the live site, an explicit “Jev: tắt — bản trực tuyến không chấm độ khó bằng Jev” line shows
   (the overview sends no Jev status on live), and the web toggle is hidden exactly like auto-publish already was.
3. **Question detail Jev note (`AdminScreen.tsx`).** On live, a question with no Bank rating and no studio
   rating now shows “(chưa chấm độ khó bằng Jev)” beside the difficulty line.
4. **Drafts tab gating (`AdminScreen.tsx`).** The tab now follows the same permission rule as its route
   (owner, or studio/manual permission), instead of appearing for a contributor who would only get the
   restricted notice. Same on PC and live.
5. **En route (`WEB-112` layout, found by running its browser check for the first time).** The 300dvh list cap
   made 50 rows inner-scroll (~4255px of rows), contradicting the phase-1 acceptance. The cap now applies only
   above 50 rows per page; the browser check passes as written.

## Listed for the owner / phase 7 (no code change here)

- Figure/archive upload body limits stay at the 1 MiB default on live. No current screen uses those routes in
  either mode (the composer and studio use `drafts/submit` and `ai/session/send`); widening live upload limits
  is a server-surface decision for the owner's switch-on step.
- Live studio attachment caps (images only, 2 MB/file, 4 MB/message, session/submit quotas) and their English
  server error messages stay as ADR-011 approved them.
- The **Live site** tab is simply absent on live (no disabled placeholder); the admin guide table explains it.
- A real `OpenRouter Free` generation check still needs the owner's free key: phase 4 (`AI-107`).
- Switching the server on (env flags, strong passwords, free key) stays the owner's phase 7 (`OPS-112`).

## Verification evidence (2026-12-11, this branch)

| Command | Result |
|---|---|
| Temporary PC-vs-live API audit on Bank copies (56 checks) | PASS 56/56 (startup refusals, overviews, tabs, publish/withhold/restore/move, bulk, inline edit, drafts, feedback, catalog, contributor 403s, read-only contrast) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` | PASS (`status: PASS`; new live-writable pass: tabs, banner, strip, UI publish with checkbox gate + withhold, Update live exams, free-only studio with Jev-off line, contributor 403, sign-out; cleanup orphans/leftovers empty) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:admin` | PASS (42/42) |
| `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:public` | PASS (18/18, including the new send-limit check) |
| `npm run verify` | PASS |
| `npm run verify:student` | PASS (27/27 unit tests, typecheck, build) |

Screenshots from the browser run: `/tmp/tsa-uni-demo-evidence/12-live-admin-questions.png` and
`13-live-admin-ai-studio.png` (local run artifacts, not committed).
