# Architectural decisions and open questions

## Owner decisions: paid paw, guest limit and hand-picked full tests — 2026-12-22

Approval identity: the human project owner, in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-22 16:22–16:24. Evidence: the
owner's numbered answers to the questions of the [Mèo Mướp plan](../../plans/261222-1506-meomuop-launch/plan.md) and two answers to
approval questions ("Duyệt! nhưng mà riêng phần nạp 1000đ có thể đưa lên live url, ghi là test của admin, người dùng vui lòng bỏ
qua." and "Danh sách để chọn (đề xuất)"). This approves the design and local work; each release and server step is still approved separately.

1. **Real money buys paw.** Tests stay free for a student who collects paw. The condition "non-profit, no paid tier" of 2026-11-07 and
   2026-11-11 is dropped, and the site no longer says it.
2. **Content rights.** The owner states full control of the tests and takes the legal responsibility: "giờ đề thuộc toàn quyền kiểm soát
   của tôi, quyền pháp lý do tôi chịu". New rights records in the Bank cite this statement; earlier records stay as written.
3. **QR test.** One order of 1.000 đ only tests the QR scan and the automatic confirmation; it is not a price and gives no paw (owner, 17:10:
   "1000 chỉ để thử hệ thống quét qr thôi."). It may appear on the live site, labelled "Test của admin, người dùng vui lòng bỏ qua". The
   paw packages and their prices are not decided; the owner sets them before sales open.
4. **Paw stays off for students** until the owner finds the system stable and starts the business.
5. **Guests.** One pre-made test without an account, then an invitation to sign in.
6. **Invites.** As proposed: +50 for the inviter when the friend hands in a first test, at most five friends a month.
7. **Learning corner.** The live site says "Sắp có"; it is built and tested locally first.
8. **Pre-made full tests are put together by hand** by the owner and no longer combined at random; students choose from a list.

## ADR-019 — Hand-picked full tests (approved 2026-12-22)

Approval: item 8 above. Status: APPROVED. Amends the combined full test of
[ADR-017](#adr-017--original-papers-as-pre-made-tests-approved-2026-12-18).

- **Migration `041_hand_picked_full_tests.sql` (additive, append-only).** `tsa.original_paper_full_tests` holds a name and one Math, one
  Reading and one Science paper; `tsa.original_paper_full_test_withdrawals` closes one. A change withdraws a full test and adds another. A
  full test follows its papers' current publications, so a corrected section reaches it by itself, and it is hidden while one of its
  sections is not published.
- **Refused when adding:** a section that is not published, papers on different topic lists, a name already open (upper and lower case
  count as the same) and the same three papers twice.
- **Contract.** `GET /api/v6/papers?scope=FULL` gains `full.tests` (id, name, the three paper names, substitutes, attempts), and
  `POST /api/v6/papers/{id}/attempts` with scope `FULL` takes a full test's id. The old path segment `full` answers 410 `FORM_UNAVAILABLE`.
- **Owner side.** `npm run bank:papers -- full-add|full-remove` and a panel on the admin tab **Đề gốc**: dry run, confirmation, backup, audit.
- **Rollback.** The previous release still runs on the new schema: the database keeps its random combination for a request that names no
  full test.
- **Before the release** the owner puts the full tests together; until then students find an empty list and the random full test.

## Owner request: meomuop.me, accounts, paw points and paid packages — 2026-12-22

Request identity: the human project owner, in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-22 15:06. The owner asked for
a plan first and for the progress page to follow it, due by the end of 2026-12-25. Plan: [Mèo Mướp launch](../../plans/261222-1506-meomuop-launch/plan.md).
This records a request, not an approval to implement, deploy or charge money.

1. **Domain.** Move TSA Practice to `meomuop.me`.
2. **Accounts.** A sign-in mechanism, with Google.
3. **Paw points.** +30 on sign-up, +5 each day, +50 for inviting a friend. A random section test costs 5, a pre-made section
   test 10, a random full test 10 and a pre-made full test 20.
4. **Packages.** Upgrades paid by QR and applied automatically.
5. **Mascot.** Codex draws a new pixel tabby ("mèo mướp") from the owner's reference photo.
6. **Learning.** A learning area; its scope is open.

The questions of this request were answered the same day ([decisions](#owner-decisions-paid-paw-guest-limit-and-hand-picked-full-tests--2026-12-22)).

## ADR-018 — Google accounts, paw ledger and QR orders (approved 2026-12-22)

Status: APPROVED by the owner on 2026-12-22 ([decisions](#owner-decisions-paid-paw-guest-limit-and-hand-picked-full-tests--2026-12-22)). Not implemented yet.

- **Accounts.** Additive migration `042`: `tsa_private.accounts` maps a Google subject to an existing-style minted guest candidate.
  `tsa.users`, the strict synthetic-identity checks and the append-only attempt history do not change. Deleting an account removes
  its personal data and leaves pseudonymous attempts.
- **Sign-in.** Google OpenID Connect directly: authorization code with PKCE, scopes `openid email profile`, the current session
  cookies. Rejected: Clerk (free Pro only while the owner is a student; identities held outside) and Appwrite (a second backend).
- **Paw ledger.** Also in `042`: an append-only ledger with unique idempotency keys and a locked, never-negative balance. The price is
  charged in the transaction that creates the attempt and refunded if the attempt expires before it starts.
- **Orders.** Additive migration `043`: payment orders that buy paw, and unique SePay events; HMAC-SHA256 webhook, granted exactly once.
- **Guest limit.** With accounts on, a guest may start one pre-made test; the next one asks for a sign-in.
- **Contracts.** New `account-v1` and `/api/v7` routes, `/auth/google/*`, `/auth/logout` and `/webhooks/sepay`. Test creation on the
  existing v4, v5 and v6 routes gains one error, 402 `INSUFFICIENT_PAW`; their success bodies do not change.
- **Storage.** Accounts, ledger and orders live in the persistent serving database so a charge and its attempt commit together. Serving
  epoch rotation must carry these tables over, and the server refuses to start with accounts on and persistence off. Rejected: a
  separate file database, which cannot commit together with the attempt.
- **Amends.** ADR-015 (rotation carries account data) and the "guests only" public mode of 2026-11-18.
- **Rollback.** Four switches, all off by default; the migrations only add tables, so the previous release still runs.

## Owner decisions: SHIBA 01–03 and ILP Toán 01 go live — 2026-12-21

Approval identity: the human project owner, in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-21. Evidence:
- At 21:28 the owner chose "Subagent tự giải" for the four answer-key-free sources.
- At 22:15, after the checkpoint that listed the review page, the six keys to check and the server steps, the owner replied "duyệt"
  ([rollout report](../../plans/reports/live-rollout-261221-2215-shiba-ilp-papers.md)).

1. **Keys.** One subagent solved every question and a second subagent re-solved it blind. The approved keys:
   - SHIBA 01 Toán câu 28 is 18.54 (the 22,08 left in the PDF comes from an algebra slip).
   - SHIBA 02 Toán câu 2 ý a is Sai, and SHIBA 02 Đọc hiểu câu 14 is C (the solvers disagreed; both are tagged `key-uncertain`).
   - SHIBA 01 Khoa học câu 35 asks for the pressure inside the cup, key C.
   - SHIBA 03 Toán câu 40 has option A changed to 198/900, key A.
   - ILP Toán câu 32 reads "tại mọi điểm x ∈ ℝ", key A.
   - The other `key-uncertain` keys stay as shown on the review page.
2. **Publish questions.** The 340 questions of `AECK-SHIBA-2027-01/02/03` (`*-S261221B/C/D-`) and `ILP-TSA-TOAN-01`
   (`MATH-S261221E-`) on the server Bank.
3. **Register and publish.** The four papers are registered in a drained window, using a definitions file that holds only these
   papers. Their ten sections are then published, followed by a drained restart.

## Owner decisions: practice paper PTK-40DE-TSA-05 goes live — 2026-12-21

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-21 15:40. Evidence:
after the checkpoint that listed the keys to review with a recommendation for each and the server steps, "theo đề xuất.
cho lên vps đi" ([rollout report](../../plans/reports/live-rollout-261221-1540-ptk-paper-05.md)).

1. **Keys.** Câu 2 key B (the source's answer line says C, its own solution gives B); câu 6 key 16 (the question asks
   for the diameter, the source computed the radius); câu 8 says "không làm tròn" and keeps the source key 2.55; câu 34
   reads "$f(2x)=f(x)$ và $f(3x)=\frac{3}{2}f(x)$" instead of the self-contradictory "$f(kx)=\frac{k}{2}f(x)$ với mọi $k$",
   key B unchanged.
2. **Publish questions.** The 40 questions of `PTK-40DE-TSA-05` (`MATH-S261221A-`) on the server Bank.
3. **Register and publish.** The paper in a drained window with a definitions file holding only this paper, its Math
   section, then a drained restart.

## Owner decisions: five new practice papers go live — 2026-12-21

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-21 09:28. Evidence:
after the checkpoint that listed the keys to review and the four server steps, "Duyệt và deploy 5 đề đi"
([rollout report](../../plans/reports/live-rollout-261221-0928-five-new-papers.md)).

1. **Keys.** LAB Toán câu 9 ý a reads "Với mọi n ≥ 2" with key Đúng (the source says Sai); LAB Khoa học câu 96 keeps the
   source key, tagged `key-uncertain`; Đề 3 câu 11 ý b adds "(kể cả thời điểm t = 0)" as in the source's solution.
2. **Publish questions.** The 320 questions of `DGTD-2K9-TOAN-02/03/04`, `LAB-TSA2027-DOT03` and `VTCG-TSA2027-L3` on
   the server Bank.
3. **Register and publish.** The five papers in a drained window, their nine sections, then a drained restart.

## Owner decisions: student web redesign and its live release — 2026-12-20

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-20. Evidence: the
session goal ("Ra lệnh cho codex GPT6.3 Astra low làm lại UI/UX nhé (không đăng lên vps ngay mà phải để anh kiểm tra), vẫn
giữ yếu tố magic card, màu chủ đạo đỏ, gif mèo pixel…"), the round-2 feedback on the first preview, and "Ok duyệt, đưa lên
live đi" (19:52) after the local previews ([rollout report](../../plans/reports/live-rollout-261220-1952-student-web-redesign.md)).

1. **Implementer.** Codex CLI, `gpt-6.3-astra`, effort `low`, reviewed by Claude Code. Codex ran out of credits during
   round 2, so the reviewer ran the checks.
2. **Identity.** Keep the Magic Cards, red as the main colour and the pixel cat. Take references from large education
   sites, with the TSA exam screen as the main one.
3. **No side-stripe accents.** A card or notice must not carry a thick coloured border on one side. The red bar beside
   "TSA Practice" stays as the brand mark. The signed-in full-test page shows the full-test card.
4. **Approved as previewed** (with the copper Science card) and released as `demo-261220-rc1`.

## Owner decisions: mock-paper questions and original-paper gaps — 2026-12-19/20

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`). Evidence: "Duyệt cả bốn, câu bù
viết mới bằng xưởng AI" (2026-12-19 09:53) and, after reviewing the nine studio questions, "Duyệt luôn đi" (2026-12-20
12:04) ([rollout report](../../plans/reports/live-rollout-261220-1225-original-paper-gaps.md)).

1. **Publish questions.** The about 200 questions of `THITHU-2027-WEB` and `AECK-2026-L2-02A` on the server Bank, with
   AECK Science câu 84 transcribed from the PDF (key O₂); then `bank:papers apply` appends their slots.
2. **Correct five questions** with new versions: Kíp 1 câu 15, Kíp 2 câu 13, Kíp 3 câu 8, 24 and 30.
3. **Nine substitutes** written new in the AI studio for Kíp 1 câu 36–40 and Kíp 3 câu 37–40, reviewed by the owner.
4. **Publish sections.** The three sections of both mock papers and the Math sections of Kíp 1, 2 and 3.

## Owner decisions: pre-made tests go live with paper DE22 — 2026-12-19

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-19 at about 00:16–00:24.
Evidence: the owner ran `npm run publish:live` (release `demo-261218-rc3`, commit `f47a0e0`), then answered "Duyệt, làm
ngay" (the agent runs the server steps through the owner's loaded SSH key) and, after the server Bank turned out to lack
two papers, "Duyệt, bật ngay với đề DE22" ([rollout report](../../plans/reports/live-rollout-261219-0023-premade-tests.md)).

1. **Register.** The six papers of `data/original-papers.json` on the server Bank, with the imported Math batch the kíp
   papers need copied to the server for the run and removed afterwards.
2. **Publish.** Only the three sections of `DE22-DGTD-2024`; the other papers stay registered and unpublished.
3. **Turn on.** `DEMO_PAPERS_ENABLED=true` in `/etc/tsa/demo.env` and a restart in a drained maintenance window.
4. **Not approved here.** Moving the questions of `THITHU-2027-WEB` and `AECK-2026-L2-02A` to the server Bank (a
   publication of questions) and filling the gaps of the other sections.

## Owner decisions: pre-made tests from original papers and random tests — 2026-12-18

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-18 between 15:36 and 15:46.
Evidence: request "Anh muốn cải thiện lại cơ chế vào làm đề: làm đề soạn sẵn và đề do AI tạo -> như vậy sẽ có 1 đợt lọc lại
đó.", then answers to two rounds of questions in the session. Plan:
[pre-made and random tests](../../plans/261218-1536-premade-and-random-tests/plan.md) (pending ADR-017).

1. **Pre-made test ("Đề soạn sẵn").** The questions that originally belonged to one paper in the owner's example sources
   (`TSA_Example_Questions`), kept together as that paper.
2. **Random test.** Today's random assembly, labelled **"Đề ngẫu nhiên"** for students.
3. **Re-filter.** Bank questions that came from an original paper are regrouped into it; they stay in the random pool too.
4. **Missing questions.** A paper with gaps is marked; a later mechanism fills a gap with a question written by a person or
   by AI.
5. **Entry.** Each student card offers both buttons. A pre-made paper can be taken again.

## ADR-017 — Original papers as pre-made tests (approved 2026-12-18)

Approval: human project owner in a Claude Code session, 2026-12-18 about 16:39 (`+07:00`), answer "Duyệt" to "Anh có duyệt
ADR-017 không: thêm migration 040 (bảng đề gốc), route /api/v6/papers và trang quản lý đề để làm "Đề soạn sẵn"?". Status: APPROVED
with the owner's changes below, which replace the draft's `FULL` scope and its first assumption.

- **Section papers, combined full test (owner).** "Tính là đề của từng section Math, Reading, Science, đề tổng hợp đơn giản là
  ghép 3 phần với nhau. Đề từng phần sẽ được chọn còn đề đầy đủ chỉ chọn 1 trong 2: đề ghép từ đề soạn sẵn, đề từ đề ngẫu
  nhiên." A paper offering is one section of an original paper. On the Toán học, Đọc hiểu and Khoa học cards the student picks
  a section paper from the list. The full-test card offers only two buttons: a pre-made full test that the server combines
  from one published Math, one Reading and one Science section paper, or the random full test. ASSUMPTION until the owner says
  otherwise: the server picks each section paper at random among the published ones, preferring those the student has taken
  least.
- **Times (owner).** "60/30/60 phút": Math 60, Reading 30, Science 60 minutes, as for random tests.

Draft status was PROPOSED. Owner decisions: [pre-made and random tests](#owner-decisions-pre-made-tests-from-original-papers-and-random-tests--2026-12-18).
Inventory: [original papers](../../plans/reports/inventory-261218-1536-original-papers.md) (two complete papers, one paper
with one gap, three Math-only shift papers with 1–7 gaps).

- **Migration `040_original_papers.sql` (additive, append-only).** `tsa.original_papers` (id, Vietnamese display name,
  owner-entered source label, sections covered, creator, time). `tsa.original_paper_slots` (paper, section, exam number,
  question version or null, the version's content hash, gap reason `MISSING`/`QUARANTINED`/`WITHHELD`, author, time; a fill
  appends a row, the latest row per slot wins). `tsa.original_paper_offerings` (paper, scope `FULL`/`MATH`/`READING`/`SCIENCE`,
  sealed form, published/withdrawn events; scope is one section, the combined full test is sealed per combination of three
  section offerings when first requested). A sealing function writes a `PUBLISHED_FIXED` form through the existing
  `tsa.forms`, `tsa.form_sections` and `tsa.form_slots` in the paper's order; it refuses a scope with any gap, any version
  that is not APPROVED or whose hash changed. Sealing from an explicit list is new: the existing
  `fixed-form-sealing.mjs` assembles from a blueprint and cannot keep an original order.
- **Attempts.** A paper attempt runs on the mixed full-simulation engine (six interaction types, one clock per section at
  the platform's 60/30/60 minutes, free navigation, the exam UI of the student app) bound to the sealed form. Repeats are
  allowed; the attempt is recorded in the question history as usual, so random tests still prefer questions the student
  has not seen. Random tests ("Đề ngẫu nhiên") are unchanged.
- **Contracts (additive).** New `packages/contracts/src/paper-v1.ts` and `routes-v6.ts`: `GET /api/v6/papers?scope=…`
  (published offerings: name, scope, sections, question count, time) and `POST /api/v6/papers/{offeringId}/attempts`; v6 views
  of the attempt and its result that accept `formMode: PUBLISHED_FIXED` and `reuseMode: FIXED_AS_PUBLISHED`. Saving answers,
  switching sections and submitting keep the v5 commands. The frozen v3/v5 schemas, which fix `PERSONALIZED_PRACTICE` and
  `NEW_ONLY`, do not change. Alternative rejected: the older v4 fixed practice needs no contract change but excludes the
  short and reading-experiment types and the section clocks, and is turned off while the full simulation is on.
- **Admin (local routes, owner only).** Paper list with complete and missing slots; filling a gap with an approved version
  (written by hand or through the AI studio, rated and approved as today); sealing, publishing and withdrawing an offering.
  `npm run bank:papers -- plan|apply` builds papers from the inventory (dry run first, backup, confirmation phrase).
- **Rollback.** `DEMO_PAPERS_ENABLED=false` hides the "Đề soạn sẵn" buttons and the v6 routes; the new tables stay unused;
  past paper attempts stay readable.
- **Settled by the owner.** See the approval block above: section papers, a combined full test, 60/30/60 minutes.
- **Implementation (2026-12-18, branch `feat/original-papers`).** A section paper runs as a `PUBLISHED_FIXED` form on the
  section-test engine (v4 with cloze and matching on: six types and the section clock), so its attempt views need no new
  contract; only the pre-made full test runs on the mixed full-simulation engine and is read through the v6 views.
  `POST /api/v6/papers/{offeringId}/attempts` takes `{scope}` (a section, or `FULL` with the path segment `full`), replays
  by idempotency key and answers 409 with the open attempt's id. A form is sealed in the exam database when first requested
  from the offerings published in the Bank; the serving copy carries papers, offerings and withdrawals. `npm run bank:papers`
  has `apply`, `status`, `fill`, `publish` and `withdraw` (the draft's `plan` is `apply` without `--confirm`); the admin
  page's **Đề gốc** tab runs the same fill, publish and withdraw through the owner jobs, in shared-Bank mode on the server
  Bank, and is absent on the view-only site. `DEMO_PAPERS_ENABLED` (default `false`) gates the student side. Nothing is
  registered or published on the live Bank yet; each of those steps and the switch-on is the owner's.

## Owner decisions: push, UI acceptance and the live rollout of the handbook topics and exam UI work — 2026-12-18

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-18 at about 15:20.
Evidence: answers to three questions asked in the session after the [review and owner gates](../../plans/reports/review-261218-1346-adr015-and-owner-gates.md):
"Push ngay" (push the local `main` to `origin`), "Duyệt hết" (the before/after gallery `tmp/ui-acceptance-2026-12-18/index.html`,
16 pairs and the waiting room) and "Em làm" (the agent runs the live steps after the owner loads the VPS key into the SSH agent).

1. **Push.** Push `main` to `origin` and watch the `verify` and `verify-db` jobs.
2. **UI acceptance.** The identity refinement plan's criterion 8 is accepted for every phase.
3. **Live rollout.** The agent runs, in order and checking each step before the next: the read-only VPS baseline, the
   withhold of the 21 Science versions without a passage, `npm run publish:live` (migration `039`), the topic labels on the
   live Bank, one real Jev 1.16 batch within the $1 cap, and `DEMO_TRAFFIC_EXCLUDE_SECRET` on the VPS. It stops and reports
   on any failed check; a rollback follows the runbook.
4. **Outage repair** (the release `demo-261218-rc1` did not start; [rollout report](../../plans/reports/live-rollout-261218-1640-handbook-topics-release.md#3-code-release-outage-and-repair-1737-1813)).
   At about 17:47 the owner answered "Duyệt, làm ngay" to: stop `tsa-demo`, back up the live Bank, apply migration `039` to it
   and start `demo-261218-rc1` again. At about 18:05 the owner answered "Duyệt, làm ngay" to: commit the serving-copy fix
   after `npm run verify`, copy `rc1` to `demo-261218-rc2` on the VPS with only `src/local/serving-bank-sync.mjs` and the
   release commit marker changed, switch `current` to it, start the service and check health, because `publish:live`
   refuses to run while public health fails.

## Owner decisions: handbook knowledge, Science passages, topic spread, reuse window and waiting animation — 2026-12-18

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-18 between 10:52 and 11:11.
Evidence: after a lecturer's feedback the owner asked to plan five changes, reviewed the plan in the session sidebar and answered
its questions: "chỉ dùng làm khung kiến thức, các câu hỏi thì thay đổi chút số liệu", "gộp vào phase 3 ... gom tất cả những việc
tồn đọng vào plan mới này", "Nhờ codex GPT Astra 6.3 ... vẽ cho" (effort low), "về khách thì dựa vào cookie trên trình duyệt",
"N tự tham khảo trên mạng, K cố gắng là 3, ... nếu không thể thì cố gắng trùng lặp tối thiểu", "rút khỏi bank đề", then
"Bắt đầu, làm tới khi done." Plan: [knowledge, topics and exam UI](../../plans/261218-1111-knowledge-topics-and-exam-ui/plan.md).

1. **Handbook.** The HUST TSA handbook (`TSA_Example_Questions/Cam-nang-TSA.pdf`, all rights reserved by its publisher) is
   used only as a knowledge framework: topic and skill names, scope and page references, written in our own words. No book
   text is copied into the repository or the Bank. A question adapted from a book example must change its figures (numbers,
   data, setting) and is labelled as adapted. (SUPPORTED_BY_RESEARCH: no official per-topic quota exists online or in the book.)
2. **Science passages.** Every Science question served to students has a reading passage (stimulus). A served Science
   question with no passage whose original source has no passage is withdrawn from the test pool (withheld, never deleted,
   since questions are immutable). New Science questions without a passage are rejected at AI-studio and import time.
3. **Topics.** Every question carries a topic (chủ đề) and subtopic (dạng bài) label from the handbook map. Labels are
   metadata bound to a question version and its content hash; they never change a published question.
4. **Topic spread (N).** In one section: a topic holds at most 1.5 times its even share (Math 40 questions over 5 topics: at
   most 12), and a subtopic at most 3 units, where a passage and its questions count as one unit. To be re-checked against the
   measured distribution of the 2026 first-round real test once labels exist.
5. **Reuse window (K = 3).** A guest never meets questions from their last 3 attempts; when stock cannot fill a test that way
   the window shrinks (2, 1, 0) and the least recently seen questions are preferred, so repeats are minimal and a test always
   starts. A guest is the same person while the same browser keeps its cookie.
6. **Waiting animation.** An original pixel cat drawn by Codex (`gpt-6.3-astra`, reasoning effort low) for waiting states.
7. **UI plan merged.** The pending [identity refinement plan](../../plans/261216-2152-ui-ux-identity-refinement/plan.md) is
   merged into the new plan. Its Phase 0 questions take the recommended answers: the revert of `e241c13` is intended
   (committed as `f4e5ca2`); student selection uses student-ink blue, never red; the behaviour fixes of `e241c13` (complete
   per-type review, single clock, "Bỏ trống") are reused under the notebook brand; Magic Card foil moves only on hover or
   focus; the full-test card gets a red-pen foil with a gold accent; admin Vietnamese mode is completed.

Scope: local implementation, tests, rehearsals on `cp -a` Bank copies and documentation. The live publish, Bank changes on the
VPS, deployment and pushing remain the owner's actions.

## ADR-016 — Topic labels, topic-spread selection, a three-attempt reuse window and long-lived guest sessions (approved 2026-12-18)

Approval: the owner decisions of 2026-12-18 above ("Bắt đầu, làm tới khi done" on the plan that named this ADR and migration).
Status: APPROVED. Supersedes, for practice tests only, the lifetime NEW_ONLY exclusion of [ADR-007](#adr-007--personalized-allocation-and-question-reuse).

- **Migration `039_topic_labels_and_reuse_window.sql` (additive).** New table `tsa.question_topic_labels` (question version,
  content hash, section, topic code, subtopic code, labeller, time; append-only, latest row wins) and
  `tsa.assembly_topic_labels(uuid[])` for `tsa_exam`, following `tsa.assembly_difficulty_ratings`. New
  `tsa_private.reuse_history(user)`: the user's question history limited to their last `tsa.reuse_window_attempts` attempts
  when that transaction setting is set (0 means none), otherwise the full lifetime history (unchanged default). The stock
  function and both commit functions read history through it, and a first-assignment row is kept when a question is served
  again outside the window (`ON CONFLICT DO NOTHING`). `tsa.assembly_seen_questions()` returns the caller's lifetime history
  with the latest attempt time, used only to prefer unseen questions.
- **Selection.** The difficulty-shaping step (ADR-012) becomes a spread step: it applies the 4:3:3 levels when stock allows and
  the topic caps of decision 4 in every case, preferring questions never seen, then those seen longest ago. When the stock
  cannot fill a section the caps loosen in steps: a subtopic cap of 6, the topic cap alone, the subtopic caps alone (a
  section whose labels cover too few topics), then none. The database accepts the narrowed manifest exactly as for
  difficulty shaping. Unlabelled questions are not capped.
- **Reuse window.** The service sets the window in both the capture and the commit transaction, starts at 3 and on
  `INSUFFICIENT_UNSEEN_INVENTORY` retries with 2, 1 and 0 before failing. `reuse_mode` stays `NEW_ONLY`.
- **Guests.** A guest session lasts 30 days (cookie and database expiry); staff synthetic sessions keep 8 hours. Guests remain
  pseudonymous, candidate-only and never recycled. The migration replaces the 8-hour check on `tsa_private.local_auth_sessions`
  with a 30-day check; the application still issues staff sessions for 8 hours.
- **Labels.** `npm run bank:topics` proposes labels (the writer's valid code, else agy) into a private file and applies them
  to a Bank after a dry run, a confirmation phrase and a backup ([guide](../guides/TOPIC_LABELS.md)). The serving database
  copies the labels with the rest of the Bank.
- **Contracts.** No HTTP route, DTO or `packages/contracts` schema changes. Rollback: set `DEMO_REUSE_WINDOW=lifetime` to
  restore the lifetime rule (unset means the default window of 3); without labels the spread step caps nothing; the
  migration's objects stay unused.

## Owner decision: English no longer mandatory for agent work — 2026-12-18

Approval identity: human project owner in a Claude Code session, Asia/Bangkok (`+07:00`), 2026-12-18.
Evidence: owner instruction "chuyển setting của project không còn bắt buộc dùng tiếng Anh nữa" ("change the project settings so English is no longer mandatory"), to be done immediately.
Scope: `AGENTS.md` hard rule and `docs/agents/ORCHESTRATION_PROTOCOL.md`. Agent communication, code, comments, docs, commits and handoffs may be in Vietnamese or English. Unchanged: every student-facing text MUST stay Vietnamese (owner, 2026-11-29). Earlier records that say engineering artifacts "stay English" (for example the 2026-11-29 entry) are superseded on this point only. No other rule, contract, server operation or publication is affected.

## Owner decision: Task H (GeoIP reader & license) and Task I (student contact scope) — 2026-12-15

Approval identity: human project owner in an Antigravity session, Asia/Bangkok (`+07:00`), 2026-12-15.
Evidence: owner confirmed implementing Tasks H and I ("Ok confirm do task H and I.") and selected:
1. **Task H (Geographic report & shortcut):** Zero-dependency built-in lazy file-backed MMDB v2 reader (no new npm dependency) supporting **DB-IP Lite (CC BY 4.0)** or **MaxMind GeoLite2** supplied outside Git via `DEMO_GEOIP_DB_PATH`, auto-detecting Country + Region (`City` DB) with Country-only fallback, independent enrichment/export kill-switches (`DEMO_GEOIP_ENABLED`, `DEMO_GEOIP_EXPORT_ENABLED`), 30-day automatic purge, `OWNER`-only server-side enforcement, fresh re-auth + TOTP when configured, preview + confirmation, and unadvertised `Ctrl+Alt+Shift+L` + accessible owner menu item.
2. **Task I (Student contact options):** Core scope only (no Phase 4 follow-up `9a`): Vietnamese `Liên hệ hỗ trợ` section on Home, Help, and Results with `Gửi email`, `Sao chép email` (with selectable fallback), and optional `Tham gia nhóm Zalo` (`target="_blank"`, `rel="noopener noreferrer"`), supplied solely via deployment env config (`DEMO_SUPPORT_EMAIL`, optional `DEMO_SUPPORT_ZALO_URL`) via additive optional `support` fields on `/local/demo-notice`. Actual contact values stay outside Git.
Scope: local implementation and tests only; no live server operation, push, merge, deployment, or Bank publication is authorized by this record.

## ADR-015 — Persistent serving storage, low-cost runtime optimizations, and reporting guardrails (approved 2026-12-14)

Approval identity: human project owner in an Antigravity session, Asia/Bangkok (`+07:00`), 2026-12-14 at 20:36 and 21:12.
Evidence: after reviewing Tasks A and A2 ([report](../../plans/reports/live-data-and-admin-architecture-261214-2112.md)) and an external corrective review of Task A, the owner accepted the low-cost architectural direction with mandatory storage/privacy/budget corrections ("Task A2 reviewed. Accept the low-cost architectural direction with the following decisions and corrections...") and confirmed recording the Storage ADR, report, and updated task prompts ("Confirm.").
Scope: architecture, storage ADR, resource acceptance gates, and task prompts for [live data and admin visibility](../../plans/261214-2004-live-data-and-admin/plan.md) (Tasks B–J). No live server operation, push, merge, deployment, or Bank publication is authorized by this record.

### A. Low-cost VPS architecture and infrastructure budget

- Zero additional monthly infrastructure cost and zero additional always-running services/daemons. Reuse existing Node.js (`tsa-demo.service`), single always-running PostgreSQL 18 runtime, and shared `nginx`.
- Conservative design assumption (`ASSUMPTION`, not verified VPS spec): `1 vCPU`, `1 GB RAM`, shared hosting, limited disk/I/O. Never hardcode concurrency limits from estimates; keep `DEMO_MAX_ACTIVE_DEVICES` and pool settings env-configured and calibrated from measured hardware.
- VPS must operate autonomously when the owner's PC is offline. Heavy administrative analysis runs locally on the PC using authenticated read-only summaries over the existing private SSH/Unix-socket channel (`bank-channel.mjs`) with explicit `Live` vs `Local` labels. Never replicate `admin-accounts.json`, password/TOTP hashes, session tokens, raw unmasked IPs, or AI studio secrets across hosts.
- Graceful degradation priority order: (1) existing student saves and submissions, (2) existing exam continuity and grading, (3) new student admission (bounded by `capacityGate` + static `waiting-room.html`), (4) administrative operations, (5) reporting, exports, and optional analytics.
- Adopted validation targets: `$0` extra monthly cost; `0` extra always-running services; additional idle RAM `<= 50 MB`; additional idle CPU `<= 1 percentage point`; answer-save `p95` regression `<= 5%` or `+5 ms` (whichever is larger) with `0` failed student saves under supported load; exam-generation `p95` regression `<= 10%`; `>= 25%` free disk reserve; sufficient memory preserved for OS and co-hosted apps.

### B. Storage ADR — Persistent single serving PostgreSQL cluster (Task D, Option A)

Convert the existing always-running serving PostgreSQL 18 cluster from ephemeral `PrivateTmp` storage to an opt-in persistent serving cluster (`/var/lib/tsa/serving-db`, separate from the authoritative retained Bank `/var/lib/tsa/track-b`). Reject a second always-on serving PostgreSQL instance, separate write-journal replay, and merging runtime attempts into the retained Bank.

Mandatory resolutions incorporated from the Task A corrective review before implementation:

1. **Synthetic identity bootstrap (`bootstrapLocalSyntheticIdentity`)**: add opt-in persistent-serving validation that verifies all 7 fixed `LOCAL_SYNTHETIC_ACTORS` plus strict synthetic `CANDIDATE`-only namespace checks on existing guest rows (fail-closed on any unexpected actor or elevated role).
2. **Active guest session preservation (`preparePublicGuestIdentity`)**: keep full session revocation on fresh Bank-derived initialization; add explicit `preserveActiveSessions` mode when reopening an existing persistent serving DB so active non-expired `CANDIDATE` guest sessions survive restart (while still revoking any non-guest staff sessions in `guestsOnly` mode).
3. **Immutable history (`attempts_no_delete` and append-only triggers)**: never weaken triggers or `DELETE` historical rows from `tsa.attempts`, `tsa.attempt_answers`, or `tsa_private.local_auth_sessions`. Bound serving-DB disk growth via **planned drained serving-DB epoch rotation** under Task C maintenance lock (once `CREATED + IN_PROGRESS == 0` and ungraded jobs `== 0`), flushing Task E hourly rollups first and pruning expired closed epoch archives.
4. **Strict non-recycling of guest identities**: never recycle any `tsa.users` guest identity that has had a session or attempt. Add additive migration `038_*` for on-demand single-use synthetic guest minting (`urn:tsa:local-synthetic`, `CANDIDATE`-only role) so persistent epochs never exhaust the static `9,999` pool and never expose prior students' history or results.
5. **Idempotent startup and Bank sync**: make `installDemoPreparation()`, `seedUniDemoOfferings()`, and `public-demo-speedups.mjs` cache refresh idempotent across warm restarts and incremental Bank syncs without altering `question_versions` or `forms` referenced by active or completed attempts.
6. **Rollback preserving acknowledged student writes**: code rollback (release `N` -> `N-1`) keeps `/var/lib/tsa/serving-db` mounted via additive-only schema compatibility; disabling persistent mode is allowed only after Task C maintenance drain confirms `0` active attempts/reservations and `0` ungraded jobs and archives `/var/lib/tsa/serving-db` intact; backup restore freezes writes, compares committed watermarks/receipts, and archives newer state before restoring.

### C. Independently reversible low-cost runtime optimizations (Task D)

Implement as separately toggleable and measurable changes while preserving grading correctness, deadline enforcement, automatic expiration, and exactly-once processing:

1. Adaptive idle worker polling (`DEMO_WORKER_IDLE_POLL_MS`).
2. Immediate worker wake-up when grading is required (SQL lease remains sole authority).
3. Configurable DB connection pool limits (`examPool`, `identityPool`, `workerPool`).
4. Configurable PostgreSQL memory settings (`shared_buffers`, `work_mem`, `max_connections`, `maintenance_work_mem`; full ACID/`fsync` preserved).
5. Benchmarkable `DEMO_PG_JIT` toggle (`on` vs `off`).
6. Release unused `bankPool` after startup seeding in `publicMode` where `bankHandler` is `null`.
7. Lower-memory PostgreSQL profile for transient admin Bank spawns (`exportBankArchive`, `adminJobs`, `refreshLiveSnapshot`).

### D. Reporting, access control, geographic policy, and student UX consistency

- **Exam traffic reporting (Tasks E & F)**: server-confirmed attempt lifecycle events only (off the answer-save path; rehearsals and smoke runs excluded; failures isolated from exams), incremental hourly aggregation, `30-day` pseudonymous event retention and `12-month` hourly aggregate retention, zero student answers/keys/IPs/fingerprints, `OWNER`-only server-side access, lazy-loaded admin UI, and on-demand CSV streaming.
- **Admin login history (Task G)**: `OWNER`-only; separate `claimedUsername` from authenticated `actor`; audit all login outcomes including `ORIGIN_REJECTED`; handle `.1` rotation and surface audit write failures; mask raw IP addresses after permitted processing.
- **Geographic reporting (Task H)**: keep in roadmap. Prefer **Country + Region** when measured VPS capacity and an approved offline database license support it, with **Country-only** as the low-resource fallback. Admin login events only; zero student geolocation, zero GPS/precise location, zero external IP API; lazy file-backed bounded-memory lookup; mask raw IPs after permitted processing; `OWNER`-only access and export (unadvertised `Ctrl+Alt+Shift+L` + accessible menu item, fresh re-auth + TOTP when enabled, preview + explicit confirmation, formula-safe UTF-8 CSV, `no-store`, audited); `30-day` geographic retention; independent kill-switches for enrichment and export; preserve core login auditing when GeoIP is unavailable.
- **Student save indicator consistency (Phase 4 follow-up)**: `AttemptScreen` already renders a saved timestamp (`Đã lưu lúc HH:MM`); if follow-up `9a` is executed, unify save status and offline/reconnect guidance across `AttemptScreen` and `SimulationScreen` instead of duplicating UI.

### E. Contracts, migrations, impact, and remaining gates

- **Contracts and routes**: zero changes to `packages/contracts` or student `/api/v1`–`/api/v5` routes. Additive owner-only admin routes (`/local/admin/maintenance`, `/local/admin/traffic`, `/local/admin/traffic.csv`, extended login history, gated geo export), additive SSH summary ops on `bank-channel.mjs`, and additive optional `support` fields on `/local/demo-notice`.
- **Migrations**: additive migration `038_*` (on-demand single-use synthetic guest minting and optional serving-DB metadata/idempotent helpers); existing applied migrations `001`–`037` and retained Bank schema remain unchanged.
- **Still pending before respective tasks**: (1) owner-run read-only VPS baseline measurements before live tuning/cutover; (2) explicit approval of the offline GeoIP database vendor/license and any MMDB reader dependency before implementing Task H; (3) owner-supplied private contact email and Zalo group invite URL (kept out of Git) plus scope confirmation before Task I.

## ADR-014 — Five-minute demo preparation (approved 2026-12-13)

The owner approved clearing the single old untimed attempt during rollout and requested five minutes to prepare
in Codex on December 13 at 20:56 +07. Recheck for other attempts before restart. In the local and public demo,
cap reservations at five minutes. For a started full simulation, cap combined gaps with no running section at
five minutes. Use the existing expiration and grading path for saved answers. Preserve the section budgets.
Install the time limits on the disposable runtime database only. No retained migration or API shape changes.
Restarting with the prior release restores its previous timing rules.

## ADR-013 — Shared admin Bank (approved 2026-12-13)

The human owner accepted the VPS-authoritative design in Codex with “ok then do it” on 2026-12-13 Asia/Bangkok,
then authorized comparison, backup and rollout only after safe reconciliation and successful tests.
On December 13 at 21:04 +07 the owner selected a generated strong PC-only password saved in a private local file
in Codex. Keep the VPS login unchanged. The PC uses an SSH-authenticated private API, a cached admin snapshot and durable pending operations.
Live and PC writes go through the existing validated Bank jobs. A conflict retains the local request for review.
Keep local AI credentials on the PC and student delivery on the existing snapshots. Code releases must preserve
the authoritative Bank. This supersedes routine full-Bank transfer in ADR-011 for connected installations.

No database or public student contract changes. The admin overview gains optional sync status. Connected single and bulk confirmations return the preview fingerprint to reject stale changes.
Reload admin clients when enabling this mode. Standalone confirmations are unchanged. The private protocol requires matching releases. Compare version identities, contents, workflow states
and media before enabling. Keep both originals and backups. Unresolved divergence blocks activation. Disable the
connection to roll back, retaining the outbox and reconciling outstanding edits before resuming standalone writes.

## Owner decision on AdminBao free AI usage — 2026-12-13

The human owner specified in Codex on 2026-12-13 (Asia/Bangkok) that AdminBao has no free AI call limit.
This amends ADR-011 C for the authenticated AdminBao account. Record every request, but apply neither site daily
cap to this account. Contributor limits, OpenRouter limits, free-only pricing and the cost breaker remain in force.
The owner also requested on-demand admin status and visual coverage. No deployment was requested.

### Live difficulty and recheck metadata

The same owner approved a free live equivalent of local Jev and requested recheck flags for live generation in the
follow-up Codex message on 2026-12-13. Use Perplexity Decider V1.3 Free through the existing Decisions API with
the same difficulty rubric. No paid fallback. Retain the writer label when unavailable. These are provisional
difficulty assessments only. Never alter keys or approve publication. Live Bank drafts get an additive GENERATE
event in the existing recheck log. Existing entries need no migration. Older clients ignore the new event until
a publication event arrives. Update the PC client before pulling for draft recheck. No change to HTTP routes.

## Owner decision: GitHub Copilot as an implementing agent — 2026-12-11

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-11, 13:10-13:13.
Evidence: the owner asked "can I use another ai agent? like muse ember API on copilot?" and, after the trade-offs were
explained, answered "yes, record it and write the phase 1 prompt."

- GitHub Copilot (its coding agent or IDE agent mode) joins Codex, Claude Code and Antigravity as an agent that may
  implement backlog cards. It is paid only by the owner's Copilot subscription; per-token API keys stay forbidden
  ("no paid LLM API calls" is unchanged).
- Model: Muse Ember when the owner's Copilot model picker offers it (REQUIRES_VERIFICATION: GitHub's supported-models
  page did not list it on 2026-12-11), otherwise Claude Sonnet in Copilot.
- Fit: self-contained UI cards such as `WEB-112` and `WEB-113`. Cards that write the live Bank, sync or undo
  (`OPS-109`, `CONTENT-107`, `OPS-111`) stay with a stronger model and get an independent review.
- Copilot's cloud environment has no PostgreSQL 18 or Bank copy: its pull requests rely on CI for `verify:db`, and the
  browser checks are run on the owner's PC by a Claude Code session before merge.
- Not covered: using Copilot or Muse Ember as the AI studio provider; the live studio stays OpenRouter Free (ADR-011).

## Owner decisions: roomier admin page and live admin — 2026-12-11

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-11, between 12:33 and
12:41. Scope: the [roomier admin and live admin plan](../../plans/261211-1233-roomy-admin-and-live-admin/plan.md);
planning only, no implementation or server change approved by this record.

Evidence: the owner's request at 12:33 with a screenshot of the live admin page: "Don't you think admin has too small
space to read? let them could scroll about x3 time the full screen. And quickly make Admin panel on live url totally the
same, just different that live url use free API ai from openrouter, and has important notice when then want to publish.
and many more you could think. just plan on this step." Answers to four questions at 12:41:

1. Layout: **"Page scrolls, sticky detail"**: the page scrolls, the question list grows to about three screens tall,
   the question detail stays pinned beside it. This replaces the no-outer-scroll acceptance of `WEB-108` (2026-12-08).
2. Bank master once the live site edits: **"Both, but question get publish on live url gonna get tagged so local could
   recheck later."** Both the PC and the live site may publish; live publishes are tagged for a recheck on the PC.
3. Publish notice: **"Notice + one checkbox"**: an important notice and one checkbox, made more visible, on live
   publishing.
4. Extras: **"Live health strip"** and **"Change history + undo"**. Required 2FA on live and a new live-admin CI
   browser job were offered and not chosen.

## ADR-012 — Difficulty-shaped 4:3:3 assembly with append-only migration 037 and automatic unshaped fallback (APPROVED, 2026-12-10)

Status: APPROVED by the human project owner in an Antigravity conversation (2026-12-10, Asia/Bangkok; prompt
`"do phase 8. push to github, deploy to live url. fix any error."`, executing Phase 8 Track 8B `EXAM-102` of
[post-pitch improvements](../../plans/261209-1005-post-pitch-improvements/phase-08-optional-next-wave.md) and building
on owner decision D4 of 2026-12-06).

**Context.** Every real-length section test (`/api/v4`) and full 100-question simulation (`/api/v5`) uses random draws
(`quotas: []`), so test difficulty varies with the overall pool skew. At checkpoint CP-D (2026-12-06), narrowing the
allocation manifest in `src/modules/assembly/allocation.mjs` failed commit because `tsa.assembly_commit_personal` and
`tsa.assembly_commit_simulation` enforce exact equality between `manifest.units` and the full `stock.units`, returning
`STALE` for any subset other than the pinned Reading experiment (migration 026). Meanwhile, `AI-102` now stores verified
`DIFFICULTY_RATING` (`PASS`) records for 100% of served questions in `tsa.validation_runs`.

**Decision.**

- **A. Append-only migration `db/migrations/037_difficulty_shaped_assembly.sql`.**
  1. Add `tsa.assembly_difficulty_ratings(uuid[]) RETURNS jsonb` (`SECURITY DEFINER`, granted to `tsa_exam`), guarded by
     `tsa.assembly_candidate()` and capped at 10,000 IDs, returning only `{ versionId: "EASY" | "MEDIUM" | "HARD" }`
     for `APPROVED` versions from their latest hash-matched `DIFFICULTY_RATING` (`PASS`) row (falling back to
     `difficulty->>'target'`). Zero private keys, explanations, or unapproved versions are exposed.
  2. Patch `tsa.assembly_commit_personal` and `tsa.assembly_commit_simulation` so that when session flag
     `tsa.enable_difficulty_shaping = 'true'` is set, `plan->'result'->>'status' = 'SUCCESS'`, `NOT reading_experiment`,
     and the blueprint is a section test (`tsa.section_test_config(b.config)`) or full simulation
     (`tsa_private.simulation_active(b.id)`), the freshness check accepts a non-empty subset of `stock->'units'` while
     enforcing strict byte-for-byte unit membership against live `stock->'units'` (minus `exposureCount`), exact
     projected `rightsVersions`, exact projected `conflicts`, and exact `historyQuestionIds`/`historyGroupIds`. All
     downstream checks (unseen history, unique duplicate groups, full-pool conflict checks, contiguous immutable bundles,
     quotas, source caps, and `tsa.assert_form_integrity`) run unchanged. When `tsa.enable_difficulty_shaping` is off
     (default `'false'`), 100% of existing full-stock equality checks execute unchanged.
- **B. Pure 4:3:3 shaping & automatic unshaped fallback (`src/modules/assembly/difficulty-shaping.mjs`).**
  Target 40% `EASY` : 30% `MEDIUM` : 30% `HARD` per section (`16:12:12` for 40-question Math/Science; `8:6:6` for
  20-question Reading) using deterministic seeded selection over unseen eligible units (handling both standalone
  questions and whole-passage bundles). Whenever remaining unseen stock cannot form a valid shaped test (or the solver
  does not return `SUCCESS`), `allocation.mjs` automatically falls back to the unshaped full pool so test creation never
  fails because of shaping.
- **C. Opt-in runtime control.** `createAllocationService` defaults `enableDifficultyShaping = false` so existing
  deterministic tests stay unchanged. The demo launcher (`start-uni-demo.mjs` / `uni-demo.mjs`) wires
  `DEMO_SHAPED_TESTS` (default `true` unless set to `false`).

**Contracts and routes.** Zero changes to `packages/contracts`, OpenAPI specifications, student HTTP routes
`/api/v1`–`/api/v5`, existing blueprints, or applied migrations `001`–`036`.

**Impact and rollback.** Migration `037` is purely additive (one new read-only function plus a guarded session-flag
branch in the two commit functions). Setting `DEMO_SHAPED_TESTS=false` immediately reverts to unshaped random draws
with zero database rollback; existing attempts, forms, and Bank content are untouched.

## ADR-011 — Live-web AdminBao parity, configurable SUB_ADMIN RBAC, OpenRouter Free provider, in-exam feedback and Waiting Room (APPROVED, 2026-12-10)

Status: APPROVED by the human project owner across the post-pitch intake rounds (`A1–A7`, `Q1–Q3`, 2026-12-09) and
Phase 1 Gate 0 sign-off in an Antigravity conversation (2026-12-10, Asia/Bangkok).

**Context.** Following the lecturer pitch of 2026-12-09, the owner directed seven P1 post-pitch workstreams
([post-pitch plan](../../plans/261209-1005-post-pitch-improvements/plan.md)) while keeping student exam protocols
(`/api/v1`–`/api/v5`), `packages/contracts`, and `db/migrations` untouched across Phases 1–7. Previously, live public
admin (`DEMO_PUBLIC=true`) was read-only with a single `AdminBao` password defaulting to a git-committed hash, AI Studio
only supported local CLI subscriptions and paid Jev, full-simulation results omitted the 100-question review breakdown,
students had no choice-first feedback mechanism during exams, and peak-load handling lacked a device cap or lightweight
waiting room.

**Decision.**

- **A. Live-web `AdminBao` parity & live reload (`A1`, `WEB-110`).** When `DEMO_LIVE_ADMIN_ENABLED=true`, authenticated
  `OWNER` (`AdminBao`) sessions manage the live Bank on `/var/lib/tsa/track-b` with rolling backup retention, a
  one-click live exam reload ("Update live exams"), a `bank:pull-live` live-vs-local Bank fingerprint sync guard so
  local uploads never silently overwrite newer live web edits, and pre-body cookie+CSRF validation before reading large
  POST payloads.
- **B. Multi-account `OWNER`/`SUB_ADMIN` RBAC, answer-key redaction, roster & TOTP 2FA (`A2`, `A3`, `Q1`, `AUTH-101`).**
  Admin authentication uses a file-backed `0600` scrypt account roster (`.local/admin-accounts.json` locally;
  `/var/lib/tsa/admin-accounts.json` on the server) with fail-closed `OWNER` vs `SUB_ADMIN` RBAC, bounded per-IP and
  per-username lockouts, active-session revocation ("Sign out all devices"), an append-only admin audit log, optional
  RFC 6238 TOTP 2FA, mandatory non-default `AdminBao` password in live writable mode, and centralized child-process
  secret scrubbing (`src/local/secret-env.mjs`). `AdminBao` toggles per-account permissions (`canUseAiStudio`,
  `canCreateManual`, `canViewBank`, `canViewAnswerKeys` default `false`, `canViewHiddenQuestions` default `false`,
  `canViewFeedback` default `false`, `dailyAiLimit`), while a hard `OWNER`-only ceiling blocks `SUB_ADMIN` (`403`)
  from `publish`, `withhold`, `restore`, `move`, `bulk-change`, `live-apply`, `/api/admin/live/*`, `ai/session/publish`,
  `/local/admin/accounts/*`, CLIs, and paid APIs. Sub-admin drafts save only as `GPT-` `DRAFT` items (`SRC-` rejected).
- **C. Fail-closed OpenRouter `:free` provider & live quality warning (`A4`, `AI-106`).** Live-web and `SUB_ADMIN` AI
  Studio runs use a dedicated `OPENROUTER_FREE_API_KEY` client restricted to `openrouter/free` and live `$0`-verified
  models across every pricing field, enforcing `allowedCostTiers: ['free']` across every `ai-studio.mjs` path with a
  synchronous pre-request daily/per-user quota, a persisted cost circuit breaker, zero host CLI (`claude`/`codex`/`agy`)
  or paid Jev escalation (`disableJev: true` on public VPS), and a persistent UI banner warning that Free-API question
  quality must be verified carefully.
- **D. Vietnamese-first non-technical Admin UI & choice-first in-exam student feedback (`A6`, `Q2`, `Q3`, `WEB-110`,
  `WEB-111`).** Admin UI defaults to plain Vietnamese with an English toggle (`admin-i18n.ts`), adds an inline `READY`
  batch editor and 6-type manual composer, renders all 100 `/api/v5` full-simulation answers and explanations post-grade
  (with zero pre-grade leakage), adds browser-local history and a `@media print` red-pen sheet, and adds a rate-limited
  `/local/feedback` + sanitized JSONL store for 2-tap Vietnamese choice-first feedback inside active exams, on review
  screens, and site-wide, routed to an Admin Feedback Inbox.
- **E. Capacity benchmark, active-device limiter & static Waiting Room (`A5`, `A7`, `OPS-108`).** Measure concurrent
  `/api/v4` and `/api/v5` device capacity (`scripts/benchmark-capacity.mjs`), enforce a safe active-device gate
  (`src/http/capacity-gate.mjs`) that never interrupts in-progress exams or admins, serve a `<4 KB` static Vietnamese
  `infra/server/waiting-room.html` at 0 DB cost when full or reloading, split the student Vite bundle below 280 kB
  initial JS, speed up PG startup, and retire legacy screens/docs/backups (`OPS-106`, `WEB-105`).

**Contracts and migrations.** Zero changes to `packages/contracts`, `db/migrations`, or student `/api/v1`–`/api/v5`
routes across Phases 1–7 (`EXAM-102` 4:3:3 difficulty shaping remains in Phase 8 awaiting its own migration ADR).

**Impact and rollback.** All changes are additive HTTP handlers, React UI updates, environment flags, and file-backed
JSON/JSONL state under `.local/` or `/var/lib/tsa/`. Disabling `DEMO_LIVE_ADMIN_ENABLED` or `OPENROUTER_FREE_API_KEY`
or reverting the capacity gate restores prior read-only/local behavior without database rollback.

## Owner decisions: student and admin UI upgrade, and Jev in the AI studio — 2026-12-08

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-08, between 16:32 and
16:51.
Evidence: the owner asked for "a full UI fix&upgrade" with seven screenshots and ten points (listed in the
[plan](../../plans/261208-1632-ui-upgrade/plan.md)), among them "No need Import&Publish fuction in admin mode anymore
as AI Gen ques good enough", "Make sure Jev auto assess difficulty when new ques get generated" and "It good that AI
could auto correct section"; then wrote "oh, allow [SUBAI]." and "no need to worry about pitching anymore, just focus
on this task." Asked two questions, the owner chose:

1. Jev's role: "Rates all, breaks ties (Recommended)". Jev rates every new question of the AI studio; Claude Sonnet and
   Gemini 4 Hydrogen still decide; on a one-level split Jev's vote decides instead of a Claude Opus run; when the two
   raters cannot run, Jev's level is used alone.
2. Shipping: "Push, PR, merge when green (Recommended)": push the branch, open a pull request and merge it into `main`
   once both CI jobs pass. The live site changes only when the owner runs `npm run publish:live`.

Scope:

- Student app: a home with four cards for every visitor; "Thi từng phần" shows the three section tests only; no site
  header during a test; the question board hides from the board itself; a "Quản trị" button in the header on the local
  demo and on the public site, where `/local/demo-notice` now also names the admin page (an added field; the public
  admin page stays view-only).
- Admin page: the Import & publish tab and the old AI-questions fallback are removed from the page; their server
  routes and the terminal commands stay (removing routes would need an ADR). Difficulty colours and a difficulty
  filter, numbered pages with a page jump, the live publish in its own tab, the AI studio layout repaired.
- Amendment of [ADR-010](#adr-010--difficulty-ratings-gap-planned-generation-one-test-pool-and-owner-run-publish-approved-2026-12-06)
  part A, for the studio's new questions only: Jev rates beside the two raters of record under the rule above, its
  spending capped by a ledger (default $0.90 of the key's $1 limit). EASY against HARD still goes to the owner. The
  decided level is saved as the question's level, as before; the Bank's stored ratings and `bank:rate-difficulty` are
  unchanged.
- The AI studio corrects a chat's section: a message that plainly asks for another section's questions switches the
  chat before the writer starts, and a batch of another section switches it once and is written again.
- Sub-agents may be used for this task.

Not changed: contracts, migrations, student routes, the Bank, the live publish as the owner's own command, and Jev
as the only paid API, within the key's limit.

## Owner decision: a second publish for the display fix — 2026-12-08

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-08, 13:59.
Evidence: asked "Merge PR #23 into `main` so that you can publish it to the live site today?", with the plan that the
owner runs the publish before 16:00, the owner answered "yes."
Scope: merge pull request 23 (compact full-test header, waiting message, formulas with Vietnamese words) and one more
live publish of `main` by the owner on 2026-12-08 before 16:00, which restarts the demo and clears guest attempts.
Not changed: the Bank content, the live publish as the owner's own command, the 18:00 freeze.

## Owner answers for the pitch day — 2026-12-08

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-08, 12:11.
Evidence: after the agent re-timed the Tuesday schedule of the
[plan](../../plans/261207-0302-pitch-recovery-and-cleanup/plan.md), it asked four questions; the owner answered:

1. Pitch time: "pitching time is 9am", that is Wednesday 2026-12-09 at 09:00. The morning check of phase 6 moves to
   08:00-08:30.
2. Language of the run of show: "Yes, Vietnamese, as we both Vietnamese." The sentences the owner says and the answers
   to expected questions are written in Vietnamese; headings, stage directions and timings stay in English like the
   rest of the repository.
3. GitHub issue 8, the owner's checklist, still planned the dry run for Monday: "Update."
4. Push the branch `docs/pitch-day-schedule-261208` and open a pull request into `main`, merged only after the live
   release is checked: "ye".

Not changed: the live window of Tuesday 2026-12-08, 13:00-16:00, the live publish as the owner's own command, the
18:00 freeze and the campaign authority of 2026-12-07.

## Owner decisions for the pitch recovery plan — 2026-12-07

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-07, 10:25.
Evidence: the Codex session that held the campaign authority below stopped on its usage limit at 09:07. After the
audit and the new [plan](../../plans/261207-0302-pitch-recovery-and-cleanup/plan.md), the agent asked four questions with the options written out; the owner chose
one answer per question.

1. Pull request 19 (the repaired student fixes, the adjudication decision source, the new plan and the cleanup):
   "Merge now".
2. The campaign authority below also covers Claude Code sessions that execute the new plan, in this scope: publishing
   the 30 reviewed questions and later reviewed batches to the retained Bank, applying the 16 AI adjudications, each
   after a matching rehearsal on a copy and a backup, and merging verified pull requests. The live publish stays the
   owner's own command.
3. "Claude Code only": Codex is not used before the pitch. The follow-up fixes (WEB-104, AI-101, TEST-101) wait until
   after Wednesday 2026-12-09.
4. Approved now, to be done after the pitch: retiring the legacy student screens, their suites and scripts once their
   journeys are ported, together with legacy guides and pinned history (WEB-105, OPS-106; a route or contract removal
   still needs its own ADR); pruning `.local/track-b-backups` to the backups since 2026-12-06 plus the newest physical
   copy before them (OPS-106); withholding the 8 corpus Math questions held out of the test pool, by a rehearsed
   command with a backup and without changing a key (CONTENT-104).

Added by the owner at 10:43 the same day, in answer to the questions left open by the session report:

5. The 170 corpus Math copies of pool questions, which no test draws, are not withheld ("No"). They stay served as
   they are; only the 8 held questions of item 4 are withheld.
6. No cloud GPU machine is needed for an outside difficulty rater: the owner already bought the Jev API on OpenRouter
   (the record of 2026-12-06 below, limit $1). The self-hosted rater question is closed.
7. More Science questions are to be generated now; the owner updated Antigravity, which has a larger quota and newer
   models.

Added by the owner at 10:46 the same day for the Science batches after `GPT-SCIENCE-261207-A`:

8. **"Gemini 4 Neon writes, Claude Opus reviews"** for Science (`agy` / `gemini-4-neon-high`, high effort as writer;
   Claude Code `opus`, high effort as independent reviewer; Claude Sonnet and Gemini 4 Hydrogen
   `gemini-4-hydrogen-medium` remain the two difficulty raters). First use: `GPT-SCIENCE-261207-B` through
   `GPT-SCIENCE-261207-E`.

Not changed: published answer keys, the rule that a retained-Bank write follows a rehearsal on a copy, the live window
of Tuesday 2026-12-08, 13:00-16:00, the 4:3:3 no-go for the live site, and "no paid LLM API calls" (Jev within its $1
limit is the only exception).

## Lecturer pitch campaign authority — 2026-12-07

The human owner of TSA-Platform authorized this campaign in the Codex task message of 7 December 2026, Asia/Bangkok.
The owner wrote, “I authorize GPT‑6.2 Astra in Codex at high reasoning effort to lead implementation, testing, GitHub work, deployment and rehearsal.”
This exception to the 6 December Codex restriction covers the 9 December lecturer pitch.

- The owner approved campaign-specific Studio auto-publication for independently reviewed, validated questions and moving rights-confirmed, answer-checked existing questions without pool twins as new versions after a copy rehearsal and retained backup. Published keys are preserved.
- Use the existing subscriptions. Claude Opus writes, Gemini 4 Hydrogen reviews independently and supplies rating B, Claude Sonnet supplies rating A, and Claude Opus adjudicates. Record the model and reasoning with each verdict. Keep the live 4:3:3 no-go.
- The lead may push and merge verified PRs and perform one release to the existing demo on Tuesday 8 December, 13:00–16:00 Bangkok, including the Vietnamese credit, guest-clearing restart and rollback if verification fails. The Wednesday 07:30 guest test is a separate check.

## Owner decision: Claude Fable labels the gold set — 2026-12-06

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-06, about 22:05.
Evidence: after the agent explained that the 45 gold labels are the human reference for the AI raters, the owner wrote:
"I want to use Fable as even I am a human, I am not an expert. Fable is no.1 agent at the present, it gonna be ok as it
just a uni project not commercial project. Make it Search Web if needed to measure and anything gonna be fine."
Scope: replaces D7 of the lecturer-pitch record (the owner labels the 45 gold questions). Claude Fable 5.2
(`claude-fable-5-2`, effort high, through the Claude Code subscription) labels them blind to every rating, with web
search allowed. The agreement report states that the reference is a model, not a human expert.
Not changed: the gold set itself, the rubric, the 978 ratings in the Bank, and the owner's `set` decisions for the 4
NEEDS_OWNER questions.
First use: [agreement report](../../plans/reports/difficulty-agreement-261206-2203-fable-gold.md).

## Owner decision: Jev on OpenRouter with a $1 limit — 2026-12-06

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-06, 21:49.
Evidence: after asking for a decision model and the cheapest API with a $1 deposit, the owner created an OpenRouter key
with a $1 total limit (expiring 2027-01-05), gave it to the agent and wrote that with $1 "nên tin tưởng giao luôn cho
bạn" (so it is entrusted to the agent).
Scope: paid calls to the Jev decision model (TypeSafe, via OpenRouter) within that $1 limit, for difficulty rating
experiments. This is the only exception to "no paid LLM API calls". The key is never written to the repository or to a
file by the agent; the owner sets `OPENROUTER_API_KEY` in the shell for later runs.
First use: [Jev difficulty benchmark](../../plans/reports/jev-difficulty-rater-261206-2155.md), $0.050 spent.

## Owner decision: Antigravity replaces Codex in the AI studio — 2026-12-06

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-06, 18:04 and 19:29.
Evidence: after Codex reached its usage limit during the AI-104 real batches (reset announced for 20:31), the owner wrote
"Also try Agy Gemini [...], 4 Hydrogen is good tho." and then "I want you won't touch Codex from now, just Agy."
Scope: the AI studio's second difficulty rater (part of D2) is Gemini 4 Hydrogen in Antigravity (`agy`, model
`gemini-4-hydrogen-medium`, medium effort) instead of Codex; Claude Sonnet stays the first rater and Claude Opus the
third. Agents run no Codex calls from now on; real batches use Claude Code and Antigravity as writer and reviewer.
Not changed: the 978 ratings already in the Bank (raters Claude Sonnet and Codex), the `bank:rate-difficulty` command's
defaults, and Codex as a choice in the studio's agent pickers for the owner.

## Owner decision: withhold defective served Math questions — 2026-12-06

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-06, 17:16.
Evidence: after the AI-102 checkpoint reported served Math questions whose stored explanations say the key is doubtful or
no option is correct, the owner answered: "withhold the 5 defective Math questions."
Scope: those questions only. The report had double-counted one question (it matched two search patterns); there are 4
distinct versions, none in the full-test pool: `03bd6927`, `a9385dad`, `aae4416b`, `e1a13b0f`.
Execution: `npm run bank:correct` with WITHHOLD (classifications INVALID_PROBLEM and AMBIGUOUS_QUESTION), rehearsed on a
`cp -a` copy first (Math served 564 to 560, Reading and Science unchanged), then run on the retained Bank after a
byte-for-byte copy (`.local/track-b-backups/pre-withhold-261206`); the result matched the rehearsal. The versions stay as
history and can be repaired later only as new questions (a quarantined version blocks its descendants).

## Owner decisions for the lecturer-pitch plan — 2026-12-06

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-06.
Evidence: after reading the plan summary and its decisions D1-D7 with a recommendation for each, the owner answered:
"Duyệt hết D1–D7 theo đề xuất, push lên github để tôi có thể trực quan kiểm soát, mở các kiểu pr, issue […] có lẽ tôi sẽ
dùng opus 5.5 để tiếp quản tiếp đó, à tôi có cả chatGPT plus lẫn Agy Google Jio đó, tối ưu usage AI nhé. […] tích cực đưa
lên github chứ không phải chỉ mỗi git local […] máy tôi laptop nên không cài trên máy đâu đó, nóng lắm. Quyền full cho
agent, cần kết quả chuẩn như yêu cầu."
Scope: the [plan of 2026-12-06](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/plans/261206-0405-tsa-exam-grade-generation/plan.md) and its design record ADR-010
below. Nothing outside the plan is approved by this record.

1. **D1, one test pool: approved.** Published AI-studio questions may be drawn by the real section tests and the full
   test. This supersedes the separation of 2026-11-20 (originals in their own practice pool, never in the full test).
   Served typed and drag-and-drop questions move into the test pool as new versions; new studio batches are imported
   there (CONTENT-102).
2. **D2, difficulty rater: approved as recommended.** The owner's AI subscriptions are the raters of record; a
   self-hosted model plugs in through a provider-neutral endpoint and is benchmarked on the same gold set. The owner's
   laptop does not run models (owner, 2026-12-06), so the benchmark needs a cloud GPU machine that the owner provides. It
   is a stretch item and never blocks the plan.
3. **D3, ratings in the Bank: approved** (ADR-010 part A).
4. **D4, per-test 4:3:3 shaping: approved as recommended.** Built and rehearsed; switched on for the live site on
   Wednesday only when checkpoint CP-D of the plan is green.
5. **D5, stock targets: approved.** Six different tests per section without repeats, the type shares of
   `src/local/admin/question-mix.mjs`, levels 4:3:3. The type shares stay a practice choice (HUST publishes none: ASSUMPTION).
6. **D6, live operation: approved for Tuesday 2026-12-08, 13:00-16:00.** The owner runs the publish action (a release
   when needed, the Bank, the Vietnamese credit line); a restart clears guest attempts (OPS-102).
7. **D7, gold labels: approved.** The owner labels 45 questions M1, M2 or M3 before seeing any AI rating. Replaced on
   2026-12-06: Claude Fable labels them ([record](#owner-decision-claude-fable-labels-the-gold-set--2026-12-06)).
8. **GitHub.** For this plan the owner asked agents to push their branches and to open issues and pull requests, so the
   work is visible and controllable on GitHub. One issue, one branch and one pull request per phase; the backlog stays the
   status authority.
9. **AI roster.** Claude Code with Opus 5.5 takes over as the orchestrating session; ChatGPT Plus (Codex) and
   Antigravity are the other subscriptions; usage is to be spread across them
   ([execution guide](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/plans/261206-0405-tsa-exam-grade-generation/execution-guide.md)).

**Standing authority for this plan (owner, 2026-12-06, second message).** Asked whether an agent should merge the base
pull request and how far "Quyền full cho agent" reaches, the owner answered: "merge PR 10 đi. trừ khi bạn thấy đặt biệt
nghiêm trọng và cần quyết định của tôi, còn không thì toàn quyền." Inside the approved plan an agent therefore proceeds
without asking, including:

- merging the plan's pull requests into `main` with a merge commit, once both CI jobs are green and the database and
  browser suites named on the issue passed locally (results in the pull request);
- the writes to the retained Bank that D1 and D3 need (applying ratings, moving questions), after a rehearsal on a
  `cp -a` copy whose result is as expected and with the command's own backup.

**What still goes to the owner (the agent's reading of "especially serious", 2026-12-06).** The hard rules of
[AGENTS.md](../../AGENTS.md) stay as written. An agent stops and asks before:

- anything on the live server or visible to students outside the planned Tuesday publish run, which the owner runs
  (agents have no server access and run only the dry run);
- putting AI-written questions in front of students: that stays the owner's Publish or a chat the owner switched to
  auto-publish;
- changing a published answer key, withholding or deleting questions, or a Bank write that was not rehearsed or whose
  rehearsal differed from the expectation;
- a change to a contract, a migration or a student route (it needs its own ADR);
- anything paid, a new account, or a credential;
- cutting a Must item of the plan, or a checkpoint criterion that still fails after its budgeted iteration;
- rewriting the history of `main` or deleting a branch.

## ADR-010 — Difficulty ratings, gap-planned generation, one test pool and owner-run publish (APPROVED, 2026-12-06)

Status: APPROVED by the human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-06, as decisions D1-D7
of the record above. The parts below are the design those decisions were presented with.

**Context (VERIFIED 2026-12-06 on a `cp -a` copy of the retained Bank and in code).** The AI studio uses fixed type
shares and never reads the Bank. Of 989 served questions, 376 have no difficulty label, all 195 Science questions and the
whole full-test pool (465) are labelled MEDIUM, Reading has no HARD, typed or drag-and-drop question, and no question has
an AI-rated level (`difficulty.predicted` is null everywhere; question versions are immutable, so it cannot be filled
later). Tests are a random draw (`quotas: []`), and the database accepts section tests only without quotas
(`tsa.section_test_config`, migration 034). Publishing to the live site needs two manual scripts and a closed local Bank.

**Decision.**

- **A. Difficulty ratings as validation records (D3).** Two independent AI raters score each question against
  `docs/question-bank/DIFFICULTY_RUBRIC.md`; a fixed rule decides the level or leaves the question to the owner. A decided
  rating is one append-only `tsa.validation_runs` row: `kind='DIFFICULTY_RATING'`,
  `validator_version='difficulty-ensemble/1'`, `outcome='PASS'`, evidence holding the level, confidence, rubric version,
  each rater's features and who decided. The outcome is always PASS because publication refuses a version with any other
  outcome (`src/modules/bank/publication-gates.mjs`). Effective difficulty is the latest rating of the eligible version,
  else the author's target, else unrated. Levels are AI-estimated against this project's rubric, never shown to students
  and never presented as measured difficulty or official scoring.
- **B. Gap-planned generation (D5).** The studio plans each batch from Bank coverage against stated targets (types,
  rated levels, test-shaped passage sets) and enforces the plan like the type mix. New loopback-only admin routes:
  `GET /api/admin/coverage`, `POST /api/admin/studio/fill`.
- **C. One test pool (D1).** A question moves into the test pool as a new version of the same question (the mechanism of
  the section move), so no copy and no twin relation is created; the studio imports new batches into the test pool.
- **D. Per-test difficulty shaping as a selection preference (D4).** The allocator's candidates are narrowed to the
  4:3:3 shape before planning (the seam already used for the Reading experiment in
  `src/modules/assembly/allocation.mjs`). Blueprints keep `quotas: []`; a test start falls back to the unshaped draw and
  never fails because of shaping; a launcher setting keeps it off until checkpoint CP-D.
- **E. Owner-run publish (D6).** `npm run publish:live` and the loopback-only routes `GET /api/admin/live/status` and
  `POST /api/admin/live/publish` (absent in public mode) check, snapshot, upload, switch, verify and print the rollback.
  Agents run only `--dry-run`.
- **F. Self-hosted endpoint (D2).** A provider for any OpenAI-compatible chat URL (`AI_ENDPOINT_URL`,
  `AI_ENDPOINT_MODEL`, `AI_ENDPOINT_KEY`), used only with a model on a machine the owner provides. The rule "make no paid
  LLM API calls" is unchanged.

**Contracts and migrations.** No change to `packages/contracts`, `db/migrations` or the student routes `/api/v1` to
`/api/v5`. Part A writes rows of a new kind into an existing table; parts B and E add admin-only local routes. A part
that turns out to need a contract or migration change stops and gets its own ADR.

**Alternatives.** A new ratings table and difficulty quotas in the blueprints (a migration plus rewriting allocation
functions that public mode already rewrites for speed) are rejected for the three-day window and stay open for later. A
JSON side file for ratings is rejected: it does not reach the live site and cannot shape tests. Importing copies into the
test pool is rejected: copies of served questions hide the originals (finding of 2026-11-18).

**Impact and rollback.** A: rows are append-only and inert when unread; removing the reader restores the author's
targets. B: the chat setting `gapFill` off restores the fixed shares. C: a moved question keeps its earlier version as
history; the command's backup restores the Bank. D: the setting off. E: the rollback commands of the
[runbook](../guides/PUBLIC_DEMO_RUNBOOK.md). F: unset the variables.

## Owner decisions after the engineering rebaseline — 2026-11-29

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-29.
Evidence: the owner answered the six questions of the rebaseline report: "push the branch", "confirm the AGENTS.md
change", "I want student could use typed and drap&drop ques", "remove", "I will do it lately, need to improve localhost
first", "student are Vietnamese, we just talk by English but test MUST in Vietnamese".

1. **Push.** `feat/track-b-data-auth` was pushed to GitHub on 2026-11-29 (OPS-101).
2. **AGENTS.md.** The rule "Phase 02.75 is documentation only; do not create application code" is retired; the rewritten
   [AGENTS.md](../../AGENTS.md) is confirmed.
3. **Typed and drag-and-drop answers in the tests.** The owner wants students to answer numeric, cloze and matching
   questions inside the section tests and the full test. The design is the proposed ADR-009 below; implementation waits
   for its approval (EXAM-101).
4. **Second copies removed.** All 51 questions of batch `MATH-S261122A` are the same questions as `MATH-S261124A`
   (matched one to one by number and text; 47 with identical keys, 3 with renamed blank ids only, and `000014` whose
   height key differs: 2√6 in the served copy, 3√2 in the withheld one, because "tứ diện đều S.ABCD" reads as either a
   tetrahedron or a square pyramid; the owner may want to reword it). They were withheld in the retained Bank (51 backups in `.local/track-b-backups/`); all 111
   questions of `MATH-S261124A` stay served. Served stock is now Math 564, Reading 230, Science 195. The earlier "49 of
   51" estimate counted two reworded pairs as different; they are the same questions.
5. **Live Bank later.** The upload to the server waits; the owner improves the local site first (OPS-102).
6. **Students see Vietnamese only.** Every student-facing text, including test content, notices and the source
   credit, is Vietnamese; agent communication and engineering artifacts stay English. The default source credit is now
   "Câu hỏi được sưu tầm từ các nguồn công khai trên Internet, sử dụng phi lợi nhuận." The live server keeps its own
   `DEMO_UNI_SOURCE_CREDIT` until the owner changes `/etc/tsa/demo.env`.

## ADR-009 — Mixed question types in the section tests and the full test (APPROVED, 2026-11-29)

Status: APPROVED by the human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-29: "approve ADR-009,
draw freely, all-or-nothing, mixed only." Choices: (a) tests draw freely from all eligible questions, no per-type quota;
(b) cloze and matching are all-or-nothing; (c) only the mixed tests are offered, the choice-only tests are retired from
the demo.

**Context (VERIFIED in code).** Section tests use `blueprint/1` and the full test `blueprint/3`; both allow only single
choice, multiple choice and true/false groups. Numeric questions are `question/2` (scored by `practice-binary-v2`),
cloze and matching `question/3` (`practice-binary-v3`), and they reach students only through their own one-section
practices (`blueprint/2`, `blueprint/4`). The database binds each blueprint version to one question schema version
and each question schema version to one scoring policy (`db/migrations/031_cloze_matching.sql`, lines 295–324). The
student contracts of `/api/v1` and `/api/v3` carry only choice slots. The React app already renders numeric, cloze
and matching answers (`apps/candidate-web/src/attempt/Interactions.tsx`), and `practice-binary-v3` already marks all
six types as 0 or 1 per question.

**Decision (proposed).** Add new versions beside the old ones; change no existing contract.

1. `blueprint/5` (one section test) and `blueprint/6` (full test: 40/20/40, same clocks and navigation) allow all six
   types and may select `question/1`, `question/2` and `question/3` versions in one attempt.
2. Scoring policy `practice-binary-v4`: each question is worth 1 point and is marked with the existing rule of its type
   (a cloze or matching question needs every blank or row right). Results keep correct counts per section and in total.
3. Migration `035` (additive): allows the new blueprints, mixed question versions under `practice-binary-v4`, and their
   attempts; existing rows and attempts keep their rules.
4. Student routes `/api/v5` for the mixed tests, reusing the existing slot, answer and review shapes of the three
   types; `/api/v1`–`/api/v4` stay unchanged. OpenAPI documents are regenerated.
5. Assembly: selects from all eligible types; a passage with typed or drag-and-drop questions becomes usable.
6. The local demo offers the mixed tests instead of the choice-only ones once the browser check passes on a copy of the
   retained Bank; the old blueprints stay in the database for history.

**Alternatives.** Changing `blueprint/1` and `blueprint/3` in place is rejected: it breaks frozen contracts and the
records of existing attempts. Keeping separate typed practices does not meet the owner's request.

**Open choices for the owner.** (a) Whether a test has a fixed number of typed and drag-and-drop questions per section
or simply draws from all eligible questions (HUST publishes no ratio: ASSUMPTION). (b) Whether all-or-nothing marking
of cloze and matching is right. (c) Whether to keep a choice-only test beside the mixed one.

**Impact.** Contracts package (new schemas, routes, OpenAPI), one migration, assembly, scoring, HTTP handlers, demo
seeding, the React test screens, and new integration and browser tests. Rough size: several focused commits; the
public site changes only at the owner's next release.

**Implementation note (2026-11-29, Claude Code; same outcome, simpler means).** Section tests reuse the existing
`blueprint/4` protocol (`/api/v4`), whose contracts already allowed all six types; migration 035 only lets it select
`question/1` and `question/2` versions as well. The full test is `blueprint/5` on `/api/v5` (migration 036) rather
than `blueprint/6`. No new scoring policy was needed: `practice-binary-v3` already marks every type 0 or 1 by its own rule,
and grading uses it for any v3 form whose slots carry v1, v2 or v3 labels. The separate cloze/matching practice is no
longer seeded, because it would share the `/api/v4` catalog with the section tests. OpenAPI documents cover only the
v1 routes, as for v3 and v4, so none was regenerated. Commits `d1adfa6`, `058d914`, `2f7e56c`.
Known limit (VERIFIED on a copy of the retained Bank): the full test draws from one taxonomy, and the combined
simulation taxonomy holds no typed or drag-and-drop question yet, so the real full test is still all choice until such
questions are filed there; the real Math section test already mixes them.

## Question type mix and section re-filing — 2026-11-29

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-29.
Evidence: the owner asked (in Vietnamese) to reorganise the question bank because some questions are in the wrong
section, and to configure AI question generation for a sensible ratio of four-option choice, Đúng/Sai, drag-and-drop,
text entry and similar types.

1. **Re-filing.** The 20 Reading questions of the batches `SRC-MATH-261125-B-P1` and `-C-P1` that were saved as Math are
   published again in Reading (new ids `READ-S261125B-*` and `READ-S261125C-*`; content, keys and passages unchanged)
   and the Math versions are withheld. The question-move command cannot move passage questions, so they were imported
   through the inbox.
2. **Type mix.** The AI studio asks for a fixed share per subject (default) or choice types only
   ([guide](../guides/ADMIN_PAGE.md#question-types-and-sections)). The shares are the implementer's choice, informed by
   Bank stock; HUST publishes none (ASSUMPTION). This replaces the 2026-11-24 studio limit to the three choice types.
3. **Not decided.** The student tests still deliver only choice and Đúng/Sai (decision of 2026-11-21). Delivering typed
   and drag-and-drop answers inside the section and full tests needs new contracts and a separate owner approval.

## AI studio: chat writer and reviewer agents on the admin page — 2026-11-24

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-24.
Evidence: the owner asked that the admin "could choose model AI agent and even prompt, send images/files if needed
(almost like a AI chat, but just for question generate)", with a setup "totally complete that don't need to worry about
error code stuff", that the "model even now could help admin auto check&approve ques", "no more manual ChatGPT Web
Project", that Reading and Science "don't stand in separate question like math", and that generation be based on
"exist ques in bank, online research". Asked in the same conversation, the owner chose: auto-publish as a switch per
chat (off by default); the reviewer is a different agent from the writer by default; the writer may see any Bank
question, corpus included.

1. **AI studio.** The local admin page has a chat (`src/local/admin/ai-studio.mjs`, `AiStudio.tsx`) with a writer and a
   reviewer chosen from the agents installed and signed in on the owner's computer (Claude Code, Codex, Antigravity;
   OpenAI with a key), each with its model and effort. Attachments (pictures, PDF, text) reach the agent. Web search is
   the agent's own tool. The public site has no studio.
2. **Automatic repair.** Ids, batch id and fixed fields are set by the platform; validator, student-type and Bank dry-run
   problems go back to the writer automatically, at most 3 rounds; questions that still fail are dropped and listed.
3. **AI review and approval.** A second agent solves each question blind and returns PASS, FIX or REJECT. Only a batch in
   which every remaining question passed is published by the **Auto-publish** switch; with the switch off (the default)
   the owner presses **Publish**. For chats with the switch on, this owner decision replaces the rule that AI output
   needs a human approval before students see it; validation still applies to every question, and the owner can
   withhold any question afterwards. Publication is limited to the batch's own versions, whole passages only, and a
   version with an open exact twin is never published by the studio.
4. **Bank examples.** Matching APPROVED questions of the subject (Math single questions; Reading and Science whole
   passages with all their questions) are sent to the writer's provider as style examples, under the owner's corpus
   attestation of 2026-11-11.
5. **Passage sizes follow the real test.** CREATE writes Reading passages of 10 questions (5 when asked) and Science
   scenarios of 5, replacing "exactly 2 questions per passage" (HUST 2026 Đợt 1 in the corpus: Reading 2 texts × 10,
   Science 8 texts × about 5). Guide: [admin page](../guides/ADMIN_PAGE.md#ai-studio).

## Question ids, identical images, three states, AI writers and the view-only public admin — 2026-11-24

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-24.
Evidence: the owner asked that "Questions/Images of ques need ID so I could find it on admin panel", "Prevent Duplicate
images of ques" (clarified: "100% the same, look-alike may be they just slightly change a small detail but make very
different questions"), "Only need 3 grade of state: APPROVED, DRAFT, QUARANTINED; QUARANTINED can't go up straight into
APPROVED -> need go to DRAFT first", "connect AI Gen Func with code agent like codex, agy, claude code", and that the
admin account "could enter in live url, but only can view FULL question but CAN NOT modify them, import/publish ques,
AI gen func". Chosen in the same conversation: the live site uses the same AdminBao password; deploy after the checks.

1. **Ids.** Every question shows an id in the admin list and detail: its exchange id when it was imported
   (`MATH-S261122A-000031`), otherwise `Q-` and the first 8 hex digits of its question id. Every image shows its
   library code (`IMG-GEO-000123`) as a caption and in the detail. Both are searchable. Display only; no stored change.
2. **Identical images are one image.** Registration reuses the library asset whose decoded pixels are exactly the same
   (another file of the same picture: other compression, format or an alpha channel), besides byte-identical files. A
   picture that differs in a single pixel stays a separate image. This replaces the earlier byte-only rule.
3. **Three states for the owner.** The admin page shows DRAFT (the Bank's DRAFT and IN_REVIEW), APPROVED and
   QUARANTINED (with REJECTED and RETIRED, none present). **Back to draft** returns a QUARANTINED question to the Bank's
   IN_REVIEW, not served; a separate **Publish** approves it with the usual checks. The Bank's workflow enum is unchanged.
4. **AI writers on the owner's computer.** The AI questions tab runs Codex (`codex exec`, read-only sandbox), Claude
   Code (`claude -p`, no tools) or Antigravity (`agy --print`) when installed and signed in, using the owner's
   subscriptions, in an empty temporary directory and without a shell. OpenAI with `OPENAI_API_KEY` remains an option.
   The output goes to the inbox for the normal check, import and owner publication.
5. **View-only admin on the public site.** `/student/?page=admin` signs AdminBao in over https (Secure cookie; wrong
   passwords lock one address after 5, and all sign-ins after 50 in 15 minutes) and shows the Bank the server serves,
   with keys and explanations. Every route that imports, publishes, changes or generates answers 404 there.
   Guide: [admin page](../guides/ADMIN_PAGE.md).

## Clear math, figures from ChatGPT, and single-question changes — 2026-11-23

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-23.
Evidence: the owner asked to "make math look more clearly, like A' ... or the angle symbol", that the "Admin could
change status or section of the questions", and to "modify ChatGPT Web Project to also crop/generate image if needed,
need true form of questions, recently I upload >100 math ques and get rejected a lot". The rejections on record were all
`ASSET_REQUIRED`: 16 figures held back 6 files (about 60 questions).

1. **Formulas use KaTeX's own HTML and fonts** (MathML kept for screen readers) instead of the browser's MathML fonts.
   Display-only clean-ups: a bare `\prime` after a symbol is drawn as a superscript prime, `\vec` over two or more
   letters gets a full-width arrow, and a point name with primes written outside `$...$` is typeset as a formula.
   Stored content is unchanged.
2. **Figures arrive as files.** ChatGPT crops each figure from the owner's pages (TRANSCRIBE) or draws it (CREATE) with
   its Python tool and offers it as `<question id>_<request id>.png`. The inbox registers a matching file in the image
   library under the answer's own source (so a transcription's figure carries the same corpus rights) and replaces the
   `image_request` block; a missing figure still rejects its file, now with a `FIGURES` request for ChatGPT.
3. **The admin changes one question at a time**: publish a draft, withhold (quarantine) with a reason, restore a
   withheld question, or move a question to another section as a new version in the same taxonomy version. Each change
   is a dry run, then a typed confirmation phrase; the Bank is backed up first and every approval repeats the owner
   publication checks. A later owner-made version of an exchange-imported question is publishable like the original.
   Follow-up the same day: corpus questions move too ("Yes they should. ah and no duplicate questions"). A question whose
   taxonomy lacks the section moves to the real-content taxonomy version serving the most questions there (never into
   or out of the practice pool), and a move is refused when an identical question is already in the target section.
   Guide: [admin page](../guides/ADMIN_PAGE.md#changing-one-question).

## Admin account and local admin page — 2026-11-22

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-22.
Evidence: the owner asked "Add Admin account (for now, this is only account need to log in): user: AdminBao ... admin
could see ALL questions - full bank; admin can also add/approve .json answer files if they are in localhost; Ai Gen
questions function (need API key, if not tell admin how to use ChatGPT Web Project)", then chose "Localhost only",
"OpenAI" and "Remove them from the UI" for the A/B and staff accounts.

1. **One account, local only.** `AdminBao` signs in to `/student/?page=admin` on the loopback demo. The public demo keeps
   the 2026-11-18 rule: no staff or admin path exists there. The password is the owner's choice, stored as a hash.
2. **Students start as guests locally too.** The local student app shows only **Bắt đầu luyện tập**; the synthetic
   Student A/B buttons and the old staff workspace are no longer shown, and `/` redirects to `/student/`. The synthetic
   actors and their API login stay for the automated suites and the owner commands, which sign in through the API.
3. **Full Bank view.** The admin sees every version in every state with keys and explanations.
4. **Import and approval through the owner commands.** The page runs `questions:inbox` and
   `bank:owner-publish --taxonomy-version <practice pool>` on the retained Bank with their confirmation phrases. Pressing
   **Publish** is the owner's approval, as running the confirmed command in a terminal was.
5. **AI questions with the owner's OpenAI key.** With `OPENAI_API_KEY` set, the page asks OpenAI for one CREATE batch and
   saves it into the inbox. This is the owner's explicit choice of a paid API for this feature; it does not lift the
   no-paid-API rule for agents. AI output is validated and imported only as DRAFTs; publication stays the owner's
   action. Without a key the page explains the ChatGPT Project route. Guide: [admin page](../guides/ADMIN_PAGE.md).

## Transcribed questions in the practice pool — 2026-11-22

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-22.
Evidence: the owner asked for ChatGPT Projects with a mode that turns their pictures and PDFs into question files; when
asked whether transcribed questions should join the real 40/20/40 test or stay separate, answered "keep them separate,
change the inbox."

1. **Same separate pool.** Transcriptions go through `npm run questions:inbox` into the practice pool of 2026-11-20 and
   never feed the full simulation or the standard section tests.
2. **Truthful provenance.** The inbox treats a file whose `batch_id` starts with `SRC-` as a transcription: its source is
   titled "Corpus transcription <folder>/<file>", origin `EXTERNAL`, with a `LICENSED` display rights record citing the
   owner's 2026-11-11 corpus attestation. The "original work" `OWNED` record of 2026-11-20 is never applied to it. Other
   files keep the 2026-11-20 behaviour. The owner attests that transcribed material is covered by the corpus permission.
3. **Keys.** Source keys are authoritative (2026-11-09). Keys ChatGPT solved are tagged and reviewed by the owner before
   publication, as for every AI-written key. Guide: [ChatGPT Projects](../guides/chatgpt-projects/README.md).

## Real-length section tests; three tests plus the full test — 2026-11-21

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-21.
Evidence: "just 3 test seperate test gate Math, Reading and Science and can choose Full test 40/20/40; students have more
space to reading questions"; answers "Real exams length" and "remove, just only 3 gate"; after being told this changes the
approved 4/2/4 catalog rule in the database, chose "Do the migration now".

1. **Section tests at the real length.** The single-section practice of the demo becomes Math 40 questions in 60 minutes,
   Reading 20 in 30 and Science 40 in 60, the same counts and times as the sections of the full test
   (`FULL_SIMULATION_SECTIONS`). The short 4/2/4 sets are no longer offered by the demo launcher.
2. **Contract change.** The frozen MVP rule (catalog and personal allocation accept only 4/2/4) stays as it is. Migration
   `034_section_tests.sql` adds a separate profile, recognised by `tsa.section_test_config`: one section with the real
   count and time, section id `<section>-section-test`, no quotas. The student catalog pages and
   `tsa.assembly_commit_personal` accept it in addition to the frozen rule. The server mirror is `parseSectionTestConfig`
   (`src/modules/assembly/practice-profiles.mjs`); a Reading section test is not treated as a Reading experiment request.
3. **Migration impact.** The demo applies the migration to its disposable copy at every start, so the public server needs
   only a code release. The private Bank (`.local/track-b`) receives it at the next owner command that migrates, after
   that command's backup. The migration only replaces three function bodies and adds one function; no table or row changes.
4. **Student app.** The page offers only the three section tests and the full test. Numeric and cloze/matching practice are
   not linked any more (the server still creates them; their old links open the section tests). The ChatGPT practice pool
   of 2026-11-20 is unchanged: a pool section with 40 (Reading 20) published questions would add its own "luyện thêm" test.
5. **Reading space.** During a test the question grid can be hidden on wide screens, the question area is wider, and a
   passage sits beside its question from 1024 px when the grid is hidden.

## ChatGPT practice pool and question inbox — 2026-11-20

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-20.
Evidence: the owner asked how to generate questions in three ChatGPT web Projects (Math, Reading, Science) and "just copy
paste into true folder and this web program could auto update the question", then answered "yes build the inbox command,
separate practice pool."

1. **Separate pool.** ChatGPT-written originals go into their own taxonomy version ("TSA practice pool - ChatGPT originals
   v1"). The demo offers them only as extra section, numeric and cloze/matching practice named "— câu hỏi luyện thêm".
   They never feed the full simulation or the standard practice ("Synthetic items are never substituted" of 2026-11-18 stays).
2. **Rights.** Each pasted file is registered as its own source version, origin `OWNED`, with an `OWNED` display rights
   record stating that it is an original written for the owner with ChatGPT. The 2026-11-11 corpus attestation is never
   applied to these sources. `bank:owner-publish` accepts "Practice original" sources alongside corpus sources.
3. **Review stays manual.** The inbox imports DRAFTs only. Publication remains the owner's confirmed action after review
   of every key, as required for AI-written questions on 2026-11-18. Guide: [ChatGPT question inbox](../guides/CHATGPT_QUESTION_INBOX.md).

## Source credit and one local start command — 2026-11-19

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-19.
Evidence: the owner first proposed "from online questions, questions don't have copyright", then, after being
told that line asserts a legal claim, chose "switch to safer non-profit wording".

1. **Source credit.** The student-visible `DEMO_UNI_SOURCE_CREDIT` is "Questions collected from public online
   sources, used non-profit." It makes no copyright or permission claim beyond the 2026-11-11 non-profit
   corpus attestation. It closes the credit exclusion recorded on 2026-11-16.
2. **One local start command.** `npm start` builds the React student app and runs `demo:uni` with this credit
   as its default; an exported `DEMO_UNI_SOURCE_CREDIT` overrides it. `demo:uni` itself still refuses to start
   without the variable, and the public server keeps its own value in `/etc/tsa/demo.env`, which this entry
   does not change.

## Science from captures, twins keep one, all usable questions — 2026-11-19

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-19.
Evidence: "fill all Science from the captures. if it's twin, keep only 1."; "solve Math&Reading twin also, just keep 1.
analyze all questions, could add all to the bank, 40/20/40 test gonna work as I remember >100 questions of each field."

1. **Science** is filled wholly from the owner's three HTML capture folders; the 16 PDF-derived Science pool items are dropped.
2. **Twins keep one.** Where two questions have identical content, the pair is confirmed as one equivalence group
   (`bank:owner-publish --keep-one-of-twins`): both immutable versions stay in the Bank, but no attempt can contain both.
   This applies to the Math and Reading copies made for the combined taxonomy and to any capture twin.
3. **All usable questions** are added to the combined taxonomy, not a 40/20/40 subset, so more than one test can be assembled
   without repeats. Held back, with reasons in the private selection record: Math items excluded by an audit or correction,
   with a key disagreement or a human-review flag, with TeX the exchange format cannot represent, or with images; Science
   passages that need more than two distinct images, depend on a figure that the capture lacks, or have unkeyed pages.
4. Keys of captured Science questions are the page's own revealed keys (corpus keys remain authoritative, 2026-11-09); no explanations exist,
   so the placeholder explanation is used until the owner supplies better.

## Public demo launch and real full simulation — 2026-11-18

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-18.
Evidence: "Wanna completed demo and ready to public on live url in 24th November 26"; "we gonna need
enrich our ques bank. an complete 40/20/40 test is esential."; selected answers "Guests, staff off",
"Both" (Science source), "New combined taxonomy", "1 complete test"; "my cousin has VPS … He tell this
evening he gonna give me access." Plan: [public demo launch](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261118-1305-public-demo-launch/plan.md).

1. **Public visitors** sign in as one-click synthetic guests (one guest per browser, no personal data).
   The staff workspace is not reachable on the public URL; staff work stays on the owner's machine.
2. **Real full simulation is required** (supersedes [no full simulation — 2026-11-11](#university-demo-scope-no-full-simulation--2026-11-11)):
   at least one complete 40 Math / 20 Reading / 40 Science test without repeated questions, from
   published real content only. Synthetic items are never substituted.
3. **Combined taxonomy.** Register one new taxonomy version covering Math, Reading and Science and import
   the simulation pool into it as new DRAFT questions. Existing questions, versions and taxonomy versions
   stay unchanged. No database rule change is authorized.
4. **Science enrichment.** Owner-supplied Science files are imported first; any remaining gap is filled
   with original AI-written Science passages and questions produced through existing subscriptions (no
   paid API). Every AI-written question needs validation and the owner's individual approval before
   publication. Publication of any question remains the owner's action.
5. **Hosting.** A VPS provided by the owner's relative (access expected 2026-11-18 evening). Deployment
   to that server of the student-only public mode, with published items only, is authorized for the demo
   period. Existing services on that server must not be disturbed. Pushing to the Git remote is not
   authorized by this entry; the domain is still open.

## Question correction, portable format and image library — 2026-11-16

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-16.
Evidence: the owner's brief to act as lead architect and engineer for the question bank, asking to
repair the five Math questions flagged by the 2026-11-15 audit "rather than automatically
quarantine them", to define one versioned question format, to build a reusable image library, a
portable AI-generation package and a blind answer-verification workflow, and to fix the misleading
"resumed" notice. Source attribution, licensing and `DEMO_UNI_SOURCE_CREDIT` were explicitly excluded.

1. **Corrections of published questions.** Corrections never edit a version. A corrected version is
   created through the author route and approved on the owner connection with every publication check
   (`npm run bank:correct`); a version that cannot be repaired confidently is quarantined with the
   reason `NEEDS_MANUAL_REVIEW`. This authorizes the five named items and the one duplicate pair only.
2. **Verification-derived corrections are not authorized.** The owner asked that answers not be changed
   silently from model output. Items disputed by the blind verification pass are recorded in the private
   audit artifacts and need an explicit owner confirmation before they are applied.
3. **Exchange format and importer.** `tsa-question/1` maps onto question/1, /2 and /3. Imports create
   DRAFTs only; they never submit, review, approve or publish, and never create or change sources or rights.
4. **Image library.** Additive registry over the existing asset versions; assets are never deleted.

Details and evidence: [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261116-0242-question-bank-architecture.md).

## Math cloze and matching intake — 2026-11-11

Approval identity: human project owner in this Codex conversation, Asia/Bangkok, 2026-11-11.
Evidence: “Ok start with Cloze/matching ques. no need subagents, I am currently test usage
single-agent vs lead-subagents.” This accepts implementation of the previously proposed Math
intake, owner publication support and university demo practice for the 25 deferred captures.

The current Codex session is the sole implementer. Reuse question/3, blueprint/4, practice-binary-v3
and /api/v4; add a separate private Math factory/4 profile while preserving the Reading profile.
Inspect all 25 captures, import only complete explicitly keyed questions as unpublished DRAFTs after
a backup, and record overlapping source or image blockers. Preserve visible matching choices; when
choices are missing, apply the [captured-correct-text adaptation policy](#cp4-derived-matching-drafts--2026-11-09), with explicit
bounded reuse and owner review. Symbolic cloze keys are transcribed into declared keyboard notation;
the existing exact-text comparison remains unchanged and makes no algebraic-equivalence claim.
No retained question approval, publication, commit, delegation or paid provider call is authorized.
Implementation and actual verification are tracked in the [Math plan](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261111-2045-math-cloze-matching/plan.md).

## University demo scope: no full simulation — 2026-11-11

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-11.
Evidence: “Section and topic practice enough...”, answering the question whether to unify the Reading,
Math and Science taxonomy versions so a full 100-question simulation could be offered.

For the university demo, section practice and topic practice are sufficient. The full simulation is not
required, and no shared taxonomy or re-import of the published Reading items is authorized. The
full-simulation code stays in place and still runs against synthetic rehearsal stock. Revisit only if the
owner later asks for a real full simulation.

## Corpus permission attestation and owner publication — 2026-11-11

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-11.
Evidence: “I don't wanna show my personal email, that's my right, right? I will take responsibility
of this. Just keep in mind that it is allowed, then process.” This followed the CP6 finding that no
item can reach students because the retained workspace has no approval path and the corpus sources
have no rights record.

1. **Corpus rights: owner attestation.** The owner attests that the source of `TSA_Example_Questions/`
   permits non-profit use, and accepts responsibility for that statement. The owner keeps the written
   evidence privately and declines to disclose the grantor's contact details; agents must not ask for
   them or store them. This replaces item 2's REQUIRES_VERIFICATION status with
   **OWNER_ATTESTED** for this demo. Rights records cite this entry, not a document. The conditions of
   item 2 below (non-profit, source credit, no HUST affiliation claim) still apply.
2. **Owner publication path (CP7).** The owner authorizes building an owner-only approve-and-publish
   path for the retained Bank, recording the attested rights on corpus source versions, and importing
   the verified Math and cloze/matching DRAFTs into the retained Bank after a backup. Agents build and
   test the tools on disposable databases. Agents never approve items: approval stays an explicit owner
   action. Existing gates (content validation, delivery checks, rights, equivalence, author ≠ approver)
   are unchanged.

## CP4 derived matching DRAFTs — 2026-11-09

Approval identity: human project owner in this Codex conversation, Asia/Bangkok.
Evidence: “ok approve. resume cp4”, followed by the explicit policy selection:
“Derive targets from explicitly captured correct texts; retain as DRAFTs for owner review”.
Scope: resume the [CP4 card](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261108-1553-codex-autonomous-demo/cp4-cloze-matching.md),
using only explicitly captured correct texts to derive missing matching target choices.
Mark the derived pool as an adaptation requiring owner review; do not claim fidelity to the
uncaptured original pool or invent distractors, answers or accepted variants. Use an explicit
bounded reuse rule that allows the captured key, without asserting an original source rule.
All imports remain private DRAFTs. Approval, publication and rights gates remain unchanged.
The owner subsequently selected “Import the 78 keyed DRAFTs; keep 22 deferred”. This
authorizes partially keyed passage groups: preserve the ten shared passages, import only
explicitly keyed captures, and report the 22 true/false captures without inferred keys.
The owner also approved the previously proposed four-file documentation commit; subsequent
implementation commits still require a concrete grouping plan and the owner's `ok`.
Initial blocker evidence: [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261109-1958-cp4.md).

## CP3b revised Math ingestion authority — 2026-11-09

Approval identity: human project owner in this Codex conversation, Asia/Bangkok.
Evidence: “I approve the 2026-11-09 revision in cp3-corpus-ingestion.md, including the additive Math import path.”
The owner also requires 20-item resumable batches, a clean quota stop/report, and reuse of
CP3a corpus profile/verifier patterns. Scope is the revised CP3 card under the leader prompt;
source keys, private DRAFT state and existing approval/publication gates remain unchanged.
The initial [blocker report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261109-1636-cp3b.md) identified the shared
v3 parser/builder outside the earlier allowlist. The owner subsequently replied “Yes, approved”,
expanded the card to the existing import pipeline and added the leader prompt's unlisted-files rule.
The owner expressly directed committing those two edits with the implementation and continuing
CP3b to its exit criteria. This authorizes additive shared parser/builder, namespace, admission,
preparation, verification and regression changes while preserving Reading behavior and tests.
The eighty-item selection is verified in a backed-up disposable database; this is not retained-bank
activation or permission to approve/publish content.

## CP3a retained import — 2026-11-09

Approval identity: human project owner in this Codex conversation, Asia/Bangkok.
Evidence: the owner requested import of the 100 verified CP3a Reading DRAFTs into the
retained database used by `npm run dev:track-b`, a backup before changes, a local commit
including the pending card/decision edits, and startup of the staff workspace.
Scope: `.local/track-b`; private operational artifacts and fresh, per-bundle activation
configurations under `data/corpus-ingest/cp3a-2026-11-09/retained-2026-11-09/`.
The operator pins each exact activation and canonical configuration path there before
coordinator admission; disposable verification pins are not reused. Register the additive
Reading taxonomy as needed and use the registered author account, separate from reviewers.
Source keys remain authoritative under the 2026-11-07 direction, item 6. Omit all blind-solve
answers, disagreements, ambiguity and evidence flags from the retained import review context.
Keep source captures and the prior verification evidence unchanged. All 100 items stay DRAFT;
no approval, publication or rights grant is authorized. The requested dev server remains
running for owner review at session end. No network, paid API or remote Git operation.
Execution, backup path and retained activation evidence: [import report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261109-1615-cp3a-import.md).

## CP3a corpus transport compatibility — 2026-11-09

Approval identity: human project owner in this Codex conversation, Asia/Bangkok.
Evidence: after the [provenance blocker](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261109-1342-cp3a.md),
the owner directed: “BRO! I gave u full permission. finish CP3a at any cost!”
This authorizes the additive corpus Reading transport, parser/builder/coordinator compatibility,
focused tests and disposable local verification needed for the approved 100-DRAFT target.
Existing manual AI transport remains compatible. Source captures remain read-only; no missing
keys are inferred. Publication, content approval, network, paid APIs and remote Git remain excluded.
Implementation design: separate `corpus-reading-draft/1` within private `factory-package/3`,
with `CORPUS_IMPORTED` source authorship, `DETERMINISTIC_CORPUS_EXTRACTION` run kind and
`IMPORTED` question/provenance origin. The raw evidence remains bound and reconstructed.
Corpus cognition is provisional M1, explicitly flagged for owner classification; no fabricated
4/3/3 quota, distractor rationales or source explanation is asserted. Existing AI quota stays strict.
Verification requires 100 DRAFTs in ten stimulus groups, no reviews/rights/eligibility, exact
replay, blind triage, privacy/content checks, unchanged source hashes and ten private samples.
The database is disposable and removed after verification; retained private packages and receipts
allow a later separately authorized import. Owner approval/publication remains a later gate.

## University-demo product direction — 2026-11-07

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-11-07.
The owner directed AI agents to record these decisions. Planning context:
[readiness review](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/review-261107-2114-tsa-product-readiness-gap.md).
These decisions set direction only. They do not implement anything, and the frozen contracts stay
as they are until versioned additions are reviewed.

1. **Target.** The target is a university project demo. The architecture must stay able to grow
   into a full product, so the existing boundaries remain: versioned contracts, the Bank as the
   only content source, and no live AI during exam creation, delivery or grading. Hosting and
   production auth are optional for the demo.
2. **Corpus rights (owner-asserted).** The owner states that the source of `TSA_Example_Questions/`
   allows use for non-profit purposes. Status: **REQUIRES_VERIFICATION**. The grantor identity,
   date, channel and written evidence have not yet been recorded. Before any corpus-derived item is
   published, private evidence must be stored and referenced here. Conditions: the site stays
   non-profit (no ads, no paid tier), it credits the source, and it makes no HUST affiliation
   claim. The owner will also supply cropped Science-section items. Those items need the same
   rights record.
3. **Review capacity.** The owner is the single human approver, assisted by AI agents. Student
   helpers are optional. The existing invariant stays: an author never approves their own version
   (QUESTION_SCHEMA workflow). Corpus items are authored by a source-import account and AI drafts
   by an AI-drafter account, and the owner approves both. This amends the MVP_SCOPE requirement for
   "two different humans" for this demo only. AI checks such as an independent blind solve are
   triage evidence and are never approval.
4. **Score display.** Show the number of correct answers per section and in total, using the
   existing binary practice scoring. It is labelled unofficial practice. A different scoring model
   may come later as a new versioned scoring policy.
5. **Full simulation timing.** Each section has its own timer (60/30/60 minutes, 40/20/40
   questions), and students may go back to earlier sections. Selected reconciliation: a
   server-authoritative per-section time budget that runs only while that section is open
   ("chess clock"). Returning to a section resumes its remaining budget. A section whose budget is
   exhausted becomes read-only, and the attempt ends when every budget is exhausted or the student
   submits. This is a product choice, not a claim about official HUST rules. It needs a versioned
   multi-section attempt design with review before implementation.

6. **Corpus keys are authoritative (2026-11-09).** The owner states that the source keys are
   correct and that some item formats are simply hard for AI to read. AI blind-solve disagreements
   do not create doubt, flags or exclusions for corpus items. Keep the source key. For image items,
   blind solves serve only to detect transcription misreads against the image. The owner's
   approval remains the human gate.

## Track B modernization local execution authority — 2026-11-06

Approval identity: human project owner in this Codex conversation, Asia/Bangkok. Durable evidence: the owner supplied the full Track B Development & UX/UI Modernization mission and then replied “full permission. work non-stop.” Scope covers local compatible backend/frontend implementation, dependency use, disposable database verification and bounded supported delegation. It excludes force-push, merge, publication/deployment, production databases, unrelated deletion, history rewrites, paid external services and silent breaking contracts. [Execution contract](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261106-1019-track-b-modernization/plan.md).

This authorizes additive topic-practice interfaces alongside existing APIs; existing attempt ownership, eligibility, grading, disclosure and immutable taxonomy/history remain stable. It does not grant content rights, qualified human approval or official HUST affiliation. Existing independent-section architecture remains authoritative; entry cards must describe actual configured offerings rather than imply a combined official examination.

## RECOVERY-028 owner authorization to resume local engineering — 2026-11-05

Approval identity: human project owner in this Codex conversation. Evidence: the
owner replied **“full permission. work non-stop.”** directly after the blocked
recovery report identified the three concrete reviewed engineering proposals.
Recorded November 5, 2026, Asia/Bangkok. This changes the earlier unanswered
engineering disposition; historical PROPOSED/pending records below describe their
earlier state, not the current local implementation authority.

Scope: autonomous zero-cost local implementation and verification of the reviewed
manual DRAFT transport, media delivery and Factory planner proposals. Root selects
manual transport first and the proposal's storage-compatible Bank EXTERNAL import
classification: it records transport across the Factory/Bank boundary, while
immutable evidence records actual AI authorship and unverified rights. It is not
an assertion of third-party authorship, ownership or publication permission.

The approved design revisions are:

- [Manual transport](RECOVERY_MANUAL_TRANSPORT_PROPOSAL_2026_11_04.md),
  SHA256 `e3568eaaa881fb96d147672a4807db82cb3bc68476d09ca97f64f69407cd5f0a`.
- [Media delivery](RECOVERY_MEDIA_DELIVERY_PROPOSAL_2026_11_02.md),
  SHA256 `c5037fe2fa535364ef16e5edf4a4358bbc7d9a196c0fb07f4a2ae9126b3e6d9b`.
- [Factory planner](RECOVERY_FACTORY_PLANNER_PROPOSAL_2026_11_02.md),
  SHA256 `926dad0105c8618ec9cc09ac6f94fb100d10d941e416a9fc6f4cbf29c43e7f55`.

Do not edit those reviewed proposal bytes to manufacture a new approved revision.
Implementation records and follow-up decisions belong in the current task/plan.
Manual intake is private DRAFT only, disabled by default, using one explicit
registered mapping and a separately pinned immutable activation snapshot. Snapshot
hash/scope must be recorded before actual activation; general permission alone is
not a supplied activation file or a human content decision.

Human scientific/content/rights/accessibility review, lawful publication,
production deployment, paid LLM API use, and original-repository commit/push/merge
are outside this local engineering authorization. Their actual evidence and gates
remain required. [Execution plan](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261105-2120-recovery028-manual-draft-transport/plan.md).

## RECOVERY-028 private activation proposal — 2026-11-05

Status: PROPOSED, not activated. Local engineering is authorized and implemented;
this entry requests the concrete target registration and snapshot required by the
accepted design. A backed-up read-only inspection of the retained local Bank found
one Math taxonomy, zero Reading taxonomies, and the existing synthetic AUTHOR.
No taxonomy/user or original draft was changed by inspection.

The [exact proposed taxonomy](reading-manual-taxonomy-proposal-2026-11-05.json)
registers one Reading domain and its READING_REASONING skill, with fresh registered
IDs and no users. Its definition hash is
`sha256:ea797c6a47598412c9b3dfc5da0da1cbdb5244dfad60274d803a05b117d05616`,
computed over the canonical definition excluding the definitionHash field.
Version ID: `12cb164d-ca9d-47cc-b881-0cbf450bffad`.

The exact private proposed package/mapping/activation receipt lives under
`.local/question-factory/heat-island-transport-proposal-2026-11-05/` (owner-only).
It contains the existing ten final drafts and original bound critic/source
evidence. This is a truthful unregistered proposal, not a successful Bank import.

- Manifest hash: `sha256:c8df8d2ef03594e2b5f107283d3bd89e3f3f56f781e9a807f67fc567ca9d4cfb`.
- Mapping hash: `sha256:a4a4e37e5f1f61185940a1c7d4a6066b431b708a65a7bdfbb16600e0a36576ff`.
- Activation hash: `sha256:e339008d472787c578d9d36f3cb29c539bdc830e61103b4d70ee0c6658a11b49`.
- Configuration scope hash: `sha256:e17710c8847ffc54bfceeda4d6b78866d167faebbc558783828002e62c9ea9e7`.
- Fixed configuration location:
  `.local/manual-import/reading-v4-2026-11-05/`; no active configuration installed.
- Activation expires November 9, 2026, 18:00 UTC+7. Expiry needs a newly approved
  snapshot, never an automatic time extension.

Requested local action: after a fresh backup, register only this exact taxonomy,
install the exact approved mapping/snapshot at the pinned private location,
authenticate the existing synthetic author and import the ten-question unit as
DRAFT; verify exact replay/zero eligibility and then stop/retire the coordinator.
No new users, human rights/content approval, publication or paid API is included.
Approval identity/date/evidence for this specific snapshot: ABSENT. Its pending
state does not revoke authorization to continue other reviewed local engineering.

## RECOVERY-019 concrete manual-only DRAFT transport — 2026-11-04

[Reviewed proposal](RECOVERY_MANUAL_TRANSPORT_PROPOSAL_2026_11_04.md), final
SHAe3568eaaa881fb96d147672a4807db82cb3bc68476d09ca97f64f69407cd5f0a,
[four actual design findings/corrections](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/RECOVERY_MANUAL_TRANSPORT_DESIGN_2026_11_04.md).
Preparation complete, PROPOSED only. Strict manual v3/private DRAFT/mapping/raw
evidence and local activation/stopdrain semantics require owner disposition,
including the explicit Bank EXTERNAL import-classification interpretation.
No parser/runtime/DB/grant implementation, actualimport or newapproval inferred.
Separate media/planner and human/production gates remain independent.

Root requested a specific asynchronous owner disposition of this final reviewed
manual-only local design on2026-11-04. No answer is recorded; a preselected UI
option or elapsed time is not approval. Earlier media/planner questions are not
resent. Pending implementation must not start from general continuation alone.

## RECOVERY-018 existing internal draft revision — 2026-11-04

Current automatic continuation selects revision of the same ten drafts under the
recorded INT003 internal AI-authored source/manual-chat authority. Source and
historical evidence remain unchanged; no new source/capture/provider/publication
scope. [Actual revision, two fresh blind AI critiques and metadata checks](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/RECOVERY_MANUAL_DRAFT_REVISION_2026_11_04.md)
do not provide human approval, calibrated cognition, scientific/rights verification
or adoption of the manual transport proposal. DRAFT/human0/Bank0/API0, null usage,
internal-only permission and BLOCKED_CONTRACT remain. No architecture change.

## RECOVERY-015–017 continued existing-contract repairs — 2026-11-04

Owner requests automatic continuous work. Root repairs reproduced SDK ordering/
confirmed-denial cache races and wires existing offline tests into the existing
workflow. Actual independent reviews and scoped evidence are in current backlog
cards; no server/schema/grant/auth-policy or new architecture choice. Final client
20/B049/student45/Chrome78 and offline77/checker6 local results do not supply
qualified human content/AT, hosted CI/production acceptance or disposition of
pending media/planner proposals. No paid API, commit, push or deployment.

## RECOVERY-012/013 existing-boundary verification — 2026-11-04

Owner reports “the usage already reset” and requests “continue.” Root implements
test-only private-value HTTP coverage and dedicated Factory LOGIN/live-grading-
lease isolation under existing autonomous local security scope. Actual independent
reviews and [privacy](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/RECOVERY_STUDENT_PRIVACY_2026_11_04.md)/
[Factory capability](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/RECOVERY_FACTORY_ISOLATION_2026_11_04.md) evidence
are recorded. No application contracts, database grants or proposed media/planner
architecture approved or changed. Normal subscription work resumed; historical
usageLimited telemetry does not imply a newly observed quota exhaustion.

## RECOVERY-011 accepted-contract continuation — 2026-11-04

Owner resumed the autonomous recovery goal and said “continue.” Root composed
generic provider-free export and actual DRAFT import verification under existing
generation/Factory2/Bank contracts. [Implementation and actual independent review](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/RECOVERY_GENERIC_EXPORT_2026_11_04.md)
record focused11/combinedAI73PASS. No new DB schema, grant, provider or architecture
choice. Media/planner proposals and human content/accessibility/production gates
remain pending; continuation is not their specific disposition. A worker reached
subscription usage limit; root took over without a paid or alternate-provider
workaround. Goal controller later reports usageLimited, not objective complete.

## RECOVERY-010 accepted-contract continuation — 2026-11-02

Owner said “next” after the blocked checkpoint. Root selected an additional
existing-contract task: generic bounded generation-response validation using
unchanged G1 schemas, with actual independent review and focused22/combinedAI63
PASS. [Evidence](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/RECOVERY_GENERATION_RESPONSE_2026_11_02.md).
No architecture/storage/grant/provider choice is made. This continuation is not
recorded as literal approval of either pending media or Factory proposal; those
specific dispositions and human/production inputs remain absent.

## RECOVERY-009 Factory planner/reservation design — 2026-11-02

[Concrete proposal](RECOVERY_FACTORY_PLANNER_PROPOSAL_2026_11_02.md), final hash
926dad0105c8618ec9cc09ac6f94fb100d10d941e416a9fc6f4cbf29c43e7f55, independently
reviewed by actual planner_final_review with no final material finding;
[finding dispositions](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/RECOVERY_FACTORY_DESIGN_REVIEW_2026_11_02.md).
PROPOSED only: config/inventory/plan shapes, new durable Factory rows, checked
commands and explicit privilege cutover need owner architecture disposition.
Existing job kinds/grants were inspected, not invented or changed. No architecture,
operating budget/capacity, source rights, live provider or production approval
recorded. Media proposal disposition remains separately pending. No runtime
implementation may infer approval from this document or review.

Root has now requested a specific asynchronous owner disposition for zero-cost
local fixture implementation only. No response is recorded. This request does
not include live providers, paid calls, real-content approval or deployment.

## RECOVERY-008 provider-free fixture prerequisite selection — 2026-11-02

Root selects a generic deterministic fake-generation adapter under the owner's
recorded autonomous local engineering authority. Existing G1 GenerationRequest,
ProviderResult and ProviderError contracts plus the specified adapter operations
are unchanged. The adapter uses explicit in-memory fixture cases, no external
provider/process/network/persistence and no publication authority. This is an
implementation prerequisite, not a new Factory wire/schema/storage decision or
approval of ADR-005/008. It does not supersede INT-003 manual-only authoring.
Root owns coordination and test script; navigation owns the module/tests;
baseline_scout independently reviews after release. No human/content acceptance,
paid API, real-provider comparison or full AI-001/FACTORY-002 completion inferred.

## RECOVERY-005 inspected-image delivery proposal — 2026-11-02

[Reviewed proposed scope](RECOVERY_MEDIA_DELIVERY_PROPOSAL_2026_11_02.md) preserves
the existing frozen media GET but requires a new inspection profile/private local
store/guard migration. Root requested explicit owner architecture disposition via
an asynchronous question; no answer/approval is recorded yet. Independent
baseline_scout review of final c5037fe2fa535364ef16e5edf4a4358bbc7d9a196c0fb07f4a2ae9126b3e6d9
found no blocking mismatch after root/reviewer corrections. This is document
review, not runtime security acceptance. Pin immutable asset/decoder inspection
metadata in any authorized implementation card. Existing text-only profile and
blanket asset guard remain; other independent recovery work may continue.

## Autonomous recovery execution authority — 2026-11-02

- Approval identity: human repository owner; date 2026-11-02 Asia/Bangkok.
- Durable evidence: owner instruction following AUDIT-001: “full permission. Now
  work automatic, do the things you think is the best for the project” and
  “remember use subagents wisely. This just Codex Plus plan, work wisely.”
- Root selects recovery-plan RP-01 baseline reproduction and status reconciliation
  first, then concrete actionable engineering gaps. Focused subagents authorized.
  Subscription usage exhaustion is not measurable by this agent; no quota claim.
- Existing private-content/human-review/production gates and no paid LLM API calls
  remain. No captured-source extraction, publication or deployment inferred.

INT-003 continuation2026-10-27: [manual-only choice, AI-authored source/internal-use
authorization and PROPOSED transport delta](INT_003_MANUAL_LLM_STAGING.md).
Ten actual current-Codex questions are DRAFT in private staging; no provider API
call, fabricated usage, OWNED rights promotion or human/publication approval.

Scoped owner assignment2026-10-27: [offline Reading Factory experiment](READING_FACTORY_EXPERIMENT_2026_10_27.md).
Root accountable; additive default-false local20/1800 profile and existing canonical
draft/review/Bank/student boundaries. No frozen contract change, paid API, human
content approval, push, merge or deployment authorization.

Status as of 2026-10-17: all eight ADRs below remain PROPOSED as whole decisions; ADR-004 H1, H2, H3, the MVP Start TTL and non-retroactive ordinary admission-schedule edits have separate, scoped HUMAN OWNER approvals. Independent review by Antigravity is documented in [ARCHITECTURE_REVIEW_001](https://github.com/GamBug/TSA-Platform/blob/a85ab42437a51b5e2d70e3076f09fe162bf30ddb/docs/reviews/ARCHITECTURE_REVIEW_001.md); Codex's disposition and changes are in [REVIEW_RESOLUTION_001](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/REVIEW_RESOLUTION_001.md). Neither review is owner approval. Phase 02.75 remains documentation-only by default; the scoped G0 implementation authorization below is the explicit owner authorization for development work and does not authorize paid LLM API calls, production readiness or unresolved ADR changes.

## Track B product-completion execution — 2026-10-23

Current UI supplement,2026-10-27: human owner explicitly requested “main color is
red, less gradient” and “Fix header/navbar layout shifts and UI jitter during route
navigation”, investigating scrollbar width, container sizes, transitions, fonts
and remounts while preserving the existing design and responsiveness. The owner
also explicitly renewed subagent use. Root selected a bounded frontend shell/theme
repair and existing-browser verification under that authority; no frozen backend,
scoring, timing, rights or role change. Implemented and independently reviewed in
[recorded scopes](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_004_HEADER_STABILITY_VERIFICATION.md); this is not
human accessibility/content/production acceptance. Existing prohibitions remain.

- Approval identity: human repository owner; date 2026-10-23, Asia/Bangkok.
- Durable evidence: current owner mission, “AUTONOMOUS TRACK B PRODUCT COMPLETION”:
  “The human owner has authorized autonomous engineering execution within the
  established Track B development scope”; “Execute the plan.”
- Scope: local code, dependencies, PostgreSQL, browser verification, synthetic
  fixtures, bounded refactoring, documentation, independent agents and local
  commits; prioritize complete student demo, then authorized staff functionality.
- Prohibitions retained: push/remote merge/deploy, unapproved frozen-contract
  changes, unauthorized real content/publication, fabricated rights/human review,
  Astra/paid model APIs, live student LLM requests and unrelated destructive work.
- This is engineering execution authority, not qualified accessibility/content
  acceptance, production readiness or approval of new staff routes/privileges.

## Track B engineering-choice delegation — 2026-10-24

Current selection2026-10-27 after owner “next” following73114bd: root selected
observed saved-attempt pending/error recovery gaps. History and current-card GET
now use local loading/retry/cancel with navigation/identity fences, retaining the
unchanged owned-target/release validation. No new route, privilege, clock, score,
reuse or server policy. [Implemented verification/review/limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_004_SAVED_READ_RECOVERY_VERIFICATION.md).
This remains a delegated engineering choice, not qualified human acceptance.

Current selection2026-10-27: after owner “next.” following7211ef3, root selected
the observed student-history reachability gap (silently hidden rows after10) and
read-failure recovery. Existing owned paginated GET already supplies every row;
only frontend state/layout and focused existing-runner verification change. No
new API/privilege/reuse/scoring/timing policy. Implemented and independently
reviewed in [recorded scopes](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_004_HISTORY_VERIFICATION.md). This is
root's delegated engineering choice, not a new human acceptance attestation.

- Delegating identity: human repository owner. Exact latest instruction:
  “next. now any choice is yours! no need to ask me anymore.”
- Disposition: root may select and execute the next bounded Track B engineering
  increments without repeated routine approval questions, including documented
  technical contract choices within the product-completion mission. Record each
  material choice, impact and verification; preserve frozen historical baselines.
- This is not a human content/rights/accessibility attestation, authorization to
  invent reviewer qualifications, paid model APIs/Astra/live student inference,
  push/remote merge/production deployment or unrelated destructive operations.
  These existing prohibitions are retained. Do not label AI decisions human review.

## Renewed Track B choice authority and B11 selection —2026-10-26

- Delegating identity: human repository owner. Exact latest instruction, after the
  final report identified B11's frozen-count policy gate: “full permission. all
  choice is your. do things you think is the best for this project.”
- Root treats this as renewed authority to make the presented bounded technical
  choice, not as a fabricated literal “Approve B11” utterance. Root selects the
  reviewed [B11 proposal](WEB_003_B11_SHORTER_PROFILE_PROPOSAL.md): optional local
  personal NEW_ONLY MATH2/180seconds and SCIENCE2/180seconds, separate explicit
  choices/shortage alternatives, preserving original4/2/4 guard/profiles and all
  B8/B9/B10 fixed/rehearsal support/privileges. No one-item Reading split.
- AUTHORIZED_IN_SCOPE_UNDER_RENEWED_DELEGATION / IMPLEMENTED / AUTOMATED_PASS /
  INDEPENDENTLY_REVIEWED in recorded scopes. [Executed evidence/review/limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_003_B11_SHORTER_PROFILE_VERIFICATION.md).
  This resolves B11's local expanded-profile selection gate only. Preserve original
  public contracts/root exports/solver/goldens, first-history/H1/rights/clock/release
  invariants and default-off shared capability. New exact private profile pins and
  narrowly scoped internal compatibility are permitted as documented engineering
  choices; no real content, qualified review/accessibility or production acceptance.
- Earlier PROPOSED/HUMAN_APPROVAL_REQUIRED entries remain historical preparation
  records, superseded only by this scoped selection. No wholeADR007 or unrelated
  policy approval. Existing no push/remote merge/deploy/paidAPI/Astra/live student
  inference/unauthorized content/unrelated destructive-operation limits persist.

## WEB-003 B10.1 — selected under standing delegation,2026-10-26

- Selection actor: root engineering orchestrator under the owner's standing
  engineering-choice/product-completion delegation, after B9 clean acceptance.
  This is separate from B9's expressly staff-only go-ahead, not an inferred new
  human utterance or wholeADR007/content/accessibility/production approval.
- [Exact bounded decision/compatibility](WEB_003_B10_FIXED_STUDENT_DECISION.md):
  implement existing frozen student fixed catalog/create modes using supported B9
  seals, fresh session-bound consent, owned attempts/history and unchanged lifecycle.
  No new public route/field/role or solver, no personal commit relaxation/raw grant.
  New narrow tsa_exam EXECUTE supports the existing student operation only.
- AUTHORIZED_IN_SCOPE_UNDER_DELEGATION / IMPLEMENTED / AUTOMATED_PASS /
  INDEPENDENTLY_REVIEWED in exact recorded scopes. Source d903ae4 and clean no-hardlink
  reproduction passed; initial Firefox session-cleanup failure and unchanged-source
  passing retry disclosed. [Design review](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_003_B10_DESIGN_REVIEW.md),
  [executed evidence/limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_003_B10_FIXED_STUDENT_VERIFICATION.md).
  No new human approval claimed. Shared flags defaultfalse; disposable synthetic opt-in only.

## WEB-003 B11.1 — shorter-profile proposal,2026-10-26

- Root prepared the [bounded proposal](WEB_003_B11_SHORTER_PROFILE_PROPOSAL.md)
  under standing engineering-choice authority after B10. PROPOSED /
  HUMAN_APPROVAL_REQUIRED for expanding frozen MVP count-policy support; not an
  owner disposition or implementation authorization. Original guard4/2/4 stays.
- Proposed local MATH2/SCIENCE2, explicit independent selection and strict NEW_ONLY;
  no one-question Reading split, silent fallback or altered historical profiles.
  Actual separate native Luna/XHigh read-only source/wording review completed;
  metadata identity, unchanged fixed/rehearsal4/2/4 and active-profile/explicit Start
  boundaries clarified/rechecked. No new policy contradiction; this is design review,
  not owner approval. No application changes, migration/offering activation or
  runtime tests executed. Complete current demo remains available; lawful inventory/manual accessibility
  remain separately dependent on qualified humans.

## WEB-002 B9.1 — scoped owner go-ahead,2026-10-26

- Authorizing identity: human repository owner,2026-10-26 Asia/Bangkok.
- Durable conversational evidence: root explicitly asked, “Approve B9.1 as a whole
  for local implementation?” and linked the independently reviewed proposal. The
  owner's immediate reply was “next.” Root treats this direct response as an
  instruction to proceed with that specific proposal, consistent with the standing
  engineering-choice delegation. It is not a claim that the owner used the word
  “approve”, whole-ADR approval, real-content attestation or production authorization.
- Scope is exactly the proposal at752516f (Git blob
  f38b88baf023503b85c779938ac5707ef3aad6fc): new local privileged fixed seal and safe
  EXAM_MANAGER metadata list/detail, bounded current eligible synthetic stock,
  private immutable snapshots, B7 reference-only separation and B8 compatibility.
  Student fixed delivery, rights edits/qualified human approval/publication remain
  excluded. Public/student and existing personal contracts remain frozen.
- Root accountable for SQL/services/HTTP/fixtures/browser/integration/records;
  disjoint native Luna/XHigh private DTO/UI writers may implement their reserved
  scopes, separate available Sol6.1/Medium read-only final review. Existing subscriptions
  only. B9 IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED in its exact scope;
  [runtime/upgrade/browser evidence](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B9_FIXED_SEALING_VERIFICATION.md). Prior proposal
  status below is historical and superseded only within this recorded scope.

## WEB-002 B9.1 — proposed fixed sealing contract,2026-10-26

- PROPOSED / HUMAN_APPROVAL_REQUIRED for the new privileged API and SQL operations;
  no B9 implementation or runtime acceptance. Root prepared the
  [specific contract/privilege/migration/consumer/acceptance proposal](WEB_002_B9_FIXED_SEALING_PROPOSAL.md)
  under the mission's new-operation decision-proposal rule. Existing B8 rehearsal
  and proposed broad staff table do not authorize sealing or fixed student delivery.
- Scope: deliberate fixed seal plus EXAM_MANAGER safe list/detail; current stock,
  immutable new fixed snapshots, no student attempt/history/delivery/publication.
  Preserve B7 reference-only API boundary, B8 rehearsal and all personal contracts.
- No owner approval identity/date/evidence is recorded for B9. Separate native
  Sol6.1/Medium source-only review executed2026-10-26; response-ID framing P2
  repaired/rechecked with no further finding. [Exact review](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B9_DESIGN_REVIEW.md).
  Runtime/contract/migration/browser acceptance NOT_EXECUTED. Do not infer approval
  from design review, this proposal or synthetic workflow states.

## WEB-003 explicit review practice — selected2026-10-25

- Root-selected under2026-10-24 owner engineering-choice delegation,
  AUTHORIZED_IN_SCOPE / IMPLEMENTED2026-10-26. [Exact bounded decision/compatibility](WEB_003_EXPLICIT_REVIEW_PRACTICE_DECISION.md).
- Existing frozen explicit PERSONALIZED_PRACTICE/REVIEW_ALLOWED/true-consent request,
  catalog signal/shortage alternative and reference solver; no new public field or
  automatic fallback. NEW_ONLY default/strictness, immutable history/clock, roles,
  eligibility and PUBLISHED_FIXED separation remain unchanged.
- Actual read-only scout/source and separate Sol6.1/Medium policy precheck found no
  specific prohibition; record this selected increment, not whole-ADR-007 approval.
  Root transaction/SQL integration, bounded native LunaXHigh UI/tests after ownership
  reservation, separate read-only design/code/security review. Actual PG/HTTP/Chrome/
  Firefox PASS; [executed evidence and review limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_003_REVIEW_PRACTICE_VERIFICATION.md).

## SEC-001 — bounded validator repair selected 2026-10-25

- Root-selected under recorded owner engineering-choice delegation,
  AUTHORIZED_IN_SCOPE / IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED.
  [Exact impact/acceptance](SEC_001_ZOD_VALIDATION_LIMIT_REMEDIATION.md),
  [compatibility/review evidence](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/SEC_001_ZOD_REMEDIATION_VERIFICATION.md).
  Clean no-hardlink3cd49be locked install/build/contracts156/focused12/domains78/
  Chrome46/Firefox16/emitted/boundaries/audit0 PASS; final clone Git empty.
- Actual fresh B8 npm audit reports high Zod4.1.12 resource-consumption advisory;
  controlled frozen student schema produces20,002 issues for10,000 invalid options.
- Select exact patched4.6.7, preserve other package pins and all frozen schema/
  artifact/replay outputs. Root writer, separate Sol6.1/Medium read-only review.
  No rights/publication/production claim or new paid dependency.

## WEB-002 B8.1 — eligible Bank stock rehearsal selected 2026-10-25

- Root-selected under owner engineering-choice delegation; AUTHORIZED_IN_SCOPE /
  IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED in recorded scope.
  [Exact scope/privilege/compatibility/acceptance](WEB_002_B8_BANK_STOCK_REHEARSAL_DECISION.md),
  [executed evidence/limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B8_BANK_STOCK_REHEARSAL_VERIFICATION.md).
  Clean no-hardlink b886737 install/build/focused12/Chrome46/Firefox16/built/drift/import/docs PASS; final clone Git empty. Old-pin Zod advisory subsequently fixed in SEC-001.
- EXAM_MANAGER initiates fixed diagnostic stock capture, BANK_MANAGER views aggregate
  history. New immutable private records, no forms/student history/assembly run writes.
  Existing B7 synthetic reference APIs/data remain separate and unchanged.
- Root021 SQL/backend/fixtures/browser/shared records; bounded native Luna/XHigh
  private DTO/UI writers, separate Sol6.1/Medium read-only final review, no findings.

## WEB-002 B7.2 — stored fixed reference diagnostics selected 2026-10-25

- Root-selected under owner engineering-choice delegation, AUTHORIZED_IN_SCOPE /
  IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED. [Exact scope/privilege/migration/DTO/UI/acceptance](WEB_002_B7_STORED_DIAGNOSTICS_DECISION.md).
- Narrow fixed-only audited function/EXECUTE grant, no table SELECT or personal
  runs; explicit manager list/detail aggregate UI and genuine stored synthetic
  solver reference fixtures. No forms/student fixed delivery/publication authority.
- Root SQL/backend/integration/records; disjoint native Luna/XHigh private DTO/UI
  writers; separate Sol6.1/Medium read-only review.
  [Actual evidence/limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B7_STORED_DIAGNOSTICS_VERIFICATION.md).

## WEB-002 B7.1 — additive fixed reference selected 2026-10-24

- Root selected under owner delegated engineering choices; AUTHORIZED_IN_SCOPE /
  IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED. [Exact contract/impact/migration/acceptance](WEB_002_B7_FIXED_REFERENCE_DECISION.md).
- Separate internal fixed manifest/parser/reference/replay, no history fields or
  REVIEW_ALLOWED mapping. Preserve frozen personal inputs/results and old tests.
- Shared private mode-neutral helper factoring only; no DB migration/grant/HTTP/UI/
  live service/publication/human authorization. Root integration/docs, bounded
  native Luna/XHigh writer, separate Sol6.1/Medium read-only review.
  [Executed evidence and limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B7_FIXED_REFERENCE_VERIFICATION.md).

## WEB-002 B6.1 — canonical preflight selected 2026-10-24

- Root-selected under owner engineering-choice delegation; AUTHORIZED_IN_SCOPE /
  IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED. [Exact scope/impact/acceptance](WEB_002_B6_CANONICAL_PREFLIGHT_DECISION.md).
- Manager-only explicit pinned canonical dataset report over existing internal
  service, not accepted inventory or assembly feasibility. No fixed/personal
  manifest contract changes, grants/migrations, publication/rights/human approval.
- Actual read-only discovery found fixed manifest reuse-mode mismatch and no
  genuine fixed solver-run fixture; preserve frozen contracts and personal data.
  Root integration/backend/tests/docs; native Luna/XHigh contracts/UI writers,
  separate Sol6.1/Medium read-only review. [Executed evidence/limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B6_RUNTIME_VERIFICATION.md).

## WEB-002 B5.1 — recorded review history selected 2026-10-24

- Root-selected under owner engineering-choice delegation; AUTHORIZED_IN_SCOPE /
  IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED. [Exact additive decision/impact/policy](WEB_002_B5_REVIEW_HISTORY_DECISION.md).
- Current BANK_MANAGER-only bounded private GET/DTO/UI for immutable recorded
  review decisions, no added structured reviewer identity/question content fields.
  Stored reason is explicitly verbatim private text and may contain pasted sensitive
  material; no redaction guarantee. Old approval differs from current workflow and
  qualification; latest20/truncation is explicit.
- No B1–B4/root/student/released change, new grant/migration, mutation/APPROVE,
  real-content/human/publication authority. Root backend/HTTP/browser/docs;
  bounded configured Luna/XHigh contract/UI writers, separate Sol6.1/Medium
  read-only independent review. [Executed evidence/limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B5_RUNTIME_VERIFICATION.md).

## WEB-002 author interaction editor — selected 2026-10-24

- Actor: root under the recorded owner engineering-choice delegation. Existing
  authorized AUTHOR create route/question schema only; no frozen contract changes.
- Acceptance gap: author UI always creates SINGLE_CHOICE even though current
  contracts, Bank creation and private preview support MULTIPLE_CHOICE and
  TRUE_FALSE_GROUP. Select a compact two-option/two-statement editor for all three.
- Preserve default single-choice selectors/flow. Multi-choice requires at least
  one explicitly chosen key; true/false requires explicit values for both
  statements. Selection bounds1..2 are disclosed and stored for multi-choice.
  Private synthetic template remains AUTHOR-only; section/profile stays MATH.
- No new endpoint/role/permission/publication/review/rights authority or dependency;
  no database migration or historical rewrite. Switching type clears type-specific
  key selection and must not silently post. Existing idempotent create behavior,
  late-response fences and private storage boundaries remain stable.
- Root owns browser/Firefox/integration/shared docs, bounded native Luna/XHigh UI
  writer may own staff.js/scoped CSS, separate Sol6.1/Medium read-only review.
  Required evidence: actual UI creates each shape, validation0POST for incomplete
  keys, exact persisted/private-preview values after reload, handoff remains
  explicit, mobile/keyboard checks and existing regression suites.
- IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED: [actual evidence](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_AUTHOR_EDITOR_VERIFICATION.md). No frozen contract change.

## WEB-002 B4.1 — engineering scope selected under owner delegation, 2026-10-24

- Status **IMPLEMENTED / AUTOMATED_PASS / INDEPENDENTLY_REVIEWED (scoped)**. Selection actor:
  Codex root using the owner delegation above, not a fabricated whole-B4 quote.
- Selected reviewed [exact B4.1](WEB_002_B4_NEGATIVE_DISPOSITIONS_PROPOSAL.md) at743a197,
  SHA-256 `65b81b18c6d700e0858d0c214d8cc1944e48876e0beb289d7b0a6edf14eb9e21`.
  Historical approval-pending footer is superseded by this scoped disposition;
  preserve specification bytes. Separate design review found/resolved P2;
  [runtime evidence and limits](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B4_RUNTIME_VERIFICATION.md) record actual execution.
- Implement local synthetic REJECT-only/manager quarantine DTO/UI/recovery and
  original import-operator attribution repair for fresh/replayed reviewer and
  singleton independence. Preserve manager hold authority and publication guards.
- Implementation choice under delegation: apply the same original-attribution
  helper to existing equivalence-pair reviewer guards as well as review/singleton
  guards, because they call the same independence policy. No new equivalence UI,
  route or policy; preserve manager hold authority.
- No APPROVE/publication/rights-edit UI, new grants/migration, human qualification
  or historical review/audit rewrite. Quarantine consequences/current-access loss
  and post-commit failure recovery remain exactly as disclosed in the specification.

## WEB-002 B4.1 — historical proposed negative dispositions, 2026-10-24

Superseded by the selected/implemented disposition above; retained as history.

- Status **PROPOSED / HUMAN_APPROVAL_REQUIRED**; approval identity/date: none.
- [Exact revised B4.1](WEB_002_B4_NEGATIVE_DISPOSITIONS_PROPOSAL.md), SHA-256
  `65b81b18c6d700e0858d0c214d8cc1944e48876e0beb289d7b0a6edf14eb9e21`.
  [Independent design review](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B4_CONTRACT_DESIGN_REVIEW.md):
  one server-attribution claim P2 resolved by explicitly including a bounded
  original-import-operator enforcement repair; final no design blockers.
- New approval would cover local synthetic REJECT-only and manager quarantine
  DTO/confirmation/recovery UI over existing commands, plus that specific server
  repair for receipt-less ancestors/fresh/replay reviewer independence. Current
  backend gap is source evidence, not a reproduced exploit. No B4 implementation.
- Quarantine may affect related descendants/forms/attempts/results and may return
  503 after commit/drain failure. Rejection removes queued private-read access;
  receipts and current state remain distinct. These effects are in the decision.
- No APPROVE, rights edit, publication, qualified human or real-content authority;
  no new grants/migration or historical rewrite. Privileged actions/repair need
  explicit whole-B4.1 owner disposition, not an inference from B3 handoff approval.

## WEB-002 B3.1 — owner-approved author draft handoff, 2026-10-24

- Status: **APPROVED IN SCOPE** by human repository owner,2026-10-24 Asia/Bangkok.
  Exact instruction: “continue. Approve B3.1 author draft handoff
  (docs/decisions/WEB_002_B3_DRAFT_HANDOFF_PROPOSAL.md) as a whole”.
- Immutable approved scope: [B3.1](WEB_002_B3_DRAFT_HANDOFF_PROPOSAL.md) at5c1bded,
  SHA-256 `2c8d8531fdcbf18a1e7c25d8f0be48a260ae80b93bdf0a90ece1c30d3e003980`.
  This disposition supersedes historical approval-none statements in the frozen
  proposal/design record; preserve approved specification bytes.
- Authorizes explicit fresh AUTHOR_OWN/DRAFT UI handoff/confirmation, strict private
  command DTO/artifact using the existing submit-review route/service, captured
  idempotent intent and truthful receipt-versus-current-state recovery.
- Existing backend AUTHOR/created_by policy, B1/B2/student contracts and grants
  remain stable. No new route, SQL migration, imported authorship, human review
  decision, rights mutation, quarantine or publication UI is approved.
- Root accountable for implementation/integration and actual verification/review;
  no production/content/qualified-human acceptance follows from this approval.

## WEB-002 B3.1 — proposed author draft handoff, 2026-10-24

- Status: **PROPOSED / HUMAN_APPROVAL_REQUIRED**; approval identity/date: none.
- [Exact B3.1](WEB_002_B3_DRAFT_HANDOFF_PROPOSAL.md), SHA-256
  `2c8d8531fdcbf18a1e7c25d8f0be48a260ae80b93bdf0a90ece1c30d3e003980`.
  [Separate actual design review](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B3_CONTRACT_DESIGN_REVIEW.md)
  no concrete findings; runtime NOT_EXECUTED/no implementation.
- Recommends explicit AUTHOR_OWN/DRAFT UI handoff using existing submit-review
  command, strict additive private command DTO/artifact, confirmation and truthful
  idempotent recovery/current observation. Existing server authorization retained.
  No grant/migration/new route, imported authorship, human review decision, rights
  mutation, quarantine command or publication UI authority.
- New privileged workflow UI/command artifact lies outside B1/B2 read approvals.
  Explicit owner approval of B3.1 as a whole is required before implementation.

## WEB-002 B2.1 — owner-approved recorded-evidence read, 2026-10-23

- Status: **APPROVED IN SCOPE** by the human repository owner on2026-10-23,
  Asia/Bangkok. Exact current instruction: “Approve B2.1
  (docs/decisions/WEB_002_B2_RIGHTS_EVIDENCE_PROPOSAL.md) as a whole”.
- Exact immutable scope: [B2.1](WEB_002_B2_RIGHTS_EVIDENCE_PROPOSAL.md) at79fb487,
  SHA-256 `62f714f3f1c5621d9c866163352c285cb16db4e6d6d7553a44606bede8b4d923`.
  Historical proposal approval-none status below/in the frozen document is
  superseded by this disposition; preserve its bytes.
- Authorizes its local-only GET/strict private DTO/explicit evidence action and
  synthetic BANK_MANAGER fixture. Verbatim current evidence text, including any
  pasted identifiers/question/key text, is limited to BANK_MANAGER or independent
  IN_REVIEW REVIEWER; no redaction guarantee. AUTHOR alone/students denied.
- Preserves B1/student/released contracts and grants; no review decisions, rights
  edits, publication/quarantine, media retrieval, new SQL grant/migration or real
  human/legal qualification. Root accountable for runtime verification and review.

## WEB-002 B2.1 — proposed recorded-evidence read, 2026-10-23

- Status: **PROPOSED / HUMAN_APPROVAL_REQUIRED**; approval identity/date: none.
- Exact [B2.1 scope](WEB_002_B2_RIGHTS_EVIDENCE_PROPOSAL.md), SHA-256
  `62f714f3f1c5621d9c866163352c285cb16db4e6d6d7553a44606bede8b4d923`.
  Separate [design review](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B2_CONTRACT_DESIGN_REVIEW.md): one
  privacy/disclosure P2 repaired, final no concrete blockers. This is no approval.
- Recommends a separate local-only GET for current recorded rights-evidence text,
  only BANK_MANAGER or independent IN_REVIEW REVIEWER. Approval would explicitly
  permit verbatim arbitrary text (potential pasted identifiers/question/key text),
  with no redaction guarantee. AUTHOR alone/students denied; no additional private
  storage fields, mutation, file/media retrieval, qualified-human or legal claim.
- No B2 runtime operation, DTO, UI or grants implemented. B1 approval/frozen
  contract is unchanged and grants no evidence access. New operation/private
  disclosure needs explicit owner authorization before implementation.

## WEB-002 B1.2 — owner-approved private inspection, 2026-10-23

- Status: **APPROVED IN SCOPE** by the human repository owner, 2026-10-23,
  Asia/Bangkok. Durable evidence is the exact current instruction:
  “next. Approve B1.2 as a whole to begin implementation”.
- Approved immutable scope: [B1.2 contract](WEB_002_REVIEW_CONTEXT_V1_PROPOSED.md),
  as committed in `5f916af`, SHA-256
  `94d81d1c574dff0b9d8c9338a3559d1c88aa9629f17743a1171bdc2c9b074392`.
  Its historical PROPOSED/approval-none footer is superseded by this owner record;
  keep approved specification bytes stable for exact scope comparison.
- Authorizes the local synthetic-only private GET/strict staff DTO, current
  BANK_MANAGER/AUTHOR_OWN/independent-IN_REVIEW access matrix, rights-gated preview,
  read-only graph/rights snapshot, additive private staff subpath/artifact and
  migration019 Boolean authorship predicate exactly as specified.
- Existing metadata/student/released contracts, scoring/timing/reuse rules, raw
  audit restrictions and non-staff database grants remain stable. No review,
  publication, rights-edit, quarantine, media or diagnostics capability is granted.
- No real-content rights, qualified human review, accessibility acceptance,
  production readiness, push/merge/deployment, paid API or Astra authority follows.
- Accountable integrator: Codex root. Implement and independently review actual
  runtime behavior before recording verified B1 completion. Design review alone
  remains design evidence, not runtime acceptance.

## WEB-002 private staff inspection — pending 2026-10-23

Historical pending-B1 account below is superseded by the explicit B1.2 owner
approval above. [B1 implementation/runtime evidence](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B1_RUNTIME_VERIFICATION.md)
is separate from approval. Broader private evidence/review/rights/diagnostics
remain future scoped decisions; no whole-ADR/publication acceptance is inferred.


**PROPOSED / HUMAN_APPROVAL_REQUIRED**:
[staff read-contract decision packet](WEB_002_STAFF_READ_PROPOSAL.md).
Exact first increment: [B1.2 DTO/access/rights/read-only proposal](WEB_002_REVIEW_CONTEXT_V1_PROPOSED.md).
The owner's subsequent `NEXT` authorized continued preparation; it did not specify
option B, reviewer scope or private-field approval. Approval identity/date/scope
for this proposed contract remains absent.
Separate engineering design review is complete, with two concrete issues repaired;
[record and proposal hash](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/WEB_002_B1_CONTRACT_DESIGN_REVIEW.md).
B1.2 explicitly includes the narrow proposed migration019 authorship predicate.
An approval question was sent for this whole revision; no owner answer is recorded.

Existing metadata filtering/pagination uses current route/roles under the product
mission. Private preview/evidence/eligibility/diagnostics need an explicit bounded
contract/authorization choice. No approval or reviewer identity is inferred.
This decision does not block student polish, reproducible demos or existing staff
metadata improvements.

## Lightweight process

Keep significant decisions here until size warrants individual `ADR-NNN-title.md` files in this directory. Each ADR records problem, alternatives, tradeoffs, choice, consequences, migration/rollback and status. Trivial internal naming does not require an ADR. Human approval must record approver, date, exact ADR revision/content scope, conditions and a durable reference or a faithfully recorded owner instruction. If the instruction originated in chat, copy its actionable approval wording into this record; do not depend on chat accessibility. An independent agent review is advice, never owner approval.

States: DRAFT → PROPOSED → APPROVED → SUPERSEDED. A rejected proposal remains DRAFT with rejection reason or is superseded by a new proposal. Reopening an approved contract requires impact analysis listing affected modules, database/data migration, consumers, tests, rollout and rollback. Do not silently edit approved semantics. Approval applies only to named revision/scope, not later edits. No new infrastructure merely because it appears in research.

## G0 — Scoped implementation authorization

- Status: AUTHORIZED SCOPE ONLY; this is not approval of any ADR, production readiness, deployment, real-user collection or a downstream gate.
- Approval identity: human project owner.
- Date: 2026-10-17 (Asia/Bangkok).
- Durable evidence: the owner's TASK FOUND-004 instruction in this session, recorded here so the authorization does not depend on chat availability.
- Exact owner authorization:

  > The human project owner explicitly authorizes development and implementation of TSA-Platform.
  >
  > Paid LLM API calls are prohibited until separately authorized by the owner.

- Permitted scope: frontend, backend and database development; automated tests and local development; local LLM inference; free-tier LLM API usage only when it causes no charges; Question Factory development and evaluation; TSA dataset research and preparation; and preparation for real-user testing and deployment.
- AI-provider spending condition: no paid LLM API request, billable retry, overage or other chargeable LLM API use is authorized by this record. A separate owner authorization is required before any paid LLM API call.
- Conditions preserved: copyright and content licensing, personal-data protection and consent, security and release-readiness checks, human question-publication approval, AI validation and human approval, and all existing unresolved ADR technical decisions remain in force.
- Gate effect: this records the owner-authorized G0 implementation scope. Task-specific accountable ownership, approved contract boundaries and G1–G3 evidence remain required; no production-readiness or release claim follows from this record.

### Owner-trust execution policy — 2026-10-18

- Human project owner approval, 2026-10-18: "OWNER DIRECTIVE — FULL ACCESS TRUST
  POLICY"; "Full Access is NOT a permission mismatch. It is an intentional
  execution authorization."
- Permanent execution policy is owned by the existing
  [orchestration protocol](../agents/ORCHESTRATION_PROTOCOL.md#owner-trust-execution-policy--2026-10-18).
  This supersedes the restricted-session-only writing-pilot precondition;
  task scope and explicit prohibitions remain binding. No product/ADR approval.

### Stage 3 pilot and local finalization — 2026-10-19

- Human project owner: "RESUME APPROVED STAGE 3 — FOUND-002 PILOT" (2026-10-18)
  assigned one Luna / XHigh builder for executable contract build/emitted-JS smoke.
  "STAGE 3 FINALIZATION AND STAGE 4 READINESS" (2026-10-19) additionally authorizes
  scope cleanup, validation, two logical local commits and Stage 4 planning only.
- Preserve owner `AGENTS.md` edits; no schemas, public exports, dependencies,
  pushes, merges, deployment, paid APIs, unapproved architecture or G1 advancement.
  Stage 4 implementation remains unauthorized. Evidence: [latest handoff](../agents/LAST_HANDOFF.md).

### Stage 4A bounded autopilot authorization — 2026-10-19

- Human project owner, "STAGE 4A — BOUNDED AUTOPILOT ACTIVATION": execute READY
  G1-preparation work, necessary tests/evidence, bounded repairs and local commits;
  consolidate unresolved choices into one decision packet. At most two subagents
  and one writing worker. No Stage 4B before owner approval of required semantics.
- No public-contract/product-semantic/dependency changes, owner `AGENTS.md` edits,
  push/merge to main, deployment, paid APIs, Astra or automatic G1 advancement.
- Approval is execution scope only; pending ADRs/decisions remain unapproved.

### D1–D6 scoped contract approval / Stage 4B — 2026-10-19

Approval identity: human project owner. Durable evidence: "OWNER APPROVAL —
ACTIVATE STAGE 4B BOUNDED AUTOPILOT". D1–D6 architectural behaviors in the
consolidated brief are APPROVED IN SCOPE; unrelated ADRs remain PROPOSED.

- D1: preserve eligible/unseen shortage and SEARCH_EXHAUSTED distinctions; accept
  bounded FOUND-007 reconciliation only with its required evidence.
- D2: versioned immutable identity plus separate fingerprint; freeze exact field
  projection, immutable reference handling, missing/conflicting/cyclic behavior
  and byte goldens before dependent implementation; exclude operational state,
  preserve authored text and never automatically merge equivalence groups.
- D3: deterministic bounded backtracking with hard constraints/replay/immutable
  snapshots. Search/contention limits remain initial engineering parameters until
  behavior/performance evidence supports frozen versioned values; exhaustion is
  never an infeasibility proof.
- D4: new self-contained versioned Factory transport, v1 compatibility, complete
  bounded manifests/reference/provenance/rights validation and atomic rejection;
  successful import confers no human approval/publication.
- D5: existing owner-only released-result route, separate score/review contracts,
  no unreleased private data disclosure.
- D6: student/internal/released consumer separation and explicit compatibility,
  generated route types/drift checks and minimization at runtime API boundaries.
- Execute newly unblocked contracts/tests/integration, bounded repairs and local
  commits; Luna / XHigh normal implementation, Sol / Medium integration/review.
  Maximum two subagents and one writing worker. No push, merge to main, deployment,
  paid external API, Astra, owner AGENTS edits or automatic G1 advancement.
- These approvals do not assert missing verification, complete task acceptance,
  production readiness or approval of any whole unrelated ADR.

### Final G1 acceptance audit authorization — 2026-10-19

Human project owner, "FINAL G1 ACCEPTANCE AUDIT — TSA-PLATFORM": audit the existing
G1/FOUND-002 criteria against committed reproducible evidence; verify clean install,
build/tests, boundaries and dependency evidence; repair small technical gaps within
already approved semantics using Luna / XHigh, review/test and commit locally.
Prepare the actual downstream prerequisite batch without implementing it. This
records execution scope only, not owner G1 acceptance, whole-ADR approval or missing
evidence approval. Preserve owner AGENTS.md; no push/merge, deployment, paid external
API, automatic gate advancement or unnecessary orchestration restructuring.

### Track B priority and isolated B0 authorization — 2026-10-19

Human project owner, "OWNER DIRECTIVE — PRIORITIZE TRACK B: TSA WEBSITE":
"PRIMARY PRIORITY: Track B — Working TSA Practice Website"; secondary Track A,
approximately 85/15 effort as priorities, not quotas. Explicitly authorizes a
runnable Vietnamese B0 landing/catalog/exam/navigation/answer/countdown/submit/
demonstration-result prototype using clearly labeled isolated mock adapters while
G1 is pending. No official structure/scoring/content invented; reuse existing
synthetic fixtures, never represent mocks as approved/integrated content. Minimal
frontend, local startup, automated and actual behavior verification required.

G1 audit remains READY FOR OWNER ACCEPTANCE, not accepted; no gate transition or
DATA/AUTH/BANK/EXAM implementation is authorized by B0. Existing separate one-domain
MATH-4/READING-2/SCIENCE-4 policies remain authoritative. The future ten-approved-
question integrated target does not silently authorize a combined three-domain
attempt; reconcile its profile before B1 integration. Track A limited to lawful
source inventory/quality/taxonomy/rubric preparation; no expensive benchmarking,
paid APIs or unauthorized scraping. Preserve owner AGENTS.md; no push/merge,
deployment or automatic gate advancement. This directive assigns B0 only within
these boundaries; existing blocked WEB integration cards remain blocked.

## G1 — Owner acceptance and bounded Track B execution, 2026-10-19

- Disposition: ACCEPTED by the human project owner, conditional on the mandatory
  final-audit evidence; that condition is satisfied. FOUND-002 is COMPLETED.
- Durable instruction: "OWNER DECISION — G1 ACCEPTANCE AND TRACK B EXECUTION":
  "I approve G1 acceptance, subject to the mandatory acceptance evidence established
  by the final G1 audit." Authorizes recording/committing this disposition locally.
- Accepted implementation: `0e67485ab7bd5e4873dbe74cdb903b995193e40b`; audit/evidence
  baseline `81ef8aa96ae53a63186c44eae8ccb6cb1c9b173b`,
  [final audit](https://github.com/GamBug/TSA-Platform/blob/archive/pre-cleanup-261207/docs/reviews/G1_ACCEPTANCE_AUDIT.md). Existing mandatory criteria PASS:
  fresh pinned install/build, 106 contract/11 emitted tests, schema/drift/private
  boundaries, deterministic vectors and dated dependency/license/advisory evidence.
  Current accepted contract tree and lockfile remain unchanged from audited code.
- Scope: existing G1 shared contracts and bounded FOUND-007 reconciliation only.
  Hosted CI remains unobserved; DB/auth/publication/provider/production evidence
  remains outside G1. No unrelated whole ADR or later gate is approved.
- Next batch additionally authorized: finalize existing B0, improve the same app
  to B0.1, prepare/execute eligible G2 prerequisites, and progress toward B1 within
  existing dependencies. Local logical commits permitted; one Luna / XHigh writer,
  Sol / Medium coordination/review; Terra only if justified, no Astra. After B0.1
  verification prioritize the earliest eligible database/backend slice. Existing
  unresolved architecture/local-stub/content-review approvals are not invented.
- Preserve owner AGENTS.md and uncommitted B0; keep gate recording separate from
  B0 implementation. No push, merge to main, deployment, paid external API or
  unauthorized semantic change. G2/G3 remain NOT ESTABLISHED.

## DATA-001 / AUTH-001 — Scoped local Track B approval, 2026-10-19

Human project owner, "OWNER APPROVAL — DATA-001 AND AUTH-001": explicitly approves
PostgreSQL with reviewed SQL migrations and server-only data access; applicable
ADR-001/003 boundaries for local Track B include relational integrity, immutable
versions/snapshots, private-data separation, transactional idempotency/concurrency.
Preserve existing frontend and G1 contracts; defer unnecessary ORM/frameworks.
Authorize local synthetic-only identity/role adapter, impossible to activate in
production, with server-side ownership/roles/session invalidation/CSRF tests.

Execution: autonomously implement/review/test/repair/commit DATA-001, AUTH-001 and
subsequently eligible Bank/exam work; Luna / XHigh default, Sol / Medium integration
and independent verification, Terra only for demonstrated complexity. This scoped
approval supersedes prior blocks on these database choices/local stub; it does not
approve whole unrelated ADRs, human content approval, missing evidence or G2/G3.
Synthetic integration fixtures remain distinct from rights-cleared inventory.
No owner AGENTS edits, push/merge, deployment, paid external API or Astra.

## Frontend UX execution scope — 2026-10-20

- Approver: human project owner, current “Autonomous Engineering Orchestrator”
  directive, sections 4, 8, 9 and 14: “authorizes autonomous local development,
  including implementation, testing, and routine technical decisions”.
- Scope: continue existing frontend from actual working tree using verified
  VN Exams research; original components, synthetic demo where integration is
  unavailable, delegated bounded work and real browser verification.
- Limits: frozen G1/API/DB/lifecycle/reuse/scoring/publication contracts preserved;
  no external attempts, protected content reuse, paid APIs, commits, push or merge.
  This is scoped execution authorization, not approval of a whole ADR or G2/G3.
- Task/evidence: WEB-B0.2 in [backlog](../tasks/TASK_BACKLOG.md); final executed
  evidence belongs in [latest handoff](../agents/LAST_HANDOFF.md).

## Autonomous local integration — 2026-10-22

Owner authorizes autonomous continued engineering in the current session. The
coordinator applies this to separate preservation/integration checkpoints and
clean-checkout PostgreSQL student verification. [Exact authority and scope](LOCAL_STUDENT_INTEGRATION_AUTHORITY_2026_10_22.md).
No question-specific rights, human review, new frozen contract or publication
approval is inferred. Owner AGENTS/unrelated research remain preserved.

## Dataset preflight engineering scope — 2026-10-20

- APPROVED scoped execution by the human project owner, 2026-10-20, current
  “accountable engineering orchestrator” directive, Phases 1–5: stop reference-UI
  reconstruction; preserve current work; audit DATA-002/003 and BANK-001/002;
  implement unblocked synthetic dataset/provenance validation and independent-review
  foundations; require actual independent code review and pinned-toolchain checks.
- Local narrowly scoped checkpoints are authorized. No push, merge, deployment,
  protected question copying, paid model API or Astra use is authorized.
- This authorizes non-publishing preflight engineering before named human review
  and lawful inventory are supplied. It does not name human reviewers, clear
  rights, approve synthetic content, accept G2/G3, change frozen G1 contracts or
  approve unrelated ADR mechanisms. Actual publication remains separately gated.
- Durable evidence: owner directive in this session, recorded here by the
  accountable Codex coordinator; implementation/evidence links follow in backlog.

## BANK-002 workflow engineering authorization — 2026-10-20

Human project owner, current “Continue TSA-Platform engineering from commit
c1b4fa7” directive: missing named humans/lawful inventory block real publication
and G2 acceptance, not implementing/testing the review system. Authorizes exact-
version/hash submission, independent approval/rejection/revision controls,
rights/equivalence/authorization guards, immutable evidence and isolated synthetic
concurrency tests, with separate engineering review. No G1 contract changes,
real publication, push/merge/deployment, Astra or paid model APIs authorized.
Use existing roles/contracts/tables; minimal additive reviewed SQL only for
necessary fixture isolation/guard and command-receipt authorization. Approval
simulation is confined to owner-initialized disposable test scope and must not
activate publication in the normal staff runtime. No named human approval, rights
attestation, production authorization, whole ADR approval or G2 acceptance follows.

## BANK-002 equivalence continuation — 2026-10-21

Human project owner “Next” continues authorized workflow engineering from416b621:
implement the recorded next monotonic equivalence adjudication/merge and late-
equivalence incident evidence using isolated synthetic fixtures. Follow existing
reuse-policy semantics: immutable versions/snapshots/history, canonical aliases,
no split/unmerge, exact-version independent review, atomic Bank revision and audit.
Minimal additive SQL may enforce those existing invariants and keep incident
probes private; no frozen G1 contract, publication authorization or whole-ADR
change follows. Real human content/rights/inventory and G2 acceptance remain gated.

## Minimum Bank safety and student-backend transition — 2026-10-21

Human project owner directive “Continue TSA-Platform from commit d9812b3” authorizes
minimum durable rights/quarantine enforcement, documented attempt cancellation/
invalidation, safe supported-MVP content validation, synthetic PostgreSQL tests
and separate review. Then audit ASSEMBLY-001/002 and begin fixture-tested student
backend groundwork. Do not wait for named humans/inventory to engineer mechanisms;
they remain real-publication/G2 acceptance gates. Follow documented withdrawal
policy without inventing new rules; retain immutable snapshots/history and frozen
G1 contracts. Reject unsupported media instead of adding speculative infrastructure.
No mock-UI polish, live student LLM, Astra, paid API, push/merge/deploy or unauthorized
publication. Existing local checkpoint authorization remains bounded to task files.

## Atomic allocation engineering authorization — 2026-10-21

- Approval identity: human project owner; durable evidence is the current instruction
  “Continue TSA-Platform engineering from commit c0b42b5” and “Implement
  ASSEMBLY-001/002 atomic allocation.”
- Scope: reuse the frozen solver/current Bank eligibility, atomically persist the
  manifest, sealed form, CREATED attempt, assignment history/revision and receipt;
  enforce H1/NEW_ONLY, receipt/error precedence and publication guards; verify
  actual PostgreSQL concurrency/rollback/security and obtain separate engineering
  review. Synthetic isolated fixtures are authorized without real publication.
- Accountable implementer Codex Sol; isolated Luna/XHigh implementation and separate
  Sol review are explicitly requested when available. Preserve owner AGENTS/UI work.
- No new frozen contracts, Bank expansion except allocation-blocking defects,
  speculative UI work, Astra/paid APIs, push/merge/deploy or real publication.
  Formal G2/G3, lawful inventory, qualified human review and Track A remain pending.

## Sustained grading and student-integration continuation — 2026-10-22

Owner instruction in the current session: “next. working until reach usage limit.”
Continues the `b094a6e` handoff: leased grading, exact scoring/release, then safe
results and application integration as executable and verified. G2/G3 acceptance
remains the recorded owner disposition; publication/content-review controls stay.
Sol owns SQL014, race/fault tests and records; actual native Luna/XHigh owns new
pure scorer/worker adapter and scoped tests; separate native Sol6.1/Medium reviews.
Recommendation reason: isolate typed arithmetic/adapter work while Sol integrates
lease/rights/score transactions; independent review audits security and concurrency.
Dedicated NOLOGIN `tsa_exam_worker` is an internal least-privilege capability for
the already-specified trusted EXAM executor. Only narrow command execution is
granted; existing student/Bank/Factory roles gain no worker or private-data access.
Runtime worker credentials require explicit operator provisioning, never HTTP roles.
No public/frozen contract change, production deployment/publication, paid LLM API,
Astra, push/merge or owner-file overwrite is authorized. All operational rate/lease
and retry choices stay explicit test/local configuration, without production claims.

## G2/G3 owner acceptance and submit continuation — 2026-10-21

**G2 and G3 OWNER_ACCEPTED** by the human repository owner in the current session:
“next. G2/G3 accepted.” [Durable disposition and scope](G2_G3_OWNER_ACCEPTANCE_2026_10_21.md).
This supersedes earlier unaccepted gate status. Actual human/question evidence
and remaining implementation limits are explicitly retained in that record.
EXAM-002 bounded submit/closure/one-job work continues from `cda1235` with Sol
SQL/integration, isolated Luna/XHigh adapters/tests and separate read-only Sol
review. No operational publication/deployment or frozen-contract changes.

## Persisted answer save continuation — 2026-10-21

- Owner identity/evidence: repository owner, current session `next.` immediately
  after local `b55afb1` start/read handoff naming persisted revisioned saves next.
- Scope: EXAM-001 answer saves using frozen contracts and existing PostgreSQL
  tables; exact-key receipts, revisions, ownership, active clock/rights guards,
  shared USER_SAVE/ATTEMPT_SAVE budgets, isolated synthetic tests and independent
  engineering review. Explicit test/local rate config; proposed operational defaults
  remain unapproved. No submit/grading/results/UI or production-publication scope.
- Integrator Codex Sol owns SQL012/shared records/race tests; actual native
  Luna/XHigh owns bounded service/HTTP/save tests; separate Sol6.1/Medium is read-only.
  Recommendation reason: isolated adapter work for Luna, coupled authorization/time
  integration for Sol, independent security/concurrency review. Sol fallback if
  Luna unavailable; existing subscriptions only, no paid model APIs.

## Persisted attempt start and safe delivery continuation — 2026-10-21

- Approval identity: human project owner; actionable instruction “Next” continues
  the latest EXAM-001 persisted start/safe GET task after local `6fc219e`.
- Authorized bounded scope: reuse frozen student DTO/HTTP boundaries and committed
  allocation; add owned first-start and lazy lifecycle reconciliation, safe sealed
  question delivery, creation transport with explicit local creation-rate config,
  actual PostgreSQL timing/ownership/concurrency/restart/security tests and separate
  engineering review. No answer-save/submission/score/result completion implied.
- Accountable engineer Sol; continuing explicit session strategy authorizes isolated
  Luna/XHigh implementation and separate Sol review where available. No production
  rate defaults are approved; test/development budgets must be supplied explicitly.
- Preserve owner AGENTS/UI/shared work, frozen G1 and all publication gates. No
  Bank expansion, UI redesign, paid model calls/Astra, push/merge/deploy or real
  publication. Human inventory/content review, full milestone and G2/G3 acceptance
  remain outstanding.

## ADR-001 — Transactional application stack

- Status: PROPOSED; approval: none; revision: 2.
- Problem: deliver a correct small-team vertical slice with transferable contracts and minimal runtime overhead.
- Options: Next.js/TypeScript modular monolith; Next.js + FastAPI; Django-based application; microservices.
- Proposed choice: Next.js server HTTP adapters + isolated TypeScript modules + PostgreSQL; Drizzle with reviewed SQL migrations. Same codebase worker handles durable grading. [Architecture](../architecture/SYSTEM_ARCHITECTURE.md) owns boundaries.
- Tradeoffs: one language/deployment family reduces integration burden; Python libraries would be easier for later symbolic/psychometric tasks. Next.js requires disciplined server-only DTO and cache boundaries.
- Consequences: no separate Python API, Redis or optimizer required for first slice. Runtime/package versions selected and tested in FOUND-002, not assumed current from research.
- Migration/rollback: contracts and frozen artifacts permit later Python worker; introducing a second transactional backend requires migration ownership and concurrency review. Before implementation, changing proposal costs documents only; after implementation, no wholesale rewrite without impact plan.
- Blocks: FOUND-002 and dependent application tasks.

## ADR-002 — Scope and practice content

- Status: PROPOSED; approval: none; revision: 2.
- Problem: first complete exam must not depend on large data acquisition or AI quality.
- Options: full reference exam plus five types at launch; short human-authored practice profile; AI-first content.
- Proposed choice: [MVP scope](../specifications/MVP_SCOPE.md), three interaction types, 30 independently authored/reviewed questions and short personalized practice form; independent AI research begins early, while the full reference profile remains later.
- Tradeoffs: smaller verified slice can ship sooner; does not reproduce full official format. Content work still needs independent human expertise.
- Consequences: label profile explicitly as independent; no official similarity score/branding. Human content reviewer distinct from author is mandatory.
- Migration/rollback: add schemas/renderers/profiles without modifying sealed forms. Changing starting profile creates a new blueprint version.
- Blocks: DATA-002, BANK-001, WEB-001 and initial product acceptance.

## ADR-003 — Versioning, relational model and contracts

- Status: PROPOSED; approval: none; revision: 3.
- Problem: prevent mutable bank edits, approval changes and integration drift from corrupting exams.
- Options: editable question rows and dynamic forms; immutable versions with references only; immutable versions plus frozen delivery/private snapshots.
- Proposed choice: final option; typed JSONB content with relational identity/provenance links, physically separate secrets, append-only reviews, explicit HTTP v1 contracts, current workflow projections, transaction-enforced idempotency. Canonical definitions in [question schema](../specifications/QUESTION_SCHEMA.md), [database](../architecture/DATABASE_DESIGN.md) and [API](../architecture/API_CONTRACTS.md).
- Tradeoffs: more snapshot storage and migration care; simple reproducible scoring and safe DTO boundaries. Database/private table separation supports discipline but does not by itself guarantee leak prevention.
- Consequences: each saved edit creates a version; no approval inheritance. Cross-module parallel implementation waits for contract fixture approval.
- Migration/rollback: version readers remain available for historical snapshots. Expand/backfill/contract migrations; never rollback by mutating exam history. Erasure is a separate audited retention process.
- Blocks: DATA-001 and all independently implemented contract consumers.

## ADR-004 — Assembly, timing and scoring policy

- Status: PROPOSED; approval: none; revision: 3.
- Problem: define correct behavior where official navigation/scoring details are not reproducible.
- Options: independent one-domain attempts vs a continuous multi-domain attempt; raw vs inferred IRT; greedy vs bounded backtracking vs solver.
- Proposed choice beyond scoped H1/H2/H3 approval: one configured server-timed section per MVP domain attempt, revisioned saves, durable idempotent submission, exact binary practice scoring and after-grade release; constrained seeded selection with bounded backtracking and stored inventory manifest. Future multi-section navigation needs separate approval. See [engine](../specifications/EXAM_ENGINE_SPEC.md) and [assembly](../specifications/EXAM_ASSEMBLY_SPEC.md).
- Tradeoffs: explicit deadlines can reject late network writes; simple scoring lacks official/cross-form equivalence; bounded search can fail on feasible inventories. Coarse bank publication lock sacrifices editorial concurrency for simple integrity.
- Consequences: UI must show acknowledged saves and explain timing/score rules. No silent constraint relaxation, grace period or inferred official score.
- Migration/rollback: policies/algorithms are version-pinned per form. Future timing/scoring/solver versions apply to new forms; old attempts retain original policies.
- Blocks: ASSEMBLY-001, EXAM-001/002, SCORE-001, WEB-001.

Scoped approval (H1 only): APPROVED BY HUMAN OWNER on 2026-10-17, recorded from the owner's TASK REPAIR-H1-001 instruction in this session. Approval identity: human project owner. Exact approved decision: “Each student may have at most ONE active examination attempt across ALL practice modes.” Active states are CREATED and IN_PROGRESS; modes are PERSONALIZED_PRACTICE and PUBLISHED_FIXED. A student with an existing active attempt cannot create another active attempt, may resume that attempt when its state permits, and may create a new attempt after the previous attempt reaches a terminal state. The owner explicitly stated, “This approval covers H1 only. Do NOT approve H2, H3, or the entire ADR-004.” No additional conditions were stated. The global database uniqueness and create-conflict contract below implement this scoped approval; timing, scoring, H2, H3 and the remaining ADR-004 proposal were not approved by that H1 instruction. Later separate H2/H3 approvals follow.

Scoped approval (H2): APPROVED BY HUMAN OWNER on 2026-10-17. Approval identity: human project owner; durable evidence: the owner's TASK FINAL-FIX-03A instruction, section 2: “Use admission-only windows. An attempt must be created and started during the applicable admission interval: [available_from, available_until). After a valid start, normal exam duration may extend beyond admission closing. Rights withdrawal and security invalidation remain independently enforceable.” This applies to each independently created domain test in either practice mode. It approves admission semantics only; the separate approved start-TTL scope is recorded below, and the rest of ADR-004 remains unapproved.

Scoped approval (H3): APPROVED BY HUMAN OWNER on 2026-10-17. Approval identity: human project owner; durable evidence: the owner's TASK FINAL-FIX-03A instruction, sections 2–4: “Each practice test contains exactly ONE TSA domain section”; the valid domains are MATH, READING and SCIENCE; “Each domain is a separate test with its own attempt, clock, submission, scoring result, and history. Do not automatically chain domain tests.” MVP profiles are 4 MATH, 2 READING and 4 SCIENCE questions per independent test. One section entry per MVP blueprint retains its opaque ID distinct from the domain enum. This is an MVP product constraint, not a permanent prohibition of generic multi-section blueprints. The overall ADR-004 remains PROPOSED; no unrelated ADR is approved.

Scoped approval (MVP Start TTL): APPROVED BY HUMAN OWNER on 2026-10-17. Approval identity: human project owner; durable evidence: the owner's TASK FINAL-TTL-001 instruction. Exact approved decision: new MVP attempts transitioning from CREATED to IN_PROGRESS have a mandatory 10-minute start TTL (600 seconds); unlimited start TTL is not approved. At creation, persist `start_before_at = min(created_at + 600 seconds, admission_until_at_creation)` as `TIMESTAMPTZ NOT NULL`. First start requires `now < start_before_at`; equality rejects. The stored deadline is immutable, `CreationReceipt.startBefore` uses it, `AttemptView.startBefore` returns it only while CREATED, and idempotent replay returns the original committed value. Missing or invalid required TTL configuration rejects creation or offering activation; it never falls back to unlimited time. Ordinary availability edits affecting already CREATED attempts are covered by the separate scoped approval below; withdrawal, rights and security guards remain independently enforceable. This scoped approval does not approve the remainder of ADR-004 or any unrelated ADR.

Scoped approval (non-retroactive ordinary admission-schedule edits): APPROVED BY HUMAN OWNER on 2026-10-17. Approval identity: human project owner; durable evidence: the owner's TASK FINAL-DECISION-001 instruction. Exact approved decision: ordinary edits to a form's admission schedule apply only to newly created attempts. An existing CREATED attempt preserves its originally committed start eligibility and immutable `start_before_at`; a later ordinary extension or shortening must not recalculate, invalidate, or otherwise change that deadline. An existing CREATED attempt may start strictly before its committed deadline if it remains CREATED, belongs to the authenticated student, and has no withdrawal, content-rights, or security-invalidation restriction. Do not recheck mutable current admission windows as an additional start-time restriction for that existing attempt. Explicit withdrawal, rights revocation, and security invalidation remain independent overriding restrictions. This approval is limited to ordinary admission-schedule edits and does not approve the remainder of ADR-004 or any unrelated ADR.

## ADR-005 — Independent AI authoring pipeline

- Status: PROPOSED; approval: none; revision: 2; early independent Track A, not a website runtime prerequisite.
- Problem: reduce authoring effort without binding bank schema to a vendor or trusting generated answers.
- Options: synchronous generation/publish, provider-specific direct DB writes, asynchronous provider-neutral draft pipeline.
- Proposed choice: [AI pipeline](../specifications/AI_QUESTION_PIPELINE.md), source-rights gate, provider adapters, typed output, independent verification, human approval and persistent runs/cost evidence.
- Tradeoffs: human review/cost limits slow throughput; provider-neutral contracts need adapter maintenance. Independent LLM judgments remain heuristic.
- Consequences: no generator publication privilege, no student PII/provider uploads by default, no need for AI to take an exam.
- Migration/rollback: disable dispatch or change adapter after evaluation; existing approved versions remain valid unless incident review requires quarantine. Raw output schema stays outside canonical domain.
- Blocks: AI-001/002 only; not the core exam slice.

## ADR-006 — Identity, deployment, retention and operational envelope

- Status: PROPOSED; approval: none; revision: 3; provider/region/budget unresolved.
- Problem: select deployable infrastructure and data policy without inventing audience size or legal permission.
- Options: managed OIDC vs self-hosted identity; managed Node/PostgreSQL vs self-managed VPS; long-lived worker vs platform jobs; various regions and retention windows.
- Proposed choice: maintained OIDC integration with server session and staff MFA; managed Node/PostgreSQL plus worker, private media as needed; minimal identity collection. Retention proposal in [database](../architecture/DATABASE_DESIGN.md), cost/operations in [architecture](../architecture/SYSTEM_ARCHITECTURE.md).
- Tradeoffs: managed services cost money but reduce operational burden; overseas processing/minor users and retention require specific review. No vendor/pricing commitment is made.
- Consequences: local synthetic-data work may proceed after ADR-001–004 and an explicitly approved development identity stub; public deployment, real user collection and production identity configuration wait for this decision's completed data-flow/provider review.
- Migration/rollback: portable OIDC issuer/subject mapping, storage adapter and PostgreSQL backups. IdP migration must preserve local subject IDs and require account linking proof. Export/erase according to approved policy; no casual user-ID remapping.
- Blocks: AUTH-001 production adapter and OPS-001/public launch; owner may explicitly approve local-only stub scope earlier.

## Owner review queue

| Question | Proposed direction / missing input | Owner / task |
|---|---|---|
| Record scoped G0 implementation authorization? | RECORDED 2026-10-17: development and implementation are authorized within the scope and conditions above; paid LLM API calls remain prohibited until separately authorized. This is not approval of any ADR or production readiness. | Human owner / FOUND-004 |
| Approve initial technical/scope baseline? | ADR-001–004 plus ADR-007 as a coherent website bundle; ADR-005/008 for factory; document changes before dependent coding | Human owner / FOUND-004 |
| Who writes and independently reviews Vietnamese content? | Two distinct human actors; availability unknown | Human owner / DATA-002 |
| Enable a full TSA reference profile later? | Verify original structure image and newer official guidance; sufficient approved inventory | Human owner / FOUND-003, CONTENT-001 |
| Public or private pilot, ages, jurisdiction, identity provider and region? | No real-user launch until data-flow review and provider choice | Human owner / AUTH-001, OPS-001 |
| Budget, concurrent users, availability/RPO/RTO? | Measure against owner-specified traffic; research values are not commitments | Human owner / OPS-001 |
| Approve retention and incident invalidation policy? | Review proposed windows, withdrawal and erasure consequences | Human owner / OPS-001 |
| Which AI provider/model, input permissions and quality targets? | Evaluate early in independent Track A; no vendor preference approved | Human owner / AI-001/002 |

FOUND-004 has an independent review artifact and now has a scoped G0 implementation authorization record. Its broader owner disposition remains incomplete for unresolved ADR mechanisms, provider/data/budget/retention/rights/reviewer inputs and any other listed conditions. FOUND-005 owns reconciliation, not architectural approval. No approval is inferred from the reviewer's APPROVE_WITH_CHANGES recommendation.

## Phase 02.5 history and continuing owner choices

Historical reconciliation (superseded where Phase 02.75 amendments below conflict): ADR-003 revision 2 clarifies typed quota/taxonomy validation, shared contract CI enforcement, aggregate sealing assertions, role-filtered diagnostics, proposed active-attempt uniqueness and latest-only answer storage. ADR-004 revision 2 pins PRNG/shuffle behavior, exact score rounding, cancellation/admission/retake semantics, section uniqueness and preserves lifetime exposure. ADR-006 revision 2 adds lifecycle-pinned idempotency retention and shared database save throttling. ADR-001/002/005 remain revision 1; scope, stack and AI separation are unchanged. These revisions supersede draft text only, not an approved baseline.

| Choice | Alternatives and tradeoffs | Proposed selection / approval status |
|---|---|---|
| H1 Active attempts across modes | Parallel personal/fixed attempts add confusing sessions and simultaneous question-set allocation; one active attempt constrains UX without preventing answer sharing or sequential inventory exhaustion | APPROVED BY HUMAN OWNER on 2026-10-17 for one CREATED/IN_PROGRESS attempt per user globally across PERSONALIZED_PRACTICE and PUBLISHED_FIXED; a conflicting creation reports the existing attempt for permitted resume, and a new attempt is allowed after closure, including pending grading. Evidence: owner TASK REPAIR-H1-001 instruction quoted in ADR-004 scoped approval above. |
| H2 Availability meaning | Strict full-duration fit inside window closes admission early; admission-only window allows full duration after end and needs rights coverage beyond end | APPROVED BY HUMAN OWNER on 2026-10-17: `[from,until)` checked at create and first start; admitted clocks continue. Evidence: TASK FINAL-FIX-03A scoped approval above. |
| H3 MVP test composition | A combined 4/2/4 attempt forces three domains into one lifecycle; independent domain tests provide separate selection, timing and results | APPROVED BY HUMAN OWNER on 2026-10-17: exactly one MATH, READING or SCIENCE entry per MVP test/blueprint; separate attempt and result, no automatic chaining. Evidence: TASK FINAL-FIX-03A scoped approval above. Generic future multi-section modeling remains open. |
| MVP Start TTL | An unstarted reservation needs a bounded, durable start deadline without changing H2 admission-only semantics | APPROVED BY HUMAN OWNER on 2026-10-17: mandatory 600-second TTL; persist `min(created_at + 600 seconds, admission_until_at_creation)`, reject equality at first start, and do not fall back to unlimited time. Evidence: TASK FINAL-TTL-001 scoped approval above. |
| Ordinary admission edits after CREATED | Retroactive edits can invalidate a reservation after allocation; non-retroactive edits preserve a committed reservation while withdrawal, rights, and security remain able to block delivery | APPROVED BY HUMAN OWNER on 2026-10-17: ordinary admission schedule extensions/shortenings affect only future creation requests. Existing CREATED attempts retain their committed immutable `start_before_at` and may start strictly before it without a mutable-current-window check, subject to state, ownership, withdrawal, rights, and security guards. Evidence: TASK FINAL-DECISION-001 scoped approval above. |

ADR-004 remains PROPOSED as a whole. H1, H2, MVP H3, the separate MVP Start TTL, and non-retroactive ordinary admission-schedule edits are scoped approvals; their dependent contracts still require synchronized implementation review. Additional owner review: ADR-003 role trust/disclosure and no full answer-edit history; ADR-006 retention floors, rate defaults and operational budget. No claim that rate numbers are load-tested or retention is legally approved.

Impact/migration: H1 changes attempts uniqueness and create-conflict API; H2 changes catalog metadata, start guard and cancellation reasons; H3 replaces the combined MVP fixture with three independently offered one-section profiles, affecting blueprint validation, form sections, student selection, timing, results and history. Quota typing adds a required taxonomyVersionId; diagnostics add a restricted read endpoint; rate limits add one small ephemeral DB table; retention adds a nullable related-attempt link/expiry semantics. Affected tasks: FOUND-002, DATA-001, AUTH-001, ASSEMBLY-001, EXAM-001/002, SCORE-001, WEB-001/002 and OPS-001. There is no deployed data/code to migrate. Future persisted combined forms would require versioned compatibility, never mutation of historical snapshots. Coordinate strict-client contract regeneration and one-domain fixture tests. If a future bundle is approved, add a separate grouping contract without rewriting domain attempts or manufacturing an official aggregate score. No new service, secure-exam feature, forensic store or full-TSA scope is introduced.

## Phase 02.75 owner requirements and revision impact

Recorded 2026-10-16 from the owner's Phase 02.75 assignment: “The website must NEVER require live LLM inference to create or complete a student exam”; “PERSONALIZED_PRACTICE is the default mode”; prior assignments exclude stable question identity for that student, concurrent requests must not bypass this rule, different students may reuse questions, shortage must be explicit, and both research and website tracks begin early. These are authoritative product requirements, **not approval of the implementation choices below**. At that time no architectural approval identity/evidence existed; the later, narrowly scoped H1 approval is recorded above.

Phase 02.75 proposed revisions: ADR-001 r2 adds a separately executable factory runtime in the same repository; ADR-002 r2 places strict personalized no-repeat in MVP and starts independent AI research early; ADR-003 r3 adds ownership, compact assignment history, equivalence groups and factory import contracts; ADR-004 r3 replaces global exposure caps with per-user eligibility. Its earlier fixed-form H1 proposal is superseded by the scoped global H1 approval above. ADR-005 r2 is early draft-only research/production, not deferred until the website; ADR-006 r3 adds factory credentials/resource limits, create throttling and active-account compact history retention. Other timing/scoring/immutability/approval safeguards remain valid. Previous review reports describe their historical baseline and are preserved verbatim.

Migration impact: proposed create/catalog/result DTOs, forms/attempt constraints, assembly manifests, allocation transactions, bank eligibility revision, retention and task dependencies change together. There is no implemented schema to migrate. A future upgrade must backfill stable-ID assignments from every retained form/attempt before NEW_ONLY is enabled; missing historical evidence must be disclosed, never presented as complete no-repeat. Backfill singleton/confirmed equivalence groups and mode/ownership from proven records, not guesses. Rollback must disable new admissions if readers are incompatible, preserve history/snapshots and keep supported old readers; never discard history to restore availability. No mandatory quota or no-repeat fallback is authorized.

## ADR-007 — Personalized allocation and question reuse

- Status: PROPOSED; approval: none; revision: 1.
- Problem: reusable global stock must provide strictly unseen assignments per student, including corrected versions, equivalent variants and concurrent creation.
- Options: global consumption; version-only history; stable-ID history checked without locking; stable-ID history plus canonical equivalence and per-user transactional allocation.
- Proposed choice: final option, [reuse policy](../specifications/QUESTION_REUSE_POLICY.md) and [assembly](../specifications/EXAM_ASSEMBLY_SPEC.md). One snapshot schema supports owned personal forms and shared fixed forms. Assignment occurs at CREATED commit; conservative monotonic equivalence merges; explicit opt-in review/fixed modes.
- Tradeoffs: compact active-account history, personal snapshots and protected replay manifests cost storage. Abandoned allocations exhaust small banks sooner. Per-user serialization limits races without globally serializing different students; shared/exclusive bank revision guard coordinates publication. Late-discovered equivalence cannot retroactively prevent past assignments.
- Consequences: shortage is a normal explicit outcome, never silent repetition or a live AI request. The owner-approved 600-second MVP start TTL bounds first-start admission, not assignment retention; equivalence adjudication, retention/erasure and explicit-repeat UX remain owner decisions. Different students share inventory; global usage is analytics only.
- Migration/rollback: coordinated changes described above; no schema duplication for modes. Do not reset assignment history or mutate historical forms on rollback.
- Blocks: DATA-001, BANK-001, ASSEMBLY-001, EXAM-001, WEB-001 and strict-new practice acceptance.

## ADR-008 — Independently scheduled question factory and early research

- Status: PROPOSED; approval: none; revision: 1.
- Problem: explore AI feasibility early and replenish shortages without student-path inference or factory failures interrupting exams.
- Options: synchronous student generation; new microservice/broker infrastructure; separate executable with shared contracts and existing PostgreSQL job infrastructure.
- Proposed choice: separate TypeScript/Node entry point, manual/weekly scheduler, bounded inventory-driven batches and distinct credentials/pools; [factory specification](../specifications/QUESTION_FACTORY_SPEC.md). Reuse jobs and canonical draft/review/publication, add only batch/item/run/import identity records. Independent fixtures and fake/provider adapters permit research without web deployment.
- Tradeoffs: shared DB remains a common failure/resource domain; budgets, concurrency, small transactions and workload tests are essential. No claim of hard availability isolation from total DB failure. Separating DB/service later needs measured contention or security evidence, not speculation.
- Consequences: owner approves schedule/timezone, live-provider data terms/budget, review capacity, acceptance thresholds and resource envelope. Factory cannot approve content or read students; web has no provider credentials. INT-001 proves approved AI content enters the ordinary bank and exams work with factory disabled.
- Migration/rollback: versioned factory-package/1 imports are idempotent; scheduler can be disabled or adapter replaced while durable drafts remain recoverable and existing published questions remain usable. Expand shared job kinds with executor allowlists; never let factory workers claim grading jobs.
- Blocks: AI-001/002, FACTORY-001 and INT-001; not the manually seeded website milestone.

Owner approval queue additionally covers ADR-007/008 and all revised scopes above. Fundamentals in the owner's requirement are not reopened as optional features; the proposed mechanisms and parameter values still need approval.

### Direct authenticated frontend research scope — 2026-10-20

Approval identity: human project owner. Evidence: current “Human-in-the-Loop
UI Reverse Engineering Orchestrator” directive, manual login DONE, manual attempt
entry screenshot/DONE, explicit manual-submission choice then SUBMITTED, and
three manual result/review/solution screenshots followed by DONE.

Scope: local browser preparation, content-free authenticated UI measurements,
private ignored screenshot evidence and original compatible frontend
reconstruction after the evidence gate. Owner alone performed authentication,
reference attempt entry and submission. No additional external attempt, automated
submission, credential access/export, protected content reuse, commit/push/merge,
frozen-contract/schema/security or production-service change is approved.
Manual evidence now satisfies the taking/result/review visual gate; exact matching
result viewports and detail PNG remain unavailable and must be labeled as such.

Catalog/detail evidence continuation: on2026-10-20 the owner supplied actual
reference catalog/card and detail PNGs after local images were excluded.
`owner-catalog-details-provenance.json` records verified1920x1080 files and SHA
in ignored research storage. This resolves the visual checkpoint for compatible
catalog/detail changes; it does not authorize new reference attempts, copied
history/branding/assets, fabricated inventory or any contract change.

## INT-003-R — scoped offline capture research,2026-10-28

Human owner explicitly authorized the current offline parser/analysis task and
separate Reading20 diagnosis. [Scope/evidence/impact](INT_003_CAPTURE_RESEARCH_SCOPE.md).
This does not approve broader ADR-005/008, source rights, external upload, Bank
import, publication or training. No shared contracts or student runtime changed.

## Owner instruction: retire the legacy screens and documents — 2026-12-11

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-11, 10:37.
Evidence: the owner wrote "Hoàn thiện WEB-105 và OPS-106 đi." ("Finish WEB-105 and OPS-106."). Both cards were waiting
on exactly one owner sign-off each, written in their "Next step" line, on top of the approval of 2026-12-07 (item 4 of
[the pitch recovery decisions](#owner-decisions-for-the-pitch-recovery-plan--2026-12-07)).
Scope:

- WEB-105: delete the old student and staff screens, their browser journeys, fixture launchers and npm scripts, and
  retire or rewrite the suites that loaded them (`test:b0` screen tests, `fixture-demo`, `review-demo`).
- OPS-106: delete the legacy guides and the pinned history documents, and unpin them from the documentation check. The
  records in `docs/decisions` stay; only links in them are repointed to Git history.

Not covered: any HTTP API route or contract (the host stops serving the deleted screen files, and the bare home page
opens the student app), the Bank, `.local/` data other than the backups already pruned, and any push, pull request,
merge or deployment.

Added by the owner at 11:05 the same day: asked "Do you want me to push `chore/retire-legacy-screens-docs`, which also
carries the three unpushed commits on `main`, and open a pull request into `main`? And should I delete the
`.local/pitch-261207` folder?", the owner answered "ok.". Scope: that push, that pull request, and the deletion of that
untracked folder (about 1.4 GB of rehearsal Bank copies, campaign scripts and logs; done the same day). Not covered:
merging the pull request, pushing tags, or deployment.

Added by the owner at 11:58 the same day: asked "Do you want me to merge pull request #31 into `main`?", the owner
answered "yes.". Scope: that merge, done the same day with a merge commit (`7fbad30`) after all CI jobs passed. Not
covered: pushing tags or deployment.

## Owner decision: leave the 100 Reading questions without explanations — 2026-12-11

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-11, 12:20.
Evidence: asked "Should I close `CONTENT-106` as "leave as they are" and record that as your decision?", after being told
that the 100 are outside the test pool, drawn by no test, and that attaching their explanations needs a change to how
the Bank revises factory-imported questions, the owner answered "yes, close it and leave them as they are."
Scope: `CONTENT-106` is closed with no change. The 100 questions stay served with the placeholder explanation; their
reviewed explanations stay in `.local/explanation-backfill/state.json`. No ADR, Bank write or code change.
If these questions are ever moved into the test pool, the missing explanations have to be solved first.

## Owner decision: remove the New question and My drafts tabs — 2026-12-12

Approval identity: human project owner in a Claude Code conversation, Asia/Bangkok, 2026-12-12, 00:28.
Evidence: the owner wrote "Bỏ 2 chức năng tạo câu hỏi và bản nháp của tôi trong admin panel đi nhé." ("Remove the two
features Tạo câu hỏi and Bản nháp của tôi from the admin panel.")
Scope: `WEB-115`. The admin page no longer shows the **Tạo câu hỏi** (New question) and **Bản nháp của tôi** (My drafts)
tabs, on the PC and on the live site; the Accounts panel no longer offers the "Manual composer" permission. The server's
draft routes stay (no route or contract change): the AI studio still saves a contributor's batch through
`drafts/submit`, and the stored `canCreateManual` permission is kept but has no effect in the page.
