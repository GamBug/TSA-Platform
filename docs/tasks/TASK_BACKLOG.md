# Task backlog

The single status authority for work. Rebaselined 2026-11-29; earlier records are in the
[2026-11-08 archive](https://github.com/GamBug/TSA-Platform/blob/a85ab42437a51b5e2d70e3076f09fe162bf30ddb/docs/archive/2026-11-08/TASK_BACKLOG.md) in Git history and, for the weeks up to 2026-11-29, at the Git tag
`archive/pre-cleanup-261207`
([file](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/archive/2026-11-29/TASK_BACKLOG.md)).

**How to use.** Take the highest READY card (or the one the owner names), follow the
[onboarding workflow](../agents/AGENT_ONBOARDING.md#workflow-for-one-card), and keep its status line current. Statuses:
READY, IN_PROGRESS (with implementer and starting commit), BLOCKED (with the exact decision or operation it waits for),
DONE (with commits and commands run). A BLOCKED card is never implemented on an assumption. New cards use the
[card template](#card-template) and a new ID; IDs are never reused.

## Roadmap

- **Active 2026-12-22, due 2026-12-25:** the [Mèo Mướp launch plan](../../plans/261222-1506-meomuop-launch/plan.md): `meomuop.me`, Google accounts, paw points,
  buying paw by QR (test package), the pixel tabby and the learning corner. ADR-018 and ADR-019 approved on 2026-12-22.
- **Done 2026-12-20:** the [student web redesign plan](../../plans/261220-1739-ui-ux-redesign-codex/plan.md) (Codex,
  owner-approved), live as `demo-261220-rc1` ([rollout](../../plans/reports/live-rollout-261220-1952-student-web-redesign.md)).
- **Active 2026-12-18:** the [pre-made and random tests plan](../../plans/261218-1536-premade-and-random-tests/plan.md)
  (`EXAM-104`, ADR-017): "Đề soạn sẵn" from the owner's original papers beside "Đề ngẫu nhiên", on `feat/original-papers`.
- **Active 2026-12-18:** the [knowledge, topics and exam UI plan](../../plans/261218-1111-knowledge-topics-and-exam-ui/plan.md): Science passages (`CONTENT-108`), Jev 1.16
  (`AI-108`), the handbook map and topic labels (`CONTENT-109`, `CONTENT-110`), topic spread and the reuse window (`EXAM-103`),
  the exam workspace, pixel cat and identity refinement (`WEB-116`–`WEB-118`) and the operations close-out (`OPS-113`).
- **Done 2026-12-12:** the [roomier admin and live admin plan](../../plans/261211-1233-roomy-admin-and-live-admin/plan.md) (Phases 1–7): a roomier admin
  page (`WEB-112`), the live admin made the same as the PC one on OpenRouter Free (`OPS-109`, `AI-107`) with an
  important publish notice (`WEB-113`), live-publish tags for a PC recheck (`CONTENT-107`), a live health strip and a
  change history with undo (`OPS-110`, `OPS-111`), then the owner's switch-on (`OPS-112`).
- **Done (Post-pitch wave):** the [post-pitch improvements plan](../../plans/261209-1005-post-pitch-improvements/plan.md)
  (Phases 1–8) from the lecturer pitch feedback of 2026-12-09: live-web `AdminBao` parity and configurable `SUB_ADMIN`
  authoring on OpenRouter Free (`AUTH-101`, `AI-106`, `WEB-110`), Vietnamese-first non-technical Admin UI, student
  100-question review and 2-tap in-exam feedback (`WEB-111`), remaining backlog bugs (`AI-101`, `TEST-101`,
  `CONTENT-104`, `OPS-103`), capacity benchmarking + static Vietnamese Waiting Room + speed/bundle optimization
  (`OPS-108`, `OPS-106`, `WEB-105`), and next-wave tracks (`CONTENT-105`, `EXAM-102`). Track live visually via
  [progress board](../../tools/progress-board/README.md) (`npm run progress:build` -> `tools/progress-board/index.html`).
- **Done 2026-12-08/09:** the owner's UI upgrade (`WEB-106`, `AI-105`, `WEB-107`, `WEB-104`, `WEB-108`, `WEB-109`), the
  live progress dashboard (`OPS-107`), and the six-test live release (`AI-102`, `CONTENT-103`, `OPS-104`, `OPS-102`).
  The live site changes only when the owner runs `npm run publish:live`.
- **Previous pitch plan (closed 2026-12-10):** the [pitch recovery plan](../../plans/261207-0302-pitch-recovery-and-cleanup/plan.md)
  for the lecturer pitch of Wednesday 2026-12-09. Decisions D1-D7, ADR-010
  ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-lecturer-pitch-plan--2026-12-06)) and the 2026-12-07
  decisions ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07)) stay in
  force. Pitch pack (`OPS-105`) reconciled onto `main` on 2026-12-10; PR #26 and pitch issues #7–#9 closed.

## Ready

Plan: [knowledge, topics and exam UI](../../plans/261218-1111-knowledge-topics-and-exam-ui/plan.md) (owner, 2026-12-18; implementer Claude Code from `f4e5ca2`).

## OPS-114 Chuyển TSA Practice sang meomuop.me

- Status: READY · Priority: P0 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 2](../../plans/261222-1506-meomuop-launch/phase-02-domain-cutover.md): nginx, public origin, redirects, documents. DNS and every VPS command need the owner's approval.
- Acceptance: `https://meomuop.me` serves the student app over TLS; the old domain and `www` redirect with 301; health is 200.
- Verify: `npm run verify`, `npm run test:demo:public`, `node scripts/verify-public-live.mjs https://meomuop.me --skip-load`.

## WEB-119 Mèo mướp pixel thay mèo cam

- Status: READY · Priority: P2 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 4](../../plans/261222-1506-meomuop-launch/phase-04-tabby-mascot.md): Codex-drawn frames, the waiting room and the favicon; the `PixelCat` interface stays.
- Acceptance: The tabby shows in every waiting state and stands still with reduced motion; the owner approves the preview.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run verify`.

## CONTENT-108 Every served Science question has a reading passage

- Status: DONE locally 2026-12-18 ([report](../../plans/reports/science-passages-261218-1125-audit-and-withhold.md)); the live withhold of
  the 21 versions is the owner's · Priority: P0 · Source: student reports relayed by the owner, 2026-12-18
- Problem: 21 of 254 served Science questions (Biology HTML captures of 2026-11-19) show no passage.
- Scope: read-only audit, a WITHHOLD spec rehearsed on a `cp -a` copy, studio and import validation. The live Bank is the owner's.
- Acceptance: the audit lists every served Science question without a stimulus; the rehearsal withholds exactly them; new
  Science questions without `passage_ref` are rejected with a clear reason.
- Verify: `node --test tests/ai/science-passage-audit.test.mjs`, `npm run test:admin`, `npm run test:question-inbox`, `npm run verify`.

## AI-108 Rate difficulty with Jev 1.16

- Status: DONE 2026-12-18 (code, tests and one real rating call: 5 studio questions answered by
  `typesafe/jev-1.16-20261216` for $0.000151)
  · Priority: P1 · Source: owner, 2026-12-18
- Scope: model id `typesafe/jev-1.16` in the rater, tests, browser script and guides.
- Acceptance: every Jev request and label names `typesafe/jev-1.16`; tests pass.
- Verify: `node --test tests/ai/jev-rater.test.mjs`, `npm run test:admin`, `npm run verify`.

## CONTENT-109 Map the TSA handbook's topics and skills

- Status: DONE 2026-12-18 (75 subtopics, 20 skills; [map](../question-bank/TSA_KNOWLEDGE_MAP.md)) · Priority: P1 · Source: a lecturer's feedback relayed by the owner, 2026-12-18
- Scope: a validated JSON map and its generated guide; the AI studio writer gets topic targets and knowledge notes.
- Acceptance: all fixed topics present with subtopics, skills and page ranges in our own words; the writer prompt names the
  batch's topics; new questions carry valid topic codes.
- Verify: `node --test tests/ai/knowledge-map.test.mjs`, `npm run test:admin`, `npm run verify`.

## CONTENT-110 Label every question with a topic

- Status: DONE locally 2026-12-18 (all 1,054 served versions labelled by agy and applied on a `cp -a` copy; the live apply is
  the owner's, see [guide](../guides/TOPIC_LABELS.md)) · Priority: P1 · Source: owner, 2026-12-18
- Scope: `tsa.question_topic_labels`, the `bank:topics` command (agy, validated, dry-run by default), admin topic coverage.
- Acceptance: on a Bank copy every served question has a valid label; unknown codes are rejected.
- Verify: `node --test tests/ai/topic-labels.test.mjs`, the PostgreSQL label test, `npm run test:admin`, `npm run verify`.

## EXAM-103 Spread tests over topics and keep a three-attempt reuse window

- Status: DONE locally 2026-12-18 (the live site needs the owner's deploy; `DEMO_REUSE_WINDOW=lifetime` rolls back) · Priority: P1 · Source: owner, 2026-12-18 ([ADR-016](../decisions/OPEN_DECISIONS.md#adr-016--topic-labels-topic-spread-selection-a-three-attempt-reuse-window-and-long-lived-guest-sessions-approved-2026-12-18))
- Scope: migration 039, the spread step, the reuse window with fallback, 30-day guest sessions.
- Acceptance: topic caps hold in generated tests; questions of a guest's last 3 attempts are not served while stock allows;
  otherwise the least recently seen are used and the test starts; guests keep their history for 30 days in one browser.
- Verify: `node --test tests/ai/topic-spread.test.mjs tests/integration/assembly/reuse-window.test.mjs`, `npm run test:assembly`, `npm run test:simulation`, `npm run test:demo:uni`, `npm run verify:db`, `npm run verify`.

## WEB-116 Exam workspace with the question board on the left

- Status: DONE locally 2026-12-18 (Claude Code; `npm run verify:student`, `test:student-web:browser`, `test:student-web:public`
  and `test:demo:uni:browser` pass) · Priority: P1 · Source: student and lecturer feedback, 2026-12-18; identity plan Phases 1–3
- Scope: design tokens, shared primitives, section-test and full-test screens; `data-testid` values unchanged.
- Acceptance: board left and sheet right from the large breakpoint; one question number and one clock; identity plan criteria 1–6.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:student-web:public`, `npm run verify`.

## WEB-117 Pixel cat while students wait

- Status: DONE locally 2026-12-18 (Claude Code; the waiting room's inline scripts now run under the public script
  policy, which had blocked its countdown) · Priority: P2 · Source: owner, 2026-12-18
- Scope: Codex-drawn original frames, a `PixelCat` component, waiting states of the student app, the studio and the waiting room.
- Acceptance: the cat shows wherever a student or the owner waits more than a moment; reduced motion shows a still frame.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run verify`.

## WEB-118 Refine results, entry pages and the admin under the notebook identity

- Status: DONE locally 2026-12-18 (Claude Code; `npm run verify:student`, `test:student-web:browser`, `test:student-web:public`,
  `test:demo:uni:browser` and `npm run verify` pass). The owner accepted the screenshots on
  2026-12-18 ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-push-ui-acceptance-and-the-live-rollout-of-the-handbook-topics-and-exam-ui-work--2026-12-18)) · Priority: P2 · Source: identity plan Phases 4–7
- Scope: results and review, Magic Cards and entry pages, admin shell and data views.
- Acceptance: the identity plan's criteria for those phases.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:demo:uni:browser`, `npm run verify`.

## OPS-113 Close the live data plan and list the owner's gates

- Status: DONE locally 2026-12-18 ([review and owner gates](../../plans/reports/review-261218-1346-adr015-and-owner-gates.md));
  the gates themselves are the owner's · Priority: P2 · Source: live data plan Task J; owner, 2026-12-18
- Scope: ADR-015 review of the integrated revision; owner-run gates with exact commands; guides, state and handoff.
- Acceptance: a review report; every owner action listed; documents current.
- Verify: `npm run verify`.

## EXAM-104 Pre-made tests from original papers beside random tests

- Status: DONE on `feat/original-papers` 2026-12-18 (Claude Code); live with paper `DE22-DGTD-2024` since 2026-12-19
  ([rollout report](../../plans/reports/live-rollout-261219-0023-premade-tests.md)) · Priority: P1 · Source: owner request and ADR-017, 2026-12-18
  ([decisions](../decisions/OPEN_DECISIONS.md#adr-017--original-papers-as-pre-made-tests-approved-2026-12-18))
- Scope: migration `040`, `/api/v6` papers and views, `bank:papers`, the serving copy, the admin **Đề gốc** tab and the
  student cards; random tests unchanged; no published question or answer key changes.
- Acceptance: the plan's five acceptance criteria; an incomplete section cannot be published; a paper can be taken again.
- Verify: `npm run verify`, `npm run verify:student`, `node --test tests/integration/bank/original-papers.test.mjs
  tests/integration/student-runtime/original-papers.test.mjs tests/integration/local/serving-bank-sync.test.mjs`,
  `npm run test:student-web:browser`, `npm run test:demo:uni:browser`.

## EXAM-105 Full đề soạn sẵn ghép tay

- Status: DONE 2026-12-22 (Claude Code), not released · Priority: P0 · Source: owner request, 2026-12-22 ([ADR-019](../decisions/OPEN_DECISIONS.md#adr-019--hand-picked-full-tests-approved-2026-12-22))
- Scope: migration `041`, the full-test list in `/api/v6/papers`, `bank:papers full-add|full-remove`, the panel on the admin tab **Đề gốc**, the
  student list, the serving copy; also the "Sắp có" learning corner on the home and the removal of the non-profit wording.
- Acceptance: the owner puts a full test together from three published papers and withdraws it; students choose one from a list and get
  exactly its papers; nothing combines pre-made papers at random any more.
- Verify: `npm run verify`, `npm run verify:student`, `npm run verify:db -- --shard 1/1`, `npm run test:student-web:browser`, `npm run test:demo:uni:browser`.

## AUTH-102 Đăng nhập Google cho học sinh

- Status: READY; the live switch waits for the owner's Google OAuth client · Priority: P0 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 3](../../plans/261222-1506-meomuop-launch/phase-03-google-accounts.md): migration 042, Google sign-in, one pre-made test for a guest, account menu, privacy page, account deletion.
- Acceptance: Two devices share one history; a guest keeps their history on first sign-in and is asked to sign in for a second pre-made test; accounts survive restart, restore and rotation.
- Verify: new account PostgreSQL suite, `npm run verify:db`, `npm run verify:student`, `npm run test:student-web:public`, `npm run verify`.

## PAY-101 Sổ điểm paw và giá từng loại đề

- Status: READY after `AUTH-102`; stays off for students until the owner says so · Priority: P0 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 5](../../plans/261222-1506-meomuop-launch/phase-05-paw-ledger.md): append-only ledger, daily claim, charges and refunds, balance UI, owner adjustments.
- Acceptance: Every row of the price table is tested; a repeated or concurrent request never charges twice; the balance is never negative.
- Verify: new ledger PostgreSQL suite, `npm run test:assembly`, `npm run test:simulation`, `npm run verify:db`, `npm run verify:student`, `npm run verify`.

## PAY-102 Mời bạn nhận 50 paw

- Status: READY after `PAY-101` · Priority: P1 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 5](../../plans/261222-1506-meomuop-launch/phase-05-paw-ledger.md): invite link, reward on the friend's first graded test, monthly cap.
- Acceptance: One reward per new account; self-invites and rewards over the cap are refused.
- Verify: new ledger PostgreSQL suite, `npm run verify:student`, `npm run verify`.

## PAY-103 Mua paw tự động bằng QR (SePay, đơn thử 1.000 đ)

- Status: READY after `PAY-101`; the live test order waits for the owner's SePay account · Priority: P1 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 6](../../plans/261222-1506-meomuop-launch/phase-06-qr-packages.md): migration 043, orders that buy paw, a 1.000 đ order that only tests the QR scan (no paw) labelled "Test của admin, người dùng vui lòng bỏ qua", signed webhook, QR screen, reconciliation; off by default.
- Acceptance: In SePay test mode one correct transfer is confirmed exactly once, and a paw order adds its paw exactly once; a bad signature, a replay or an underpayment does not.
- Verify: new payment PostgreSQL suite, `npm run test:demo:public`, `npm run verify:db`, `npm run verify`.

## WEB-120 Góc học tập theo chủ đề

- Status: READY, built and tested locally; the live site says "Sắp có" · Priority: P1 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 7](../../plans/261222-1506-meomuop-launch/phase-07-learning-corner.md): topic pages from the knowledge map, owner-approved notes, short practice, weak-topic hints.
- Acceptance: Every topic has an approved Vietnamese note; no handbook or exam text is copied; answers stay hidden before release.
- Verify: `node --test tests/ai/knowledge-map.test.mjs`, `npm run verify:student`, `npm run test:student-web:browser`, `npm run verify`.

## Blocked on the owner

## OPS-115 Kiểm tra và phát hành bản Mèo Mướp

- Status: BLOCKED: waits for the cards above and the owner's approval of each release · Priority: P0 · Source: owner request, 2026-12-22 ([decisions](../decisions/OPEN_DECISIONS.md#owner-request-meomuopme-accounts-paw-points-and-paid-packages--2026-12-22))
- Scope: [phase 8](../../plans/261222-1506-meomuop-launch/phase-08-release.md): full checks, rehearsal on copies, two releases, separate switches.
- Acceptance: All suites pass; balances survive a live restart; each part can be switched off alone.
- Verify: `npm run verify`, `npm run verify:student`, `npm run verify:db`, `node scripts/verify-public-live.mjs https://meomuop.me --skip-load`.

## Card template

```md
## AREA-NNN Short imperative title

- Status: READY · Priority: P0–P3 · Source: finding, decision or request
- Problem: observed behaviour with file references
- Scope: allowed surfaces; what must not change
- Acceptance: observable, testable outcomes
- Verify: exact commands
```

## Done

## OPS-116 Rút ngắn thời gian chờ CI

- Status: DONE 2026-12-22 (Claude Code) · Priority: P1 · Source: owner request, 2026-12-22 15:21
- Problem: every pull request waited 12–15 minutes. Document-only changes ran the PostgreSQL suites, 28 test files ran twice because
  suites share them, the suites ran in only two groups, and each pull request commit started two identical runs.
- Scope: `.github/workflows/contracts.yml`, `scripts/verify-db.mjs`, `scripts/verify-db-shards.mjs`; no test removed or weakened. The
  progress-board trigger follows the CI workflow's current name again.
- Acceptance: the four shards together run every file of every suite exactly once (a test proves it); document-only pull
  requests skip PostgreSQL.
- Verify: `npm run test:verify-db`, `npm run verify:db -- --shard 1/1`, `npm run verify`.

## WEB-112 Roomier admin page: page scroll with a pinned question detail

- Status: DONE 2026-12-11 (GitHub Copilot, merged by pull request 34; browser checks run afterwards by Claude Code) · Priority: P1 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11))
- Problem: the admin is viewport-locked since `WEB-108` (`App.tsx` `lg:h-dvh lg:overflow-hidden`); at 1853 x 878 the
  question list shows about two and a half questions and the detail pane is mostly empty.
- Scope: [phase 1](../../plans/261211-1233-roomy-admin-and-live-admin/phase-01-roomier-admin-page.md): `apps/candidate-web` admin layout (`App.tsx`,
  `AdminScreen.tsx`, `AiStudio.tsx`) and the layout assertion in `scripts/verify-uni-demo-browser.mjs`. Supersedes the
  "no outer-page scroll" acceptance of `WEB-108` (owner answer Q1). No route, contract or Bank change.
- Acceptance: on desktop the page scrolls to about three viewport heights; 50 rows show without an inner scrollbar at
  1280 x 720 and 1920 x 1080; the question detail stays visible (sticky) while scrolling; arrow keys and Prev/Next keep
  the selected row in view.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser`, `npm run test:student-web:public`.
- Prompt: [Copilot prompt for WEB-112](../../plans/261211-1233-roomy-admin-and-live-admin/copilot-prompt-phase-01.md)
- Done 2026-12-11: `test:student-web:public` PASS; `test:demo:uni:browser` PASS, now asserting the layout at 1280 x 720 and 1920 x 1080 (50 rows in page flow, detail in view at the last row). With 50 rows the page is about four and a half screens tall at 1920 x 1080. Arrow-key and Prev/Next row visibility has no automated check.

## OPS-109 Make the live admin the same as the PC admin

- Status: DONE 2026-12-11 (GitHub Copilot, branch `feat/live-admin-parity`, commit `3901952`; merged by pull request 35 and published in `demo-261212-rc1`) · Priority: P1 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11))
- Problem: the writable live admin (`WEB-110`, ADR-011) is built but off on the server and was never run end to end in
  a browser in `DEMO_LIVE_ADMIN_ENABLED=true` mode; the live page is view-only with one tab.
- Scope: [phase 2](../../plans/261211-1233-roomy-admin-and-live-admin/phase-02-live-admin-parity.md): a PC-vs-live feature matrix on a Bank copy with a fake free
  AI, gap fixes in the admin UI and routes (no route or contract change), a live-writable pass in the admin browser
  check, admin guide table. Deliberate differences only: the PC-only **Live site** tab and `OpenRouter Free` as the
  only live AI.
- Acceptance: the matrix shows no unexplained difference; the live-writable browser pass publishes and withholds on a
  copy; `SUB_ADMIN` still gets `403` on publish.
- Verify: `npm run verify`, `npm run test:admin`, `npm run test:demo:public`, `npm run test:demo:uni:browser`.
- Done 2026-12-11: PC-vs-live matrix on disposable Bank copies (56/56 API checks) in the [parity report](../../plans/reports/live-admin-parity-261211-1741.md); gaps fixed — live studio send body limit now fits the studio's own cap (behavioural check added), honest live Jev/rating/web settings in the AI studio, “chưa chấm độ khó bằng Jev” on unrated live questions, drafts-tab permission gating, and the 50-row list cap from `WEB-112`; live-writable browser pass added (publish + withhold through the UI, Update live exams, free-only studio, contributor 403). Figure/archive live body limits and ADR-011 attachment caps listed for the owner in the report. Verified: `test:demo:uni:browser` PASS, `test:admin` 42/42, `test:demo:public` 18/18, `verify` and `verify:student` PASS.

## WEB-113 Important notice before every publish on the live site

- Status: DONE 2026-12-11 (Claude Code, branch `feat/live-admin-parity`, commit `a617b18`; merged by pull request 35 and published in `demo-261212-rc1`) · Priority: P1 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11)); answer Q3 "notice plus one checkbox"
- Problem: the publish modal shows a small ochre checkbox only for free-AI questions (`requireFreeApiCheck` in
  `AdminScreen.tsx`).
- Scope: [phase 3](../../plans/261211-1233-roomy-admin-and-live-admin/phase-03-live-publish-notice.md): one modal for single, bulk and AI studio publish and for
  **Update live exams** on the live site: a red Vietnamese important notice (free-AI sentence added when it applies)
  and one checkbox. PC behaviour unchanged except free-AI questions.
- Acceptance: on the live-writable demo the confirm button stays disabled until the checkbox is ticked, on every
  publish path.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser`.
- Done 2026-12-11: one shared confirm dialog (`apps/candidate-web/src/admin/ConfirmModal.tsx`) shows the red notice and the checkbox on single, bulk, AI studio and **Update live exams** confirms of the live site, including the studio's **Publish again** and **Publish passed passages** buttons, which published without any confirmation before (on the PC they are unchanged). A code review of pull request 35 found seven smaller issues, fixed in commit `16d67a5`: the dialog's question count for passed drafts, plural checkbox wording, the live studio's attachment limits and texts, locked **Rate difficulty** and **Bank examples** boxes, the Jev label shown to contributors, the browser check's busy-port clean-up and stale tracking. Verified: `test:demo:uni:browser` PASS (notice and disabled confirm on single, bulk in English, studio and Update live exams, plus the two extra studio buttons), `test:admin` 42/42, `test:demo:public` 18/18, `verify` and `verify:student` PASS.

## AI-107 Check OpenRouter Free for real before the live AI studio opens

- Status: DONE 2026-12-11 on branch `feat/openrouter-free-live-check`, pull request 36 (commit `4e20998`; Claude Code, Claude Sonnet 5.5) · Priority: P1 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11))
- Outcome: [real-run report](../../plans/reports/openrouter-free-real-261211-2022.md). Ran `npm run verify`, `verify:student`, `test:admin`, `test:demo:public`, `test:demo:uni:browser`, `test:student-web:public`: all passed.
- Problem: `AI-106` was tested only with a fake `fetch`; no real free request has been made and no default free model
  is chosen.
- Scope: [phase 4](../../plans/261211-1233-roomy-admin-and-live-admin/phase-04-openrouter-free-real-check.md): three real 5-question batches (Math, Reading,
  Science) on a Bank copy in live-writable mode, `$0` models only; fixes for real-API failures with recorded-response
  tests; free requests left today shown in the studio.
- Acceptance: a report with model, lint, review, repairs, time and `cost: 0` per batch; defaults recorded; tests pass.
- Verify: `node --test tests/ai/openrouter-free.test.mjs tests/ai/child-environment.test.mjs`, `npm run test:admin`, `npm run verify`.

## CONTENT-107 Tag questions published on the live site for a recheck on the PC

- Status: DONE 2026-12-11 (GitHub Copilot, Muse Ember, pull request 37, branch `feat/live-publish-tags` stacked on `feat/live-admin-parity` at `24a6e91`,
  built in a parallel worktree while phase 4 (`AI-107`) ran in the main checkout; not yet merged or published) · Priority: P1 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11)); answer Q2 "both publish, live publishes tagged"
- Problem: once both the PC and the live site publish, the owner cannot tell which questions went live without a PC
  review.
- Scope: [phase 5](../../plans/261211-1233-roomy-admin-and-live-admin/phase-05-live-publish-tags.md): an append-only live-publish tag file beside
  `bank-generation.json` (no migration; an ADR first if one turns out necessary), carried by `npm run bank:pull-live`,
  a PC filter and badge **Đăng trên web — cần kiểm tra lại** and a **Đã kiểm tra lại** action.
- Acceptance: on two Bank copies, a live publish shows as tagged on the PC after the pull; rechecking clears it from
  the queue and keeps the history; merges are idempotent.
- Verify: `npm run test:admin`, `npm run verify:db`, `npm run verify`.
- Done 2026-12-11: `live-publish-tags.jsonl` (0600) beside `bank-generation.json` on both sides; live jobs tag every
  confirmed publish (single, bulk, AI-studio, pool), withhold, restore and move with version id, display id, action,
  username, time and free-AI provenance (`src/local/admin/live-publish-tags.mjs`, `admin-jobs.mjs`, actor threaded
  through `admin-routes.mjs` and the studio publish); `bank:pull-live` fetches the file and merges it idempotently
  after the Bank swap; the PC list gains the **Đăng trên web — cần kiểm tra lại** filter and badge, the detail shows
  who/when and **Đã kiểm tra lại** appends a recheck entry (owner-only `question/recheck`). Restore is tagged too, so
  the queue stays complete. New tests `tests/ai/live-publish-tags.test.mjs` 5/5 including the two-copy rehearsal
  (live jobs -> pull -> PC queue, second pull adds nothing). Verified: `test:admin` 42/42, `verify:student` PASS,
  `verify` PASS, `verify:db` 28/28 suites PASS (PG 18.7). No browser check for the new UI (the rehearsal Bank has no
  tag store); runbook section "Live and PC both publish" and the admin guide updated. Independent review NOT PERFORMED.

## OPS-110 Live health strip on the admin page

- Status: DONE 2026-12-11 on branch `feat/live-health-and-history` (commits `8827714`, `968b1af`; GitHub Copilot CLI, Muse Ember 1.1) · Priority: P2 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11)); answer Q4
- Problem: the owner cannot see at a glance what waits for **Update live exams**, what is unrechecked, how much free
  AI is left or when the last backup ran.
- Scope: [phase 6](../../plans/261211-1233-roomy-admin-and-live-admin/phase-06-health-strip-and-history.md): one read-only line under the admin header.
- Acceptance: the strip shows pending reload changes, unrechecked live publishes, free AI requests left, the last
  backup time and active student sessions on the live-writable demo.
- Outcome: a read-only strip under the admin header (owner only) showing, where this demo can measure them, changes
  waiting for **Cập nhật đề thi trực tuyến**, live publishes not yet rechecked on the PC, free AI requests left today,
  the last Bank backup time and active student sessions; it refreshes with the overview. Verified in `test:admin`
  (health assertions on a disposable Bank), the uni browser journey (strip on the rehearsal and live admin pages) and
  the gates below.
- Verify: `npm run test:admin` 43/43, `npm run test:demo:public` 18/18, `npm run verify` PASS, `npm run verify:student`
  29/29, `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` PASS (all 2026-12-11, PostgreSQL 18.7).

## OPS-111 Change history with undo on the live admin

- Status: DONE 2026-12-11 on branch `feat/live-health-and-history` (commits `8827714`, `968b1af`; GitHub Copilot CLI, Muse Ember 1.1) · Priority: P2 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11)); answer Q4
- Problem: the audit log exists (`admin-audit.mjs`) but has no readable view and no undo.
- Scope: [phase 6](../../plans/261211-1233-roomy-admin-and-live-admin/phase-06-health-strip-and-history.md): an OWNER-only **Lịch sử thay đổi** view in plain
  Vietnamese; undo of the latest change by restoring its pre-change backup; reverse actions for older changes; every
  undo logged and confirmed through the important notice.
- Acceptance: on a Bank copy, undoing a publish returns the version to its previous state with matching stock counts;
  undo is disabled when the backup was pruned.
- Outcome: an owner-only **Lịch sử thay đổi** tab rendering the audit log as plain Vietnamese sentences (English
  toggle kept), filterable by actor and kind. Undo of the newest Bank change restores the backup taken right before
  it (recorded per change; refused with `BACKUP_GONE` when pruned); older single-question changes undo through the
  reverse action (withhold restores to a draft awaiting publication; move-back needs the recorded old section).
  Every undo uses the red important-notice confirmation, warns when a live reload already showed the change, and is
  logged. Verified on a disposable Bank in `test:admin`: undoing a withhold returned the version to its previous
  state with matching stock counts, reverse undo restored through the reverse action, both undo routes refuse
  sub-admins, and a pruned backup refuses undo. Independent review NOT PERFORMED (the plan recommends a separate
  `/code-review` for this pull request).
- Verify: `npm run test:admin` 43/43, `npm run test:demo:public` 18/18, `npm run verify` PASS, `npm run verify:student`
  29/29, `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` PASS (all 2026-12-11, PostgreSQL 18.7).

## OPS-112 Switch the live admin on and check it

- Status: DONE 2026-12-12 (release `demo-261212-rc1`; the owner switched the live admin on and confirmed it by eye) · Priority: P1 · Source: owner request of 2026-12-11 12:33 with a screenshot of the live admin ([decisions](../decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11))
- Problem: the live server runs with `DEMO_LIVE_ADMIN_ENABLED=false` and no `OPENROUTER_FREE_API_KEY`.
- Scope: [phase 7](../../plans/261211-1233-roomy-admin-and-live-admin/phase-07-live-switch-on.md): the owner publishes the release, sets the two env values, a
  strong `AdminBao` password and the nginx admin body limit, and restarts; the agent checks from outside.
- Acceptance: `verify-public-live.mjs --skip-load` passes; the owner confirms by eye the same tabs as on the PC, the free
  AI studio, the red publish notice and the health strip.
- Verify: `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load`, `curl -fsS https://tsa.smartnovi.tech/healthz`.

## AI-102 Difficulty decision engine

- Status: DONE 2026-12-07 (engine merged with pull request 11; adjudicator source commit `04eba86` in pull request 19; 16 adjudications applied to the retained Bank at 10:49; 1055 of 1055 served questions rated) · Priority: P1 · Source: owner request and decisions D2, D3, D7 of 2026-12-06 (ADR-010 parts A and F) · GitHub issue 2
- Done 2026-12-07: a rating decided by a third model is stored with its own decision source, `adjudicator`, with the
  deciding model and its rationale (commit `04eba86`). At 10:49, after promoting the first 30 campaign questions,
  `apply-assessment.mjs retained` applied 16 blind adjudications by Claude Opus (`claude-opus-5-5`, backup
  `before-start-fEUkz3`): 1015 of 1015 served questions rated (EASY 217, MEDIUM 549, HARD 249); against all 45 gold
  labels 34 of 45 exact, 0 EASY-HARD, quadratic-weighted kappa 0.70 (`0.7045`). After promoting four more Science
  batches (40 questions), 1055 of 1055 served questions carry a stored `PASS` `DIFFICULTY_RATING` record on a `cp -a`
  copy (EASY 224, MEDIUM 559, HARD 272; `ensemble` 1047, `adjudicator` 8).
- Progress 2026-12-06: engine, store, command, endpoint provider and admin display merged with tests; rehearsed on a
  copy; initial backfill applied to the retained Bank (978 of 989 served questions rated, 4 NEEDS_OWNER and 7 undecided
  listed; [report](../../plans/reports/difficulty-backfill-261206-1712-retained-bank.md)). Gold labels written by
  Claude Fable 5.2 on the owner's decision of 2026-12-06; initial ensemble kappa 0.73 on 43 decided gold questions,
  0 EASY-HARD ([report](../../plans/reports/difficulty-agreement-261206-2203-fable-gold.md)); the 16 adjudications on
  2026-12-07 closed the remaining unrated served questions and all 45 gold comparisons.
- Problem: difficulty is an unchecked author label. `difficulty.predicted` is empty for all 989 served questions, 376
  have no label, and the whole full-test pool is labelled MEDIUM.
- Scope: [phase 2](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/plans/261206-0405-tsa-exam-grade-generation/phase-02-difficulty-decision-engine.md): rubric,
  two-rater decision rule, ratings as `tsa.validation_runs` rows with outcome PASS, `npm run bank:rate-difficulty`, the
  OpenAI-compatible endpoint provider, ratings on the admin page. No contract or migration change. A write to the
  retained Bank follows a rehearsal on a copy and the command's backup (owner's standing authority of 2026-12-06).
- Acceptance: every served question has a rating or is listed for the owner; a rating never blocks publication (test);
  agreement with the 45 gold labels is reported (target: quadratic-weighted kappa at least 0.60).
- Verify: `node --test tests/ai/difficulty-rating.test.mjs`, `npm run test:admin`, `npm run test:bank`,
  `npm run verify`, `npm run verify:student`.

## AI-103 Gap-compensating generation

- Status: DONE 2026-12-06 (pull request 13, merged `4fa454b`) · Priority: P1 · Source: owner request and decision D5 of 2026-12-06 (ADR-010 part B) · GitHub issue 3
- Outcome: coverage targets in `src/local/admin/coverage-targets.mjs`, the pure planner `bank-coverage.mjs`, the plan
  check for types and levels, `GET /local/admin/coverage` and `POST /local/admin/ai/session/fill` (absent on the public
  site), the Coverage tab and the fill queue. A real gap-planned Math batch on a copy matched its plan exactly.
  Deviations: routes use the existing `/local/admin/` prefix; Math keeps at least 2 questions per level in 10.
- Problem: `src/local/admin/question-mix.mjs` uses fixed type shares whatever the Bank lacks; only the type mix is
  enforced, the level mix is prompt text.
- Scope: [phase 3](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/plans/261206-0405-tsa-exam-grade-generation/phase-03-gap-compensating-generation.md): coverage
  targets, a pure coverage and batch-planning module, the plan check in the studio, `GET /api/admin/coverage`,
  `POST /api/admin/studio/fill` (loopback only, absent in public mode), the coverage panel.
- Acceptance: a batch plan follows the largest deficits and is enforced; the panel's totals equal a direct count on a
  copy of the Bank; one real gap-planned batch is recorded.
- Verify: `node --test tests/ai/bank-coverage.test.mjs`, `npm run test:admin`, `npm run verify`, `npm run verify:student`.

## AI-104 Thinking-demand quality for generated questions

- Status: DONE 2026-12-06 (pull request 14) · Priority: P1 · Source: owner request of 2026-12-06 · GitHub issue 4
- Outcome: `docs/guides/ai-studio/THINKING_DEMAND.md`, the lint `src/local/admin/thinking-lint.mjs`, the reviewer's
  paragraph audit, blueprints, a curated inductive Reading exemplar, two difficulty raters in the write loop with one
  "make it harder" round, strongest-model writer default. Real Reading batch on a copy (Claude Opus writer): 0
  paragraph-citing stems, 4 of 10 rated HARD, 2 first-sentence paragraphs, DETAIL 2
  ([report](../../plans/reports/thinking-quality-261206-1955-real-batches.md)). Since the owner's decision of
  2026-12-06 the second rater and the default reviewer are Gemini 4 Hydrogen in Antigravity, not Codex.
- Problem: AI Reading batches are easy to scan: most paragraphs open with their main idea, 8 of 10 stems in one batch
  name the paragraph, 6 of 10 are plain detail questions, and none of 17 questions is HARD.
- Scope: [phase 4](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/plans/261206-0405-tsa-exam-grade-generation/phase-04-thinking-demand-quality.md): design rules
  for passages and questions inside upper-secondary knowledge, a deterministic lint, the reviewer's paragraph audit, the
  rater step with one "make it harder" round, level-aware examples, strongest-model writer default.
- Acceptance: in each real Reading batch on a copy at most 2 stems name a paragraph, at least 3 of 10 questions are
  rated HARD, at most 2 paragraphs are first-sentence, DETAIL is at most 2.
- Verify: `node --test tests/ai/thinking-lint.test.mjs`, `npm run test:admin`, `npm run questions:validate`,
  `npm run verify`, `npm run verify:student`.

## OPS-104 One-action publish to live

- Status: DONE 2026-12-08 (pull request 15 merged as `1fc8849`; release gate and copy rehearsal passed on 2026-12-07 at `1719bb3`; the owner's dry run passed on 2026-12-08 on `d67b63d`, GitHub issue 8; the same command published `demo-261208-rc1` at 12:54, `.local/publish-log.jsonl` result `published`) · Priority: P1 · Source: owner request and decision D6 of 2026-12-06 (ADR-010 part E) · GitHub issue 6
- Evidence: the open and closed Bank snapshot paths matched 560 Math, 230 Reading and 195 Science questions on a
  disposable copy. The public smoke check passed against that snapshot with a loopback HTTPS proxy.
- Problem: publishing needs two shell scripts and a closed local Bank; there is no check, no single entry and no
  recorded result.
- Scope: [phase 6](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/plans/261206-0405-tsa-exam-grade-generation/phase-06-one-action-publish-to-live.md):
  `npm run publish:live` (dry run, rollback), a snapshot of the open Bank, loopback-only admin routes and button. Agents
  run only the dry run; the real run is the owner's.
- Acceptance: the command stops before the switch on any failed check and prints the rollback; the owner's dry run
  passes; the routes are absent in public mode.
- Verify: `node --test tests/ai/live-publish.test.mjs`, `npm run test:admin`, `npm run test:demo:public`,
  `npm run verify`, `npm run verify:student`.

## CONTENT-102 Typed and drag-and-drop questions in the full test's taxonomy

- Status: DONE (Claude Code, Opus 5.5, 2026-12-06; commits `eaf4176`, `583abf8`, pull request 18) · Priority: P1 · Source: owner decision D1 of 2026-12-06 (one test pool, ADR-010 part C) · GitHub issue 5
- Context: the full test draws its 100 questions from one taxonomy (owner rule, 2026-11-18), the combined simulation
  taxonomy, which holds only choice questions. On a copy of the retained Bank the real Math section test drew 6 numeric,
  4 cloze and 1 matching question, but the full test drew none ([ADR-009 note](../decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-approved-2026-11-29)).
- Scope: [phase 5, part A](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/plans/261206-0405-tsa-exam-grade-generation/phase-05-real-tsa-test-composition.md):
  move served typed and drag-and-drop questions into that taxonomy as new versions of the same questions (no copies),
  and import new studio batches there. The move on the retained Bank follows a rehearsal on a copy and the command's
  backup (owner's standing authority of 2026-12-06).
- Acceptance: a full test assembled from a copy of the retained Bank contains typed and drag-and-drop questions; served
  stock per section is unchanged by the move.
- Verify: start the launcher on a `cp -a` copy (`TRACK_B_DATA_DIRECTORY`) and count slot types of one `/api/v5` attempt;
  `npm run test:question-change`, `npm run verify:db`, `npm run verify`.
- Done 2026-12-06: `bank:question --taxonomy-version` moved 80 typed corpus Math questions and the 144 practice-pool
  questions (114 Math, 3 Reading passages) into "TSA simulation taxonomy v1" as new versions, first on a `cp -a` copy and
  then on the retained Bank with the command's backups; served stock stayed Math 560, Reading 230, Science 195, and the
  219 AI ratings of the moved questions were carried over (`--carry-ratings`). One `/api/v5` full test on the copy drew
  Math 12 numeric, 2 matching, 1 fill-in, 18 single, 1 multiple and 6 true/false; 4 full tests without repeats. New
  inbox and studio batches import into the test pool (`TSA_IMPORT_TARGET=practice-pool` keeps the old pool).

## EXAM-102 Difficulty-shaped tests

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Neon, High; approved [ADR-012](../decisions/OPEN_DECISIONS.md#adr-012--difficulty-shaped-433-assembly-with-append-only-migration-037-and-automatic-unshaped-fallback-approved-2026-12-10), append-only `db/migrations/037_difficulty_shaped_assembly.sql`, pure 4:3:3 shaper `src/modules/assembly/difficulty-shaping.mjs` with per-section automatic unshaped fallback, wired via `DEMO_SHAPED_TESTS` default `true`; verified `tests/ai/difficulty-shaping.test.mjs` 5/5, `test:assembly` 86/86, `test:bank` 190/190, `verify:db` 28/28, and 6 shaped full tests on `cp -a` Bank copy yielding 600 unique questions with Test 1 Math `16/12/12`, Reading `8/7/5`, Science `16/12/12` and Science `16/12/12` on Test 2) · Priority: P2 · Source: owner decision D4 of 2026-12-06 (ADR-010 part D) and Phase 8 Track 8B (ADR-012, 2026-12-10) · GitHub issue 5
- Done 2026-12-10: added `db/migrations/037_difficulty_shaped_assembly.sql` (`tsa.assembly_difficulty_ratings(uuid[])` for `tsa_exam` plus guarded `tsa.enable_difficulty_shaping='true'` subset-freshness verification in `tsa.assembly_commit_personal` and `tsa.assembly_commit_simulation` preserving exact unit membership, projected `rightsVersions`, projected `conflicts`, and exact `historyQuestionIds`/`historyGroupIds`), implemented `src/modules/assembly/difficulty-shaping.mjs` (40% EASY : 30% MEDIUM : 30% HARD with bundle-aware search and per-section unshaped fallback), and wired `enableDifficultyShaping` through `allocation.mjs` -> `attempts/service.mjs` -> `http/attempts.mjs` -> `student.mjs` -> `track-b.mjs` -> `uni-demo.mjs` -> `start-uni-demo.mjs` (`DEMO_SHAPED_TESTS`, default `true` in launcher, `false` in `createAllocationService`). Zero contract or route changes.
- Problem: every test was a random draw (`quotas: []`), so the level mix of a test was whatever the pool held.
- Acceptance: with the setting on, a test follows the 4:3:3 shape when stock allows; a test start never fails because of shaping; tampered narrowed manifests still reject as `STALE`.
- Verify: `node --test tests/ai/difficulty-shaping.test.mjs`, `npm run test:assembly`, `npm run test:simulation`, `npm run test:bank`, `npm run verify:db`, `npm run verify`.

## WEB-101 Keep the student's question after a reload in the full test

- Status: DONE 2026-12-07 (commit `fcd1585`; the position is kept per attempt in `sessionStorage`; `npm run verify:student`, `npm run test:demo:uni:browser` with a reload check on Reading question 7, `npm run test:student-web:browser` and `npm run verify` passed) · Priority: P1 · Source: QA finding F-02-11 (2026-11-23, reproduced on desktop and phone)
- Problem: reloading the full simulation shows question 1 again; answers are kept but the student loses their place.
  `apps/candidate-web/src/screens/SimulationScreen.tsx` keeps the index in component state only.
- Scope: `apps/candidate-web` only, no server or contract change (for example the URL or `sessionStorage`, keyed by
  attempt). Section practice may get the same behaviour if it shares the code.
- Acceptance: after answering question 7 and reloading, the same question is shown in the same section; a different
  attempt starts at question 1; nothing is stored server-side.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser` (extend its full-simulation step
  with a reload check), `npm run test:student-web:browser`.

## WEB-102 No 401 console errors when the full-test page opens before a guest starts

- Status: DONE 2026-12-07 (commit `fcd1585` and the console check after it; the page asks for the guest session first; in `npm run test:demo:uni:browser` a fresh guest at 1280 and 360 px loads no exam request and logs no console error) · Priority: P2 · Source: QA finding F-02-09 (2026-11-23)
- Problem: pressing "Thi thử đầy đủ" before the guest start sends `GET /api/v3/catalog` and `GET /api/v3/attempts`
  without a session and logs two 401s. The student is not blocked.
- Scope: `apps/candidate-web` request order only; keep the server's 401 behaviour.
- Acceptance: the simulation entry shows the guest start (or starts the guest) before any authenticated call; zero
  console errors on that path in Chromium at 1280 and 360 px.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:demo:uni:browser`.

## WEB-107 Render formulas in matching rows and cards

- Status: DONE 2026-12-08 (pull request 30, commits `da726c7` and `7b07693`, reviewed and merged into `main` on the owner's go-ahead; `npm run verify:student`, `npm run verify`, `npm run test:admin`, `npm run test:demo:uni:browser`, `npm run test:student-web:browser`, `npm run test:student-web:public`, `npm run test:demo:uni`, `npm run test:demo:public`; Bank copy count: 4 of 1,055 served questions have TeX in labels, unchanged) · Priority: P2 · Source: visual check of 2026-12-08 (throwaway demo on a `cp -a` copy of the Bank,
  full test at 1280 px), student-facing, predates WEB-106
- Done 2026-12-08: `Interactions.tsx` renders `MatchingControl` row labels, card labels, assigned drop targets, and `NumericControl`/`ClozeControl` labels with `TextWithMath`, and `ResultView.tsx` renders matching response/key target labels with `TextWithMath`. Added `apps/candidate-web/src/content/plain-math.ts` (`plainMathText`, `texToPlainText`) so native `<select>` options and `aria-label` attributes (`MatchingControl`, `TrueFalseControl`, `NumericControl`, `ClozeControl`, `plainCaption`, `plainText`) show readable Unicode without `$` or backslash commands. Counted on a `cp -a` copy of `.local/track-b`: 4 of 1,055 served questions (`Q-A6F26E87`, `Q-231AD97C`, `Q-240C38E6`, `Q-08D335A6`, all `MATCHING`) hold TeX in interaction labels before and after.
- Review fix 2026-12-08 (Claude Code review of pull request 30): the plain-text fallback printed `\frac{1}{2}a` and
  `\frac{1}{2a}` alike, dropped the bar of `\bar z` and spelled out some command names; fixed in `plain-math.ts` with
  cases in `plain-math.test.mjs` (`npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser`).
- Problem: a served Math matching question shows raw TeX in its rows and cards (`$y=\sin x+\sqrt3\cos x$`,
  `Đồ thị $C_1$`): `apps/candidate-web/src/attempt/Interactions.tsx` writes `row.label` and the card labels as plain
  text. The AI studio already refuses TeX in such labels for new batches (`plainLabels` in
  `src/local/admin/ai-studio.mjs`), so the affected questions are older Bank content.
- Scope: either render the labels with the existing formula renderer (keeping the drop-down options readable) or repair
  the affected questions through new versions with the owner's go-ahead. No answer key changes.
- Acceptance: no `$` or backslash command shows in a matching row, card or option on the student pages; dragging, tapping
  and the drop-down still answer the question.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, and a count of served questions with TeX in
  their labels before and after.
- Prompt: [Antigravity prompt for WEB-104 and WEB-107](../../plans/261208-2110-readable-formulas/agy-prompt.md)

## WEB-104 Readable maths in the admin question list

- Status: DONE 2026-12-08 (pull request 30, commits `47dbfd5` and `7b07693`, reviewed and merged into `main` on the owner's go-ahead; `npm run verify:student`, `npm run verify`, `npm run test:admin`, `npm run test:demo:uni:browser`, `npm run test:student-web:browser`, `npm run test:student-web:public`, `npm run test:demo:uni`, `npm run test:demo:public`) · Priority: P3 · Source: QA finding F-02-04 (2026-11-23), admin-only
- Done 2026-12-08: `src/local/admin/admin-bank.mjs` (`questionPreview`) wraps `math` blocks in `$...$` and avoids splitting inline `$...$` or `\italic{...}` across the 220-character limit while preserving raw TeX in `preview` for search; `AdminScreen.tsx` renders each preview line with `TextWithMath` inside a memoized `QuestionListRow` with `line-clamp-2`, and `index.css` keeps `.content-math.inline` inline inside list previews so narrow viewports do not clip vector arrows or italic letters. Measured on a `cp -a` copy of the 1,526-version Bank: page-2 switch rendered 50 rows (152 formulas) in 193 ms with 0 leaks and 0 px horizontal overflow at 360 px.
- Problem: list previews show raw TeX such as `$\vec u=(2;-2;1)$`; the open question renders correctly.
- Scope: `apps/candidate-web/src/screens/AdminScreen.tsx`, reusing the existing content renderer.
- Acceptance: previews render formulas or show readable text without `$` and backslash commands; the list stays fast with
  the full Bank loaded.
- Verify: `npm run verify:student`, `npm run test:admin` (PG), `npm run test:demo:uni:browser`.
- Prompt: [Antigravity prompt for WEB-104 and WEB-107](../../plans/261208-2110-readable-formulas/agy-prompt.md)

## TEST-101 Run the PostgreSQL suites in CI

- Status: DONE 2026-12-10 (`.github/workflows/contracts.yml` `verify-db` job passed two consecutive GitHub Actions runs on `main`: run `4847569` at `82342b0` in `14m27s` and run `4848926` at `82d09f4` in `17m57s`, 28/28 suites, 0 failures) · Priority: P2
- Problem: CI ran only offline suites; 28 database suites ran only on the owner's machine.
- Scope: `.github/workflows/contracts.yml` (`verify-db` job provisioning PostgreSQL 18.x and running `npm run build` + `npm run verify:db`).
- Acceptance: CI job runs `npm run verify:db` and passes consecutively on pushes; run time recorded (`14m27s`–`17m57s`).
- Verify: GitHub Actions workflow runs `4847569` & `4848926`, `PG_BIN=/usr/lib/postgresql/18/bin npm run verify:db`.

## WEB-115 Remove the New question and My drafts admin tabs

- Status: DONE 2026-12-12 (Claude Code, branch `feat/ai-studio-chat-layout`) · Priority: P2 · Source: owner request of 2026-12-12 00:28 ([decision](../decisions/OPEN_DECISIONS.md#owner-decision-remove-the-new-question-and-my-drafts-tabs--2026-12-12))
- Problem: the owner does not want the manual composer (**Tạo câu hỏi**) or the **Bản nháp của tôi** list in the admin
  panel; new questions come from the AI studio.
- Scope: `apps/candidate-web` (`AdminScreen.tsx`, removed `CreateQuestionPanel.tsx`, `AccountsPanel.tsx`,
  `admin-i18n.ts`, `api/admin.ts`), the live tab list in `scripts/verify-uni-demo-browser.mjs`, the admin guide. No
  server route, contract or Bank change.
- Acceptance: neither tab shows for the owner or a contributor on the PC or the live admin; the other tabs and the AI
  studio's contributor save keep working.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser`, `npm run test:student-web:public`.

## WEB-114 Chat-app layout for the AI studio and a slimmer admin header

- Status: DONE 2026-12-12 (Claude Code, branch `feat/ai-studio-chat-layout`) · Priority: P1 · Source: owner request of 2026-12-12 00:07 with screenshots of the studio, Qwen's chat page and the admin header
- Problem: since `WEB-112` the studio thread had a 70dvh minimum inside a growing page, so at 1853 px the page was
  about 2,400 px tall and the composer sat below the fold; the site bar, admin header, buttons row, health strip and
  tabs took about 260 px before any content.
- Scope: `apps/candidate-web` only (`App.tsx`, `ui/Shell.tsx`, `screens/AdminScreen.tsx`, `screens/AiStudio.tsx`,
  `admin/AdminIcons.tsx`), the studio layout assertion in `scripts/verify-uni-demo-browser.mjs` and the admin guide.
  No route, contract or Bank change; the other tabs keep `WEB-112` page scroll.
- Acceptance: from 1024 px the studio fills the screen (no page scroll at 1280 x 900 and 1920 x 900) with the composer
  in view; chat list, centred conversation and settings sit side by side without overlap and both side panels fold
  away; the admin page shows a compact site bar and a two-line header block.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:demo:uni:browser`, `npm run test:student-web:public`.

## CONTENT-106 Attach explanations to factory-imported Reading passage questions outside the pool

- Status: DONE 2026-12-11 (closed without a change on the owner's decision: the 100 stay as they are, [record](../decisions/OPEN_DECISIONS.md#owner-decision-leave-the-100-reading-questions-without-explanations--2026-12-11)) · Priority: P3 · Source: `CONTENT-105` campaign of 2026-12-11
- Problem: 100 served Reading questions in taxonomy `Track B retained corpus Reading 18c8bbf7-186e-4853-a579-65f16dd45f99` (outside `TSA simulation taxonomy v1`, drawn by no test) still carry the placeholder explanation. Their reviewed Vietnamese explanations are preserved in `.local/explanation-backfill/state.json` (NEEDS_OWNER), but revision fails `REFERENCE_NOT_FOUND`: factory-imported stimulus references live in `factory/3/...` namespaces under factory external IDs, while `loadManualReferences` (`src/modules/bank/questions.mjs`) resolves the stimulus in `manual/1` by `stimulus_version_id`. The same limitation hits any manual `REVISE` correction of those questions.
- Scope: ADR with impact and migration analysis first, then the minimal bank change to translate factory stimulus references during manual draft revision. No answer-key, content or contract changes without the ADR. The owner may instead decide to withhold or ignore these outside-pool copies.
- Acceptance: the 100 reviewed explanations attach as new versions with served stock and all published answer keys unchanged, verified on a `cp -a` copy before retained Bank application; or the recorded owner decision dispositions the 100 otherwise.
- Verify: `node --test tests/ai/explanation-backfill.test.mjs`, `PG_BIN=/usr/lib/postgresql/18/bin node --test tests/integration/local/explanation-backfill.test.mjs`, `npm run test:bank`, `npm run verify`

## WEB-105 Retire the legacy student screens

- Status: DONE 2026-12-11 (Claude Code, Claude Sonnet 5.5; branch `chore/retire-legacy-screens-docs` from `db563fc`, merged into `main` by pull request 31, merge commit `7fbad30`) · Priority: P3 · Source: [owner approval of 2026-12-07](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07) and [owner instruction of 2026-12-11](../decisions/OPEN_DECISIONS.md#owner-instruction-retire-the-legacy-screens-and-documents--2026-12-11)
- Done: removed the old student and staff screens, their stylesheets and fonts, every `*-journey.mjs`, the old browser verifiers and fixture launchers, 53 npm scripts, the screen unit tests, `fixture-demo` and `review-demo`. The host now serves only `/student/`, the waiting room and the `/mock/` API, and sends the bare home page to the student app. Kept: `persistent-api.js`, `demo-notice.js`, every API route, the Bank, factory tools and their suites.
- Verify (all passed 2026-12-11): `npm run verify`, `verify:student`, `verify:db` 28/28, `test:factory:reading`, `test:factory:generic`, `test:factory:manual:transport`, `test:topics`, `test:staff:review`, `test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser`.

## OPS-106 Retire legacy documents, scripts and local data

- Status: DONE 2026-12-11 (same branch and approvals as WEB-105; backups pruned in Phase 7 on 2026-12-10) · Priority: P3 · Source: owner request of 2026-12-07
- Done: removed the 12 legacy guides, the manual accessibility packet for the old screens, the roadmap, both pinned research documents, both review records and the 2026-11-08 archive; `scripts/check-docs.mjs` no longer pins them; the 68 archived task IDs stay reserved in [Retired task IDs](#retired-task-ids); links in the decision records point to Git history.
- Local data: `.local/pitch-261207` (about 1.4 GB of untracked rehearsal copies, campaign scripts and logs) deleted on the owner's word of 2026-12-11; the other small `.local` folders stay.
- Verify (all passed 2026-12-11): `npm run verify`, `verify:student`, `verify:db` 28/28, `test:factory:reading`, `test:factory:generic`, `test:factory:manual:transport`, `test:topics`, `test:staff:review`, `test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser`.

## CONTENT-105 AI explanation backfill campaign for 825 served questions

- Status: DONE 2026-12-11 (Muse Ember, Copilot CLI; owner-confirmed scope all 825 served, retained-Bank apply after copy rehearsal, then live publish; commits `a2e548b`, `48a467d`; 825/825 generated and blind-reviewed, 725 applied as new versions on a `cp -a` copy and on the retained Bank with served stock `{MATH 562, READING 240, SCIENCE 245}` and all 1,047 answer keys verified unchanged, test-pool placeholder coverage 555 -> 0; live release `demo-261210-rc3` at `48a467d` published and verified 17/17; the remaining 100 factory-imported Reading passage questions outside the pool are NEEDS_OWNER under `CONTENT-106`) · Priority: P2 · Source: owner post-pitch next-wave track 8A of 2026-12-09 ([phase 8](../../plans/261209-1005-post-pitch-improvements/phase-08-optional-next-wave.md))
- Done 2026-12-11: campaign passes were 802 ready + 23 rejected, then +12, then +11 with swapped providers (`agy` Gemini 4 Hydrogen Medium writer, `claude` Sonnet blind reviewer; pass 3 `claude` writer / `agy` reviewer). Fixed three scale bugs in rehearsal: LaTeX JSON-escape repair (`repairJsonEscapes`), per-batch writer/reviewer failure isolation, and in-transaction confirmation of the OPEN exact-twin relations draft creation auto-creates (exported `confirmTwinInTransaction` from `owner-publication.mjs`), which had blocked all 540 multi-member equivalence-group questions. Retained apply backed up first (`.local/track-b-backups/before-start-pvbwWs`); state in `.local/explanation-backfill/state.json` records APPLIED 725 / NEEDS_OWNER 100 with the reviewed explanations for the 100 preserved. Verified: unit 4/4, PG integration 2/2 (including the new exact-twin case), `test:question-change` 4/4, `test:bank` 190/190, `test:local` 164/164, `npm run verify` PASS, publish dry-run PASS, live `verify-public-live --skip-load` 17/17 PASS.
- Problem: 825 of 1,047 served questions (555 in the test pool; originally 833 before `CONTENT-104`) still carry the source-capture placeholder `"No explanation retained in the source capture. Owner review required."`, limiting the educational value of post-submission review sheets.
- Scope: resumable batch script (`scripts/backfill-explanations.mjs`, `npm run bank:backfill-explanations`) generating Vietnamese explanations with blind reviewer checks against the unchanged published answer key, rehearsed on a `cp -a` Bank copy before owner-approved bulk promotion. Zero DB migration or answer-key changes.
- Acceptance: reviewed batches add Vietnamese explanations as new versions (including whole-passage re-bundling and difficulty-rating carry-over) without altering any published answer key or served stock count, verified on a copy before retained Bank application.
- Verify: `node --test tests/ai/explanation-backfill.test.mjs`, `PG_BIN=/usr/lib/postgresql/18/bin node --test tests/integration/local/explanation-backfill.test.mjs`, `npm run test:question-change`, `npm run test:bank`, `npm run verify`.


## OPS-108 Capacity load test, static waiting room and performance optimization

- Status: DONE 2026-12-10 (Phase 7 on `main`; `verify:student` 26/26 with `251.77 kB` initial JS and `0` `>500 kB` warnings; `tests/ai/capacity-gate.test.mjs` 2/2; `verify:db` 28/28 suites including `test:demo:uni` 21/21 and `test:demo:public` 18/18; `test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser`, and `verify` PASS; benchmark on `cp -a` Bank copy passed `50` concurrent devices with `0%` errors) · Priority: P1 · Source: owner post-pitch direction A5 and A7 of 2026-12-09 ([phase 7](../../plans/261209-1005-post-pitch-improvements/phase-07-capacity-waiting-room-and-optimization.md))
- Done 2026-12-10: code-split `apps/candidate-web` (`FullTestGate.tsx`, `React.lazy` routes + `ResultView`, Vite 8 `codeSplitting.groups` + filtered `modulePreload`, initial JS `823.60 kB -> 251.77 kB`, `SITE_AT_CAPACITY` redirect); restricted `public-demo-speedups.mjs` caches (`demo_question_sources_done`, `demo_question_ancestors_done`, `demo_form_slots_question_idx`) to `APPROVED` + delivery-checked versions and enabled in local + public modes; tuned `examPool` (`max: 4 -> 16`) & `identityPool` (`max: 4 -> 8`), raising zero-error benchmark ceiling on `cp -a` Bank copy from `20` to `50` concurrent `/api/v4`+`/api/v5` devices (`recommendedMaxActiveDevices: 32`); upgraded `verify-public-live.mjs` to `/api/v4` & `/api/v5`; added `infra/server/waiting-room.html` (`2,636 bytes` `< 4 KB`), `src/http/capacity-gate.mjs` (active session & admin bypass), nginx `limit_conn`/`limit_req`/`error_page 502 503 504`, and AdminBao `traffic` strip. Measured report in [capacity report](../../plans/reports/capacity-and-optimization-report.md).

## CONTENT-104 Decide the corpus Math questions that no test draws

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Hydrogen, High; owner-approved 2026-12-07; rehearsed on `cp -a` copy, backed up to `.local/track-b-backups/pre-content-104-261210` and `before-start-W0fRkK`, applied `npm run bank:correct` `WITHHOLD` on the 8 held versions; fresh copy verified Math served 562, Reading 240, Science 245, total 1047, pool Math 392, `verify-simulation-capacity.mjs` 6 full tests) · Priority: P2 · Source: campaign audit of 2026-12-07 and [phase 6](../../plans/261209-1005-post-pitch-improvements/phase-06-remaining-bugs-and-ci.md)
- Done 2026-12-10: withheld the 8 held corpus Math versions (`0ae19c73`, `54af473e`, `5d50632c`, `92625bce`, `9c6cce59`, `e176f2f8`, `fe90995a`, `ffe5c50f`) with zero answer-key edits under the owner's 2026-12-07 approval, leaving the 170 corpus copies untouched. Rehearsal and fresh post-apply verification on `cp -a` copies confirmed `served: { MATH: 562, READING: 240, SCIENCE: 245 }` and `verify-simulation-capacity.mjs` still commits 6 repeat-free full tests (`upperBound: 6`, `MATH: 392`).

## OPS-103 Move the documentation checker out of Markdown

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Hydrogen, High; commit `6bb0e72`; pre-edit `node scripts/check-docs.mjs` byte-identical to baseline; post-edit `links: 736` (`+1`), `tasks: 102`, `errors: []`; `npm run test:docs` 13/13 and `npm run verify` PASS) · Priority: P3 · Source: [phase 6](../../plans/261209-1005-post-pitch-improvements/phase-06-remaining-bugs-and-ci.md)
- Done 2026-12-10: extracted `runDocsCheck` from `docs/quality/TEST_STRATEGY.md` into `scripts/check-docs.mjs` without altering any validation rule, updated `package.json` (`docs:check`) and `tests/quality/docs-check.test.mjs`, and replaced the embedded block in `TEST_STRATEGY.md` with a link to `scripts/check-docs.mjs`.

## AI-101 Check topic codes and the transcription rights rule in question intake

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Hydrogen, High; commits `49bd6b5`, `bb7d91d`; `npm run test:question-bank`, `npm run test:question-inbox`, `npm run test:exchange-import`, `npm run test:admin`, `npm run verify:student`, `npm run verify:db` 28/28, `npm run test:demo:uni:browser`, and `npm run verify` all PASS) · Priority: P2 · Source: QA findings F-05-03 (reproduced) and F-05-05 (confirmed by test)
- Done 2026-12-10: `validateExchange` in `tools/question-bank/validate.mjs` checks `question.topic` against `SUBJECT_TOPICS` and emits `UNKNOWN_SUBJECT_TOPIC` in `report.warnings` (keeping `packages/contracts` frozen and `--topic-map` in `test:exchange-import` working), `ai-studio.mjs:localProblems` surfaces `UNKNOWN_SUBJECT_TOPIC` as a fixable/blocked problem across studio batches, inline edits, and manual draft submissions, `CreateQuestionPanel.tsx`/`BatchQuestionEditor.tsx` provide valid per-section topic `<select>` choices instead of defaulting to `GENERAL`, and all 5 invalid topic examples in `docs/question-bank/examples/valid/` were updated (`tests/ai/question-bank-tools.test.mjs`, `tests/integration/local/ai-studio.test.mjs`). Also cleaned up stale `outsideTests` pool warning (`AiStudio.tsx`) and retired `Cloze/matching` banner (`start-uni-demo.mjs`, `uni-demo.test.mjs`).
- Owner decision note (`F-05-05` confirmed): `tests/ai/question-inbox.test.mjs` confirms `isTranscription` in `src/local/practice-pool.mjs` classifies identical content solely by the `SRC-` vs `GPT-` `batch_id` prefix. Content-rights policy was not changed unilaterally; if the owner wants content/provenance checks beyond the batch-id prefix, record a separate rights decision first.

## CONTENT-103 Fill the test pool to six full tests

- Status: DONE 2026-12-08 (6 full tests measured on a copy of the frozen Bank: `verify-simulation-capacity.mjs`, exit 0, 600 unique questions; 70 questions in 7 batches, each review PASS and two ratings; [freeze report](../../plans/reports/content-campaign-261208-1318-at-freeze.md); the optional Reading and Math batches were not run) · Priority: P1 · Source: owner request of 2026-12-07 ([campaign authority](../decisions/OPEN_DECISIONS.md#lecturer-pitch-campaign-authority--2026-12-07)) · GitHub issue 7
- Progress 2026-12-07:
  - 10:49: promoted the first three gap-planned batches (`GPT-MATH-261207-A` EASY 1 / MEDIUM 7 / HARD 2,
    `GPT-READING-261207-A` 1 / 4 / 5, `GPT-SCIENCE-261207-A` 2 / 2 / 6; 30 questions, Claude Opus writer, Gemini 4
    Hydrogen reviewer, backup `pre-promotion-261207`, `.local/pitch-261207/retained-promotion-261207.log`).
  - Since 10:49, on the owner's 10:46 Science choice ("Gemini 4 Neon writes, Claude Opus reviews";
    [record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07)): promoted four
    Science batches of 10 (`GPT-SCIENCE-261207-B` at 11:16, backup `pre-science-B-261207`, EASY 3 / MEDIUM 1 / HARD 6,
    logged in `.local/pitch-261207/retained-promotion-261207.log`; `GPT-SCIENCE-261207-C` at 15:01,
    `pre-science-C-261207`, 1 / 3 / 6; `GPT-SCIENCE-261207-D` at 15:27, `pre-science-D-261207`, 0 / 5 / 5;
    `GPT-SCIENCE-261207-E` at 15:55, `pre-science-E-261207`, 3 / 1 / 6) — 40 Science questions, all lint 0, twins 0,
    review PASS, rated.
  - Measured on a `cp -a` copy (`node scripts/verify-simulation-capacity.mjs .local/track-b .local/pitch-261207/capacity-after-science`):
    deliverable Math 392, Reading 140, Science 245 (pool 777, served 1055), `upperBound` 6; committed **6** full tests
    for one guest (600 unique questions, 600 unique versions, 68 whole bundles, 68 unique passages). Pool
    typed/fill-in/matching stock is Math 143, Reading 4, Science 30; pool rated levels are Math 28 / 221 / 143,
    Reading 59 / 70 / 11, Science 72 / 118 / 55.
- Problem: one pool feeds every test. On 2026-12-07 at 07:54 it supported 4 full tests without a repeated question;
  Science held 195 of the 240 questions that six tests need, Reading and Science had no typed, fill-in or drag-and-drop
  stock in the pool, Reading had 6 HARD questions and Math 27 EASY ones.
- Scope: [phase 2](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-02-land-the-campaign-results.md) (promote the three reviewed batches) and
  [phase 3](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-03-fill-the-pool-to-six-full-tests.md) (more gap-planned batches, Science first, until the
  content freeze on Tuesday 2026-12-08 at 10:00). The owner allowed these writes to the retained Bank for Claude Code
  sessions on 2026-12-07 ([record](../decisions/OPEN_DECISIONS.md#owner-decisions-for-the-pitch-recovery-plan--2026-12-07)); each follows a rehearsal on a copy with the identical batch and a backup.
- Acceptance: the number of full tests without repeats is measured on a copy of the frozen Bank and reported (target
  6); every promoted question has review PASS by the independent reviewer, two ratings and recorded models; the
  reports are in `plans/reports/` with numbers only.
- Verify: `node scripts/verify-simulation-capacity.mjs .local/track-b PRIVATE_OUTPUT_DIRECTORY`,
  `npm run test:demo:uni:browser`, `npm run verify`.

## WEB-111 Student 100-question review, choice-first in-exam feedback and print sheet

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Hydrogen, High; commits `855330b`, `40b671e`; `student-feedback.test.mjs` 4/4, `verify:student` 26/26, `test:admin` 42/42, `test:demo:public` 17/17, `test:critical:privacy` 2/2, `test:demo:uni` 21/21, `test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser`, and `npm run verify` all PASS) · Priority: P1 · Source: owner post-pitch direction A6 and Q3 of 2026-12-09 ([phase 5](../../plans/261209-1005-post-pitch-improvements/phase-05-ux-convenience-and-review.md))
- Done 2026-12-10: implemented `normalizeSimulationReview` in `apps/candidate-web/src/api/simulation.ts` across all 6 interaction types (`simulation-review.test.mjs`), extracted shared `ReviewList.tsx` and wired 100-question post-grade review in `SimulationScreen.tsx` with section tabs and `Lời giải`, added flag dots/legend/filters/shortcuts/`onDirtyChange` and per-section submit counts to `SimulationScreen.tsx`, reload position persistence (`sessionStorage`) + board filters to `AttemptScreen.tsx`, rate-limited `POST /local/feedback` + server-side attempt-owned `slotId` resolution + `0600` JSONL store (`src/local/student-feedback.mjs`, `track-b.mjs`, `uni-demo.mjs`, `admin-routes.mjs`), Vietnamese 2-tap `QuestionFeedbackButton` + `GeneralFeedbackModal` (`FeedbackWidgets.tsx`), `FeedbackPanel.tsx` with unread badge and 1-click "Open question" jump in `AdminScreen.tsx`, browser-local practice history (`history.ts`, `HomeScreen.tsx`), and `@media print` red-pen PDF sheet (`index.css`, `ResultView.tsx`, `SimulationScreen.tsx`). Zero contract or DB migration changes.
- Problem: full-simulation results do not render the 100-question answer/explanation review, the question board lacks flag dots/filters/shortcuts, section tests lose scroll position on reload, and students have no easy in-exam or site-wide feedback flow.
- Scope: `normalizeSimulationReview` for all 100 `/api/v5` result items (zero backend contract change), flag dots/legend/filters/shortcuts/`onDirtyChange`, section-test reload persistence, 2-tap Vietnamese choice-first feedback during active tests + post-review + site-wide routed to an Admin Feedback Inbox, and browser-local practice history + `@media print` red-pen PDF sheet.
- Acceptance: all 100 full-simulation answers/explanations render post-grade with zero pre-grade leakage; 2-tap in-exam feedback submits without pausing timers or dropping unsaved answers; Admin Feedback Inbox triages reports and jumps to the question.
- Verify: `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:demo:uni:browser`, `npm run verify`.

## WEB-110 Live-parity non-technical AdminBao and Sub-Admin workbench

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Hydrogen, High; commits `09fee92`, `f8c88bf`, `b9f416a`; `backup-retention.test.mjs`, `live-sync.test.mjs`, `test:question-change` 4/4, `test:demo:public` 17/17, `test:admin` 42/42, `verify:student` 23/23, `test:demo:uni:browser`, `test:student-web:public`, `test:critical:privacy` 2/2, and `npm run verify` all PASS) · Priority: P1 · Source: owner post-pitch direction A1, A3, A6 and Q2 of 2026-12-09 ([phase 4](../../plans/261209-1005-post-pitch-improvements/phase-04-subadmin-workbench-and-staging.md))
- Done 2026-12-10: implemented rolling backup retention (`keepLast=20`, `keepDays=7`) in `database-backup.mjs`, `bank-generation.json` sync watermark + divergence guard in `live-sync.mjs`/`live-publish.mjs` + `npm run bank:pull-live` (`scripts/pull-live-bank.mjs`), pre-body cookie+CSRF `authorizeLargePost` gate & `Connection: close` on 413 in `apps/practice-prototype/server.mjs`/`track-b.mjs`, interactive whole-passage publish + multi-protocol `--versions` bulk withhold in `owner-publish.mjs`/`question-change.mjs`/`admin-jobs.mjs`, unified `POST /local/admin/drafts/submit` + `GET /local/admin/drafts` + inline `editQuestion` dual sync + `live-apply` in `ai-studio.mjs`/`admin-routes.mjs`/`uni-demo.mjs`, and Vietnamese-default (`vi`) + 1-click EN Admin workbench (`admin-i18n.ts`, `AdminScreen.tsx`, `AiStudio.tsx`, `BatchQuestionEditor.tsx`, `CreateQuestionPanel.tsx`, `CoveragePanel.tsx`, `AccountsPanel.tsx`, `PublishLivePanel.tsx`, `nginx-tsa.conf`, `tsa-demo.service`, `install.sh`, `ADMIN_PAGE.md`, `PUBLIC_DEMO_RUNBOOK.md`). Zero contract or DB migration changes.
- Problem: live admin is read-only (`DEMO_PUBLIC=true`), Admin UI exposes technical terms/UUIDs/typed confirmation phrases in English only, and contributors have no inline batch editor, 6-type manual question composer, or staging queue.
- Scope: writable live `AdminBao` parity on `/var/lib/tsa/track-b` with rolling backup retention, 1-click "Update live exams" reload, and live-vs-local Bank sync guard (`bank:pull-live`); Vietnamese-default Admin UI with 1-click English toggle (`admin-i18n.ts`); persistent Free-API quality warning banner; inline question editor, 6-type manual composer, dry-run bulk publish/withhold, and pre-body auth gate in `server.mjs`.
- Acceptance: `AdminBao` manages Bank, accounts, AI Studio (Free API), and live exam updates from live web without CLI jargon; `SUB_ADMIN` drafts save only as `GPT-` `DRAFT` items; live/local Bank sync refuses silent overwrite.
- Verify: `npm run verify:student`, `npm run test:admin`, `npm run test:demo:public`, `npm run test:demo:uni:browser`, `npm run verify`.

## AI-106 Fail-closed OpenRouter free provider and live quality warning

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Hydrogen, High; commit `3c91894`; `openrouter-free.test.mjs`, `child-environment.test.mjs`, `ai-studio.test.mjs`, `npm run verify`, `npm run verify:student`, `npm run test:admin`, `npm run test:demo:public`, `npm run test:demo:uni`, `npm run test:demo:uni:browser`, and `npm run test:auth` all PASS) · Priority: P1 · Source: owner post-pitch direction A4 of 2026-12-09 ([phase 3](../../plans/261209-1005-post-pitch-improvements/phase-03-openrouter-free-provider.md))
- Done 2026-12-10: added `src/local/admin/openrouter-free.mjs` (dedicated `OPENROUTER_FREE_API_KEY` resolution with strict `isPublic` isolation, `/^0(?:\.0+)?$/` pricing validation across `prompt`/`completion`/`request`/`image`/`web_search`/`internal_reasoning` plus any extra fields, cached `fetchFreeModels` failing closed to `'openrouter/free'`, atomic `0600` `createFreeUsageLedger` with synchronous `reserve()` and persistent `circuitTripped` on `cost > 0`, and `askOpenRouterFree` with single `404`/`429`/`503` fallback and `error.retry = false`); registered `openrouter-free` (`costTier: 'free'`) in `src/local/admin/ai-agents.mjs` with pre-CLI `allowedCostTiers` filtering in `agentCatalog` and `runAgentTask`; enforced `effectiveTiers` across all 6 `ai-studio.mjs` paths (`catalog`, `defaults`, `cleanSettings`, `callAgent`, `figureAgent`, `runReview`, plus `rateBatch` & `writeTurn`), added `disableJev`, per-user free active-turn lock, compact writer prompt (>=55% smaller), `maxRounds = 2`, `OTHER_SECTION` rerun skip, `generatedViaFreeApi: true` batch flag, and `openRouterFreeStatus`; wired `openRouterFree` + `liveAdmin` free studio in `admin-routes.mjs` and `uni-demo.mjs`, plus `studio-free-api-warning` in `AiStudio.tsx` and `admin.ts`.
- Problem: AI Studio relies on local CLI subscriptions (`claude`, `codex`, `agy`) and paid Jev on `OPENROUTER_API_KEY`; there is no zero-cost OpenRouter `:free` provider or strict guard blocking CLI/paid-API escalation on live web or for `SUB_ADMIN`.
- Scope: dedicated `OPENROUTER_FREE_API_KEY` client (`openrouter/free` auto-router + live `$0`-verified model catalog across all pricing fields), fail-closed `allowedCostTiers: ['free']` enforcement across every `ai-studio.mjs` path, synchronous daily/per-user quota + persisted cost circuit breaker, and a persistent live Free-API quality warning contract. Zero paid API calls.
- Acceptance: `SUB_ADMIN` and public live-web studios can never spawn CLIs or call paid Jev; non-zero pricing models fail closed; quota/circuit-breaker unit and integration tests pass using fake `fetch`.
- Verify: `node --test tests/ai/openrouter-free.test.mjs tests/ai/child-environment.test.mjs`, `npm run test:admin`, `npm run verify`.

## AUTH-101 Multi-account OWNER and SUB_ADMIN RBAC, TOTP 2FA and audit trail

- Status: DONE 2026-12-10 (Antigravity / Gemini 4 Hydrogen, High; commit `98e9ef1`; `admin-accounts.test.mjs`, `admin-totp.test.mjs`, `child-environment.test.mjs`, `npm run test:admin`, `npm run test:demo:public`, `npm run test:demo:uni`, `npm run test:demo:uni:browser`, `npm run test:auth`, `npm run verify:student`, and `npm run verify` all PASS) · Priority: P1 · Source: owner post-pitch direction A2–A3 and Q1/Q3 of 2026-12-09 ([phase 2](../../plans/261209-1005-post-pitch-improvements/phase-02-subadmin-auth-and-roster.md))
- Done 2026-12-10: added `src/local/admin/secret-env.mjs`, `admin-accounts.mjs`, `admin-totp.mjs`, and `admin-audit.mjs`; hardened `admin-auth.mjs` (canonical usernames, dummy-hash timing balance, bounded per-IP/per-user lockouts, 5-session cap, 2h live idle timeout, TOTP 2FA + single-use recovery codes, session listing/revocation) and `admin-routes.mjs` (fail-closed `OWNER` vs `SUB_ADMIN` RBAC, `/api/admin/live/*` cookie & role isolation, live-evaluated sub-admin permissions, redacted Bank projections, own-only AI Studio chats, strict security headers across `/local/admin/*` and `/student/?page=admin`); wired `DEMO_LIVE_ADMIN_ENABLED` and `/var/lib/tsa/` paths in `uni-demo.mjs` and `start-uni-demo.mjs`; built `AccountsPanel.tsx` and updated `AdminScreen.tsx` (`ROLE_FORBIDDEN` inline errors, dynamic `Sign out · <username>`, role badge, 2FA QR setup, session revocation, audit view). Zero contract or DB migration changes.
- Problem: admin authentication supports only a single `AdminBao` password using a git-committed default hash, has no contributor role or per-sub-admin permissions, lacks live-session revocation and audit logging, and applies a global lockout key across all accounts.
- Scope: file-backed `0600` scrypt account roster (`.local/admin-accounts.json` / `/var/lib/tsa/admin-accounts.json`), fail-closed `OWNER` vs `SUB_ADMIN` RBAC across `/local/admin/*` and `/api/admin/live/*`, `AdminBao`-controlled per-account permission toggles, optional RFC 6238 TOTP 2FA, bounded per-IP/per-user lockouts, append-only audit log, and centralized secret scrubbing (`src/local/admin/secret-env.mjs`). Zero contract or DB migration changes.
- Acceptance: writable live admin refuses default password; `SUB_ADMIN` receives `403 ROLE_FORBIDDEN` on publish/withhold/move/live-apply/accounts and respects `AdminBao`'s permission flags; TOTP 2FA and active-session revocation work; `npm run test:admin` and `npm run verify` pass.
- Verify: `node --test tests/ai/admin-accounts.test.mjs tests/ai/admin-totp.test.mjs tests/ai/child-environment.test.mjs`, `npm run test:admin`, `npm run test:demo:public`, `npm run verify:student`, `npm run verify`.

- Follow-up on 2026-12-12: fixed a CI cleanup race by using the in-memory account store for session tests. The separate disk roster test still covers permissions and reload. The focused test file passed 20 consecutive runs.

## OPS-105 Pitch pack, rehearsals and the Wednesday check

- Status: DONE 2026-12-10 (reconciled onto `main` from `docs/pitch-pack-261208` `02dc557` with owner approval; PR `#26` and issues `#7`, `#8`, `#9` closed; `npm run verify` PASS) · Priority: P1 · Source: owner request of 2026-12-07 · GitHub issue 7
- Done 2026-12-10: preserved `docs/guides/LECTURER_PITCH_RUN_OF_SHOW.md`, `plans/reports/pitch-evidence-261208-1340.md`, and the `README.md` link on `main`, closed PR `#26` and pitch issues `#7`, `#8`, `#9`, and closed out phase 6 after the 2026-12-09 lecturer pitch.
- Problem: the pitch is on Wednesday 2026-12-09 in the morning; there is no run of show, no page of measured numbers
  and no fallback when the live site or the network fails.
- Scope: [phase 6](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-06-pitch-pack-rehearsal-and-close.md): `docs/guides/LECTURER_PITCH_RUN_OF_SHOW.md`, an
  evidence page in `plans/reports/`, a recording kept outside the repository, two timed rehearsals, the check on
  Wednesday at 07:30, the records after the pitch. No question text, gold label or host detail in the repository.
- Acceptance: every number on the evidence page names the command it came from; the statements about affiliation,
  scores and AI-estimated levels are present; the owner finishes the second rehearsal in 10 minutes or less.
- Verify: `npm run verify`.

## OPS-107 Live visual progress board via GitHub Actions and Pages

- Status: DONE 2026-12-09 (Antigravity; commits `eb46800`, `af54286`, `62be998` on branch `feat/progress-board`; `npm run test:progress-board`, `npm run progress:build`, headless Chromium screenshot checks at 1400x760 and 1280x720, and `npm run verify` PASS) · Priority: P2 · Source: owner request of 2026-12-09
- Done 2026-12-09: added `tools/progress-board/` (`board.config.json`, `lib.mjs`, `build.mjs`, `template.html`, `README.md`), `tests/quality/progress-board.test.mjs`, `progress:build` / `test:progress-board` npm scripts (wired into `verify`), gitignore entries for `_site/` and `tools/progress-board/index.html`, and `.github/workflows/progress-board.yml` + `progress-board-trigger.yml` to rebuild and publish a single-file Vietnamese progress dashboard from `docs/tasks/TASK_BACKLOG.md` and GitHub Issues/PRs. Follow-up (`62be998`): redesigned `template.html` into a viewport-locked (`100dvh`) single-screen cockpit with responsive SVG scaling, compact horizontal packing per area, arched multi-column dependency edges, hover tooltips with in-place DOM highlighting, and a right-hand quick-overview inspector; pruned redundant transitive edges in `board.config.json`. Follow-up 2 (2026-12-09): added automatic `plans/` multi-phase & checklist parsing (`parsePlans`), a dedicated `Kế hoạch & PR` view (`#plans`) with phase inspector, live Todo checklist, Open/Merged PR panels, and 3-way card<->phase<->PR cross-links; refactored `tests/quality/progress-board.test.mjs` to frozen fixtures; registered the post-pitch plan cards (`AUTH-101`, `AI-106`, `WEB-110`, `WEB-111`, `OPS-108`, `CONTENT-105`); triggered `.github/workflows/progress-board.yml` on `plans/**`; and documented `tools/progress-board/index.html` across `AGENTS.md`, `CLAUDE.md`, `README.md`, `AGENT_ONBOARDING.md`, `CODEBASE_MAP.md`, `HANDOFF_TEMPLATE.md`, and `PROJECT_STATE.md` so every AI agent discovers and rebuilds it.
- Problem: project progress lived across Markdown backlogs, GitHub Issues, and open PRs with no visual dependency map or live GitHub Pages summary.
- Scope: `tools/progress-board/`, `.github/workflows/progress-board*.yml`, `tests/quality/progress-board.test.mjs`, `package.json`, `.gitignore`. No change to app runtime, contracts, migrations, or retained Bank.
- Acceptance: `npm run progress:build` renders a valid self-contained HTML dashboard with SVG dependency graph, action panels, timeline, and detail pane; `npm run verify` passes.
- Verify: `npm run test:progress-board`, `npm run progress:build`, `npm run verify`.

## WEB-109 Distinct plum/amethyst palette for Science card and admin indicators

- Status: DONE 2026-12-09 (Antigravity, Gemini 4 Hydrogen; commit `e5df1d2`; `npm run verify:student`, `npm run verify`,
  `npm run test:student-web:browser`, and `npm run test:demo:uni:browser` all PASS) · Priority: P3 · Source: owner
  screenshot feedback on 2026-12-08 (chose Plum/Amethyst)
- Done 2026-12-09: updated `.magic-card--science` in `apps/candidate-web/src/index.css` from teal (`#1E6B73` / `#E2F0F1`)
  to Plum/Amethyst (`#6B3A6E` ink, `#522A55` strong hover, `#F1E8F2` wash, matching grid/glow/foil tokens), updated
  `SECTION_CHIP`, `SECTION_ACCENT`, and exported `SECTION_DOT` in `apps/candidate-web/src/admin/SectionChip.tsx` (removing
  the duplicate `SECTION_DOT` map from `AdminScreen.tsx`), and added a unit regression test in
  `apps/candidate-web/test/admin-helpers.test.mjs`.
- Problem: Science (`#1E6B73` on `#E2F0F1`) sat too close in hue and wash lightness to Reading (`#2F6B4F` on `#E6F0EB`),
  making adjacent home and practice cards look overly similar.
- Scope: `apps/candidate-web` Science card tokens, admin section helpers, and unit tests. No contract, migration, route,
  or Bank change.
- Acceptance: Science uses Plum/Amethyst across student cards and admin chips/accents/dots, stays clearly distinct from
  Reading, and passes student unit + browser suites.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:student-web:browser`, `npm run test:demo:uni:browser`.

## WEB-108 Viewport-locked admin workbench and UI cleanup

- Status: DONE 2026-12-08 (Antigravity, Gemini 4 Hydrogen; commits `4d74560` and `89e4920`; `npm run verify:student`,
  `npm run verify`, `npm run test:admin`, `npm run test:demo:uni`, `npm run test:demo:public`,
  `npm run test:demo:uni:browser`, `npm run test:student-web:browser` and `npm run test:student-web:public` all PASS) ·
  Priority: P2 · Source: owner feedback with screenshots on 2026-12-08
- Done 2026-12-08: converted `AdminScreen.tsx` and `App.tsx` (`?page=admin`) into a viewport-locked (`lg:h-dvh`)
  split-pane workbench where the question list, pinned filters, pinned pagination, and question detail pane scroll
  independently without outer-page grind scrolling; added `Prev`/`Next` detail navigation, `ArrowUp`/`ArrowDown` list
  stepping, clickable single-row section stock strip, human-readable interaction labels and structured typed/matching
  answer rendering (`src/admin/question-labels.ts`), softer dot state badges (`StateBadge.tsx`), and compact two-row
  pagination (`Pagination.tsx`). Reworked `AiStudio.tsx` into a 3-column desktop layout from `xl:` (`1280px`) with
  independently scrolling chat list, conversation thread + pinned composer, and compact settings rail without nested
  fieldsets, multi-line prose bloat, or `window.confirm` dialogs; tightened `CoveragePanel.tsx` and `PublishLivePanel.tsx`.
- Superseded 2026-12-11: the owner asked for a scrolling page about three screens tall; `WEB-112` replaces the "no outer-page scroll" acceptance below.
- Problem: admin question browsing rendered 50+ items in full page flow with pagination buried at the bottom and left
  empty space beside the detail pane; at `1280px` AI studio stacked Chat settings underneath Chats inside a tall left
  column; both screens had nested boxes, pill clutter, and verbose helper copy.
- Scope: `apps/candidate-web` admin screens/helpers and `scripts/verify-uni-demo-browser.mjs`. No contract, migration,
  route, student exam flow, or Bank change.
- Acceptance: no outer-page vertical grind scroll at `1280px` and `1920px` on `All questions` or `AI studio`; all
  existing admin and public view-only browser checks pass.
- Verify: `npm run verify:student`, `npm run verify`, `npm run test:admin`, `npm run test:demo:uni:browser`,
  `npm run test:student-web:public`, `npm run test:student-web:browser`, `npm run test:demo:uni`, `npm run test:demo:public`.

## WEB-106 Student home cards, exam focus and a clearer admin page

- Status: DONE 2026-12-08 (Claude Code, Opus 5.5; branch `feat/ui-upgrade-261208` from `767ef4c`, merged by pull
  request 27 as `b8ebad4` after both CI jobs passed; local gates in [project state](../agents/PROJECT_STATE.md#verified-baseline), all PASS) ·
  Priority: P1 · Source: owner request of 2026-12-08 ([decision](../decisions/OPEN_DECISIONS.md#owner-decisions-student-and-admin-ui-upgrade-and-jev-in-the-ai-studio--2026-12-08),
  [plan](../../plans/261208-1632-ui-upgrade/plan.md))
- Problem: the site header stays on screen during a test, the full test sits above the section tests on "Thi từng
  phần", the question board cannot be hidden, the admin entrance is hard to find, the admin page has no difficulty
  colours, numbered pages or usable AI studio layout, and still shows the retired Import & publish tab.
- Scope: `apps/candidate-web` (student and admin screens) and the browser suites. No change to contracts, migrations or
  student routes; the admin routes stay; admin payloads gain additive fields only.
- Acceptance: the plan's acceptance criteria for the student app and the admin page.
- Verify: `npm run verify`, `verify:student`, `test:admin`, `test:demo:uni`, `test:demo:public`,
  `test:demo:uni:browser`, `test:student-web:browser`, `test:student-web:public`, `verify:db`.

## AI-105 Jev rates new studio questions; the studio corrects a wrong section

- Status: DONE 2026-12-08 (with WEB-106, same branch and pull request 27; `node --test` of the three files in Verify
  PASS, `npm run test:admin` PASS with 40 tests; a real Jev request was verified on 2026-12-18, see `AI-108`) · Priority: P1 · Source:
  owner request and answer of 2026-12-08 ([decision](../decisions/OPEN_DECISIONS.md#owner-decisions-student-and-admin-ui-upgrade-and-jev-in-the-ai-studio--2026-12-08))
- Problem: new studio questions are rated only by the two AI raters, and a Math request in a Reading chat is written
  and saved as Reading.
- Scope: `src/local/admin` (`ai-studio.mjs`, new `jev-rater.mjs`), the child-process environments; Jev only through
  `OPENROUTER_API_KEY` from the owner's shell, capped by its ledger; tests use a fake `fetch`.
- Acceptance: Jev rates every new studio question, breaks one-level splits and decides alone when the raters cannot
  run; EASY against HARD stays with the owner; a framed request for another section switches the chat before writing,
  and a batch from another section switches it once.
- Verify: `node --test tests/ai/jev-rater.test.mjs tests/ai/studio-section.test.mjs tests/integration/local/ai-studio.test.mjs`
  (in `verify` and `test:admin`), then `npm run test:admin`.

## OPS-102 Put the re-filed Bank on the live site

- Status: DONE 2026-12-08 (owner published `demo-261208-rc1`, commit `d67b63d`, at 12:54 with Math 570, Reading 240, Science 245; at 13:16 `/healthz` 200, `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` all 17 checks passed, live credit line Vietnamese; the owner's phone and laptop check passed; slow start and cramped layout noted; display fix released as `demo-261208-rc2` at 14:29, live checks passed) · Priority: P1 · GitHub issue 7
- Context: the 2026-11-29 re-filing of 20 Reading questions and the 51 withheld copies are only in the local Bank; the
  server's `DEMO_UNI_SOURCE_CREDIT` should change to the Vietnamese line at the same time. Upload steps are in the
  [runbook](../guides/PUBLIC_DEMO_RUNBOOK.md).
- Acceptance: the live Reading test can include the re-filed questions; `scripts/verify-public-live.mjs --skip-load` passes.

## OPS-101 Push the repaired branch and confirm GitHub CI

- Status: DONE 2026-11-29 · Pushed at the owner's request. The first run exposed PostgreSQL-dependent tests in the
  offline set (runner has 18.7); they moved to `test:corpus:import`. Run 46245771563 on `6a81091` passed both jobs.

## CONTENT-101 Second copies in batch MATH-S261122A

- Status: DONE 2026-11-29 · All 51 copies withheld on the retained Bank after a rehearsal on a copy
  ([decision](../decisions/OPEN_DECISIONS.md#owner-decisions-after-the-engineering-rebaseline--2026-11-29)).
  Question `MATH-S261124A-000014` has an ambiguous figure name (tetrahedron or square pyramid); the owner may reword it.

## WEB-103 Vietnamese source-credit line for students

- Status: DONE 2026-11-29 · Default credit is Vietnamese; the live server changes with OPS-102.

## EXAM-101 Typed and drag-and-drop answers in the tests

- Status: DONE 2026-11-29 · Commits `d1adfa6`, `058d914`, `2f7e56c` · [ADR-009](../decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-approved-2026-11-29)
- Section tests (`/api/v4`) and the full test (`/api/v5`) deliver all six types; the demo offers only these. Verified by
  integration tests, both browser checks (typed and dragged answers) and a copy rehearsal of the retained Bank.
  Follow-up: CONTENT-102.

## Retired task IDs

Cards retired with the 2026-11-08 archive. Their records are at
[the last commit that held them](https://github.com/GamBug/TSA-Platform/blob/a85ab42437a51b5e2d70e3076f09fe162bf30ddb/docs/archive/2026-11-08/TASK_BACKLOG.md).
These IDs are never reused.

RECOVERY-029, RECOVERY-028, RECOVERY-027, RECOVERY-026, RECOVERY-025, RECOVERY-024, RECOVERY-023, RECOVERY-022,
RECOVERY-021, RECOVERY-020, RECOVERY-019, RECOVERY-018, RECOVERY-017, RECOVERY-016, RECOVERY-015, RECOVERY-014,
RECOVERY-013, RECOVERY-012, RECOVERY-011, RECOVERY-010, RECOVERY-009, RECOVERY-008, RECOVERY-007, RECOVERY-006,
RECOVERY-005, RECOVERY-004, RECOVERY-003, RECOVERY-001, RECOVERY-002, AUDIT-001, INT-003, FOUND-006,
FOUND-005, FOUND-001, FOUND-004, FOUND-003, FOUND-002, DATA-001, AUTH-001, DATA-002,
BANK-001, ASSEMBLY-001, EXAM-001, EXAM-002, SCORE-001, WEB-001, WEB-002, TEST-001,
OPS-001, CONTENT-001, AI-001, AI-002, RESEARCH-001, RESEARCH-002, FACTORY-001, INT-001,
FOUND-007, DATA-003, AI-003, FACTORY-002, FACTORY-003, BANK-002, ASSEMBLY-002, WEB-003,
WEB-004, TEST-002, INT-002, SEC-001
