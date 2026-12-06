# Current handoff — misfiled questions re-filed, AI studio question type mix (2026-11-29)

- Implementer: Claude Code (Sonnet 5.5), single agent, on the owner's request of 2026-11-29. Branch
  `feat/track-b-data-auth`. [Decision](../../decisions/OPEN_DECISIONS.md#question-type-mix-and-section-re-filing--2026-11-29),
  [guide](../../guides/ADMIN_PAGE.md#question-types-and-sections).
- Retained Bank (changed): 20 Reading questions saved as Math are served again in Reading and the Math versions are
  withheld. Served stock is Math 615, Reading 230, Science 195; no Math question carries a passage. Full backup first:
  `.local/track-b-backups/pre-section-refile-261129`. The search covered passages, sources, ids and Math keyword
  matches; it did not read all 1,040 served questions one by one. The live server Bank was not changed.
- Done: `src/local/admin/question-mix.mjs` (shares, prompt lines, one rebalancing round for new batches of 5 or more);
  chat setting **Question types**; all six types allowed (choice only in Test-ready); transcriptions keep source types;
  plain-text label check; a batch of another subject, or a Math batch with a text of 300 words or more, stops the chat;
  typed and drag-and-drop answers shown on the batch card and in Bank examples. `planDemoOfferings` no longer counts a
  passage that holds a typed or drag-and-drop question (it would have counted it as usable by the tests).
- Verification: `test:admin` 17, `test:demo:uni` 21, `test:question-change` 2, `test:question-inbox` 5,
  `test:student-web` 8, candidate-web build and typecheck. On Bank copies: Reading and Science passages with all six
  types imported and published; the demo built and submitted the full test and every section test, with a mixed passage
  present and on the re-filed Bank. `docs:check` reports only the known `INSTRUCTIONS_*.txt` files.
- Failing, not caused here: `test:demo:uni:browser` passes its page checks but the launcher exits 1 on Ctrl+C and leaves
  its PostgreSQL process and temporary folder; the same happens with the source changes stashed. A shutdown without the
  browser exits 0. The agent stopped and removed the processes it had left.
- Not done: no real agent run of the new mix (fake agents only); no browser check of the new studio controls.
- Open for the owner: restart `npm start`; upload the Bank to put the re-filing on the live site; decide whether the
  student tests should deliver typed and drag-and-drop answers; 49 of 51 questions in `MATH-S261122A` look like second
  copies of `MATH-S261124A` and are still served.

# Previous handoff — AI studio: chat writer, automatic repair, AI review and one-click publish (2026-11-25)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's request of 2026-11-24 (no more manual ChatGPT
  Projects; choose agent, model and prompt; attach files; AI checks and approves; Reading and Science as passages).
  Branch `feat/track-b-data-auth`. [Decision](../../decisions/OPEN_DECISIONS.md#ai-studio-chat-writer-and-reviewer-agents-on-the-admin-page--2026-11-24),
  [guide](../../guides/ADMIN_PAGE.md#ai-studio), [plan](../../../plans/261124-ai-studio/plan.md).
- Done: `src/local/admin/ai-studio.mjs` (chats, turn pipeline, publish, draft review), `ai-agents.mjs` (CLI runners,
  model lists, plain-language failures, agents stopped when the demo exits), `ai-review.mjs`, `bank-examples.mjs`,
  `exchange-normalize.mjs`; routes under `/local/admin/ai/`; `questions:inbox --only --report`;
  `bank:owner-publish --versions`; `AiStudio.tsx` with the AI-checked badge and filter in All questions;
  writer/reviewer instructions in `docs/guides/ai-studio/`; passage sizes 10 (Reading) and 5 (Science) in the
  ChatGPT Project files.
- Verification: `test:admin` 15 (new `ai-studio.test.mjs` 5 with fake agents), `test:question-inbox` 5,
  `test:question-change` 2, `test:owner-twins` 1, `test:demo:uni` 20, `test:student-web` 8, candidate-web build.
  `docs:check` reports only the known tracked `INSTRUCTIONS_*.txt` files. Real runs on a copy of the retained Bank
  (scratch, not `.local/track-b`): Math 3 questions (Claude Code writes, Codex reviews, about 2 min), Reading one
  910-word passage with 10 questions (Codex writes, Claude Code reviews, about 6 min), Science one scenario with a drawn
  velocity graph and 5 questions (Codex/Claude Code, about 4 min): all checked, passed, imported and published
  APPROVED and eligible; the graph became `IMG-SCIE-000001`. An Antigravity run showed the review → fix loop (2 rounds)
  and was stopped at the owner's request (low Antigravity quota). Playwright screenshots at 1440 and 390 px of the
  studio and the question list on that copy: no console errors.
- Found and fixed during the real runs: a drawn figure was lost when the run folder was removed; unexpected errors now
  read as a sentence.
- Deployed: release `demo-261125-rc1` (`f3dc8db`) went live on 2026-11-25 at about 00:41 Asia/Bangkok (previous
  `demo-261124-rc1` kept for rollback); `/healthz` ok, `verify-public-live.mjs --skip-load` passed every check, the
  studio routes need a session (401) and refuse a POST without the CSRF token (403); in public mode they are absent.
  `main` fast-forwarded to `f3dc8db` on the owner's request. The server Bank was not changed.
- Open: the owner restarts `npm start` to get the studio (the running demo has the old server); Claude Code draws
  figures only after `sudo apt install bubblewrap socat`; the owner should avoid choosing Antigravity for now; Claude
  Code's sign-in on this computer expires between 2026-11-30 and 2026-12-03 (`claude auth login`). The live site is
  unchanged (the studio is local only).

# Current handoff — question ids, identical images, three states, AI writers, view-only public admin (2026-11-24)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's request of 2026-11-24. Branch
  `feat/track-b-data-auth`. [Decision](../../decisions/OPEN_DECISIONS.md#question-ids-identical-images-three-states-ai-writers-and-the-view-only-public-admin--2026-11-24),
  [guide](../../guides/ADMIN_PAGE.md).
- Done: admin list and detail show a question id (exchange id or `Q-` + 8 hex) and image library codes, all searchable
  (`admin-bank.mjs`, `AdminScreen.tsx`); `registerImage` reuses a pixel-identical active asset of the same size; the
  admin page shows DRAFT/APPROVED/QUARANTINED and **Back to draft** (`bank:question --restore`) now stops at the Bank's
  IN_REVIEW, with **Publish** approving it through the confirmed-singleton path; `admin-generate.mjs` runs `codex`,
  `claude` or `agy` found on PATH (no shell, empty temp directory) besides OpenAI; public mode serves the admin routes
  read-only with a Secure cookie and a per-address lockout.
- Verification: `test:admin` 10, `test:question-change` 2, `test:image-library` 6, `test:question-inbox` 5,
  `test:demo:uni` 20, `test:student-web` 8, `test:b0` 112, `test:auth` 5, `test:critical:privacy` 2,
  `test:demo:uni:browser` PASS, candidate-web typecheck and build. `uni-demo-public` 13 of 15 with the new view-only
  admin subtest passing; the 2 failures are the known `blueprintVersionId` guest test and its parent. Real runs: one
  question each from Codex (28 s), Claude Code (21 s) and Antigravity (89 s), all valid with no validator problem; on a
  copy of the retained Bank a quarantined Math question went Back to draft, Publish, Withhold; the 65 library images
  have no pixel-identical pair.
- Deployed: release `demo-261124-rc1` went live on 2026-11-24 at 17:31 Asia/Bangkok (previous `demo-261123-rc1` kept
  for rollback). Live: the admin page loads, `/local/admin/session` answers, the question list needs a sign-in, a wrong
  password gets 401, a foreign Origin 403, `generate` without a session 403 and `inbox` 401;
  `verify-public-live.mjs --skip-load` passed every check (guest isolation, full test, no key leakage, no 5xx). A real
  AdminBao sign-in on the live site was not tried by the agent (owner's password).
- Open: a restored (IN_REVIEW) practice-pool question is published one at a time with **Publish**; the bulk Publish of
  the Import tab was not tried on one.

# Previous handoff — one ZIP upload on the admin page; Math corrections confirmed (2026-11-24)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's request to finish and commit the ZIP upload and to
  apply the seven prepared Math corrections if they are correct. Branch `feat/track-b-data-auth`.
- Done: `src/local/zip-reader.mjs` (dependency-free reader with entry, size and unpacked-size limits; ZIP64, encrypted
  and multi-disk archives refused); `POST /local/admin/inbox/archive` saves the answer file(s) and inbox-named figures of
  one ZIP into the subject folder read from the answer, refusing the whole archive on a bad figure, mixed subjects or a
  repeated file name; the admin page has one "Upload ZIP or files" control; the ChatGPT Project files ask for one ZIP.
- Math corrections: the seven items of `data/corpus-ingest/audit-2026-11-16/corrections-verification.json` were already
  applied in the retained Bank (six served corrected version 2s, one withheld). A dry run on a copy reports all seven as
  done, and each corrected key was re-derived independently (11 progressions; 480 and 45 360; x = 2/3, y = 1/3; 222 under
  the continuous reading, 210 if tons must be whole; −10.53 rounds to −11; minimum √2/2 at 60°). Nothing was changed.
- Verification: `test:admin` 9 (now includes the ZIP reader tests), `test:question-inbox` 5, candidate-web typecheck,
  `test:demo:uni:browser` PASS. `docs:check` still reports only the known tracked `INSTRUCTIONS_*.txt` files.
- Open: the owner uploads the changed Project files (`AGENT.md`, `INSTRUCTIONS_*.txt`) into the three ChatGPT Projects;
  not tried with a real ChatGPT ZIP yet. The diamond question (222) reads tons as continuous; the owner may prefer 210.

# Previous handoff — QA follow-up (2026-11-23)

The owner authorized this single-agent Codex repair on `feat/track-b-data-auth` on 2026-11-23. GitHub has the repair
commits through `ec56009`. Bank and browser checks used disposable databases, including physical copies for the real corpus checks.
The retained Bank and the separate QA worktree are unchanged. [QA findings](../../../plans/261123-1449-qa-full-test/reports/SUMMARY.md).

**Launch deployment.** Release `demo-261123-rc1` (`ec56009`) went live on 2026-11-23 at 22:54 Asia/Bangkok.
The VPS service is active, its startup Bank backup completed, and the public app served the new bundle and security
headers. Two synthetic guests verified isolation, full 40/20/40 simulation grading and 40-question Math practice
grading. The previous release `demo-261120-rc6-5-g9f21e78` is still on the VPS for rollback.
[Live student app](https://tsa.smartnovi.tech/student/).

| Finding | Commit | Result |
|---|---|---|
| F-04-03 | `66acc78` | Move previews run the authoring and applicable publication checks in a rolled-back transaction. Confirmed equivalents fail before version creation. A confirmed move backs up the Bank and commits atomically. |
| F-03-01 | `46203b8` | The uni demo sends framing protection and `nosniff` in both modes. The student policy supports bundled KaTeX fonts and inline styles. Protected API assets retain their restrictive policy with an explicit framing directive. |
| F-02-01 | `1d911ad` | Wide passage content stays inside the 360 px layout, including Science tables. |
| F-02-05 | `870ba6c` | Section practice opens on the question from a scrolled catalog. |
| F-02-13 | `fe0abcf` | Full simulation clocks show complete section names, times and statuses on phones. |
| F-02-06 | `5030cc8` | Submit labels fit on one line in both student modes. |
| F-02-14 | `202471a` | Student navigation, flag and question grid buttons have 44 × 44 px targets. |
| F-02-08 | `0fe35d8` | Tab reaches practice radios, and Space saves the answer. |
| F-02-12 | `ad0ae93` | Radio focus survives the asynchronous save in both modes. |
| F-02-10 | `d58ee20` | The renderer displays the balanced legacy italic credits. The stored stimulus versions `15cfa41e-08c5-5f06-ad8a-c272f393f560` and `7fc3832b-2896-4afb-bf84-b3a6db6ae472` each cover 10 eligible questions. Both rendered correctly from the scratch Bank. |
| F-03-02 | `a262bf8` | The local admin figure endpoint accepted and saved a 2,097,152-byte PNG exactly. It rejected one additional byte, enforced CSRF and kept other routes at their existing limits. |

**F-04-01 verified on real stock.** The copy had 270 confirmed exact pairs with both versions eligible. A full
100-question form and Math, Reading and Science forms with 40, 20 and 40 questions respectively each selected zero
complete pairs. This matches the [owner decision](../../decisions/OPEN_DECISIONS.md#science-from-captures-twins-keep-one-all-usable-questions--2026-11-19).

**Verification.** `npm run test:question-change` (2), `npm run test:admin` (6), `npm run test:owner-twins` (1),
`npm run test:demo:uni` (20), `npm run test:student-web` (8), the protected asset HTTP tests (8),
`npm run test:student:keyboard` and `npm run test:student-web:browser` passed. `npm run test:demo:public` passed 12
checks and reproduced the existing `blueprintVersionId` failure in “each browser gets its own guest,” also counted
against its parent. `npm run docs:check` reported only the three pre-existing unsupported instruction text files.
Screenshots at 360, 390 and 1440 px were inspected in `tmp/student-web-browser/` and
`tmp/student-web-qa-fixes/`. The focused real Science browser check passed across 40 questions, including tables.
The supplemental whole real-pool answer-and-grade run was stopped during Science and produced no completed result.
Self-review used the code-review skill.

**Open.** The public guest test failure and the existing tracked ChatGPT instruction-file docs checks remain open.
Suspected QA findings F-02-02, F-02-07, F-05-04, F-05-05, F-05-06 and F-06-02 remain unconfirmed. The other findings
outside the owner’s repair assignment remain in the QA reports.

# Current handoff — clear math, figures from ChatGPT, single-question changes (2026-11-23)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's request (clearer `A'` and angle marks; admin changes
  status or section; ChatGPT crops or draws figures, true form; many rejections). Branch `feat/track-b-data-auth`.
  [Decision](../../decisions/OPEN_DECISIONS.md#clear-math-figures-from-chatgpt-and-single-question-changes--2026-11-23).
- Cause found: the student app drew formulas with the browser's MathML fonts (tiny primes, misplaced hats); every
  recorded inbox rejection was `ASSET_REQUIRED` (16 figures blocked 6 files).
- Done: `ContentBlocks.tsx` renders KaTeX HTML with bundled fonts plus display-only `displayTex` clean-ups and point
  names; `src/local/inbox-figures.mjs` and `questions:inbox` attach `<id>_<NEW-IMG-nnn>.png` files and write `FIGURES`
  requests; `scripts/question-change.mjs` (`npm run bank:question`) publishes, withholds, restores or moves one version;
  owner publication accepts a later version of an exchange-imported question; admin page: change box, figure upload and
  slots, "Back to the inbox"; ChatGPT Project files (`AGENT.md`, instructions, subject files, README) updated.
- Verification: `test:student-web` 7 pass (new `math-notation.test.mjs`), `test:student-web:browser` PASS,
  `test:admin` 5, `test:question-inbox` 5 (new figure test), new `test:question-change` 1, `bank-correction` 3, owner
  publication, twins, exchange import and image-library suites 20. A dry run on a copy of the 6 rejected files against
  the retained Bank shows figure problems only, with a FIGURES request each. A browser check of the admin page on the real
  Bank ran dry runs only; nothing was confirmed and `question-inbox/` was not changed.
- Pre-existing, unchanged: `docs:check`/`test:docs` reject the tracked `chatgpt-projects/INSTRUCTIONS_*.txt` (same on
  `ea7638e`).
- Open for the owner: upload the changed `AGENT.md`, `SUBJECT_MATH.md`, `SUBJECT_SCIENCE.md`, `README` steps and paste
  the new `INSTRUCTIONS_*.txt` into the three Projects; get the 16 figures for the rejected files (paste a FIGURES list
  or crop them), add them, press "Back to the inbox" and import. ChatGPT's Python tool and file downloads on the owner's
  plan: confirmed by the owner (Plus gives downloadable files).
- Follow-up: corpus questions move to the real-content taxonomy serving the target section (on the retained Bank a dry
  run picks "TSA simulation taxonomy v1"); a move onto an identical question in that section is refused. New test
  `question-change` 2 pass; `bank-correction` and `admin-page` 8 pass.

# Previous handoff — admin account and local admin page (2026-11-22)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's request for an `AdminBao` account that sees the whole
  Bank, adds and approves .json answer files on localhost, and generates questions with an API key (or explains the
  ChatGPT Project route). Owner choices: localhost only, OpenAI, remove the A/B and staff accounts from the UI.
  Branch `feat/track-b-data-auth`. [Decision](../../decisions/OPEN_DECISIONS.md#admin-account-and-local-admin-page--2026-11-22),
  [guide](../../guides/ADMIN_PAGE.md).
- Done: `src/local/admin/` (auth, Bank snapshot, inbox/publish jobs, OpenAI generation, routes); admin screen in
  `apps/candidate-web`; local guest start (`localGuests` in the runtime, guest route beside the API login); `/` redirects
  to `/student/` on the local demo; launcher prints the admin URL.
- Verification: `test:admin` 4 pass; `test:demo:uni` 20; `test:auth` 5; `test:critical:privacy` 2; `test:b0` 112;
  `test:question-inbox` 4; `test:student-web` and `test:student-web:browser` pass; `test:demo:uni:browser` PASS
  including the admin steps (its stale full-test count expectation from `9f21e78` was updated from 1 to 2). A rehearsal
  on a scratch copy of the retained Bank listed 995 versions, served a Science image, and imported then published one
  Math file through the page; the retained Bank and `question-inbox/` were not touched.
- Pre-existing failures (not from this work): `test:demo:public` subtest "each browser gets its own guest" fails the same
  way without these changes; `test:docs` rejects the tracked `docs/guides/chatgpt-projects/INSTRUCTIONS_*.txt`.
- Open: a real OpenAI call (no key was used; the default model name `gpt-5-mini` is REQUIRES_VERIFICATION); the owner
  tries the page on the real Bank with `npm start`.

# Previous handoff — ChatGPT Projects and transcriptions in the inbox (2026-11-22)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's request for ChatGPT Project instructions with a transcribe mode and a create mode, then "keep them separate, change the inbox". Branch `feat/track-b-data-auth`.
- Done: [ChatGPT Projects setup](../../guides/chatgpt-projects/README.md) (instructions per subject, `AGENT.md`, subject files). `questions:inbox` records `SRC-` batches as "Corpus transcription" sources (EXTERNAL, LICENSED under the 2026-11-11 attestation) and prints an owner note for `ASSET_REQUIRED`. The end-to-end inbox test now fills a real-length 40-question pool test, as decided on 2026-11-21 (it had failed since `9f21e78` expected the old 4-question practice). [Decision](../../decisions/OPEN_DECISIONS.md).
- Verification: `npm run test:question-inbox` 4 pass; `uni-demo-seed`, `owner-publication-plan`, `owner-twins` 23 pass. The ChatGPT instructions are not yet tried in a real ChatGPT chat.
- Open for the owner: set up the three Projects; try one CREATE and one TRANSCRIBE batch; the pool shows a test only once it holds 40 Math, 20 Reading or 40 Science published questions.

# Previous handoff — ChatGPT question inbox and practice pool (2026-11-20)

- Implementer: Claude Code (Opus 5.5), single agent, on the owner's "yes build the inbox command, separate practice pool". Branch `feat/track-b-data-auth`.
- Done: `npm run questions:inbox` (`scripts/questions-inbox.mjs`), pool constants in `src/local/practice-pool.mjs`, deferred source check in the exchange planner, owner publication of "Practice original" sources (OWNED rights, never the corpus attestation), pool kept out of the full test and standard practice and offered as extra practice. [Guide](../../guides/CHATGPT_QUESTION_INBOX.md), [decision](../../decisions/OPEN_DECISIONS.md).
- Verification: `test:question-inbox` (unit 3 + end-to-end 1), `uni-demo-seed` (16), exchange import, owner twins, demo and public demo suites, question-bank tools pass. Dry run on the retained Bank created only the empty inbox folders.
- Open for the owner: run `--setup` once on the retained Bank; set up the three ChatGPT Projects; review keys before publishing. Not done: browser check of the extra practice cards; Reading pool practice depends on 2-question passages.

# Previous handoff — real-pool browser check and speedups (2026-11-20)

- Implementer: Claude Code (Sonnet 5.5), single agent, with the owner's go-ahead for "speed fix, then browser journey". Branch `feat/track-b-data-auth`.
- Done: public-mode test creation speedups (`src/local/public-demo-speedups.mjs`, self-proving at every start); `scripts/verify-real-pool-browser.mjs`; phone formula overflow fix; formulas in table cells, captions and accessible names (test `apps/candidate-web/test/table-math.test.mjs`). Release `demo-261120-rc5` is live at `https://tsa.103.72.56.139.sslip.io`.
- Later the same day: the bare public link now redirects to `/student/` (nginx rule, also in `infra/server/nginx-tsa.conf`; the live check expects it). The practice page no longer promises Reading (a 10-question passage cannot fill the 2-question Reading practice, so only Math and Science practice are offered; Reading is in the full test). Added the [launch run of show](../../guides/PUBLIC_LAUNCH_RUN_OF_SHOW.md): DNS message for the relative, switch-over steps, Monday freeze checklist, launch-morning checks, QR code command, ten-minute script and a trouble table.
- Open: relative adds the `tsa.smartnovi.tech` DNS record, then Certbot and the origin setting; owner phone check; owner review of new questions (no explanations); real devices, Firefox and Safari not tested; restart the service at the freeze to clear test guests.

# Previous handoff — server packaging and first deploy (CP4, CP5 in progress)

- Date and implementer: 2026-11-19, Asia/Bangkok; Claude Code (Sonnet 5.5), single agent. Branch `feat/track-b-data-auth`; `TSA_Figma_UIUX/` left alone. The owner replayed the pool on the retained Bank (465 published) before this session.
- Authorized: the owner gave SSH access to the shared VPS (`ssh vps`), chose `tsa.smartnovi.tech`, and allowed installs that do not disturb existing services.
- Outcome: release `demo-261119-rc1` is installed and the service runs the real Bank on the server (full simulation offered; section, numeric and cloze/matching practice as locally). One nginx site was added; no other site, Docker, firewall or user changed. PostgreSQL 18.6 (held) and Node 24.18.0 were installed for the service only.
- Later the same day: HTTPS works on `tsa.103.72.56.139.sslip.io` (no DNS access needed); source credit set to an open-source statement from the owner's one-word answer; guest limits raised to 300 per hour per address and a pool of 5000. Test creation was slow (30 s, 503s under load); with the owner's go-ahead public mode now applies a planner setting and a proven source cache (release `demo-261119-rc3`): about 7 s on the server and 50 + 10 simultaneous tests pass with no 5xx. Open: the relative adds the `tsa.smartnovi.tech` DNS record; phone check; the Chromium journey on the real pool is not run.
- Commands, results and rollback are in the [runbook](../../guides/PUBLIC_DEMO_RUNBOOK.md); code in `infra/server/` and commit `4afd8c3` plus the follow-up fixes.

# Previous handoff — all-stock pool and twins (CP2 steps 3–4 complete on a copy)

- Date and implementer: 2026-11-19, Asia/Bangkok; Claude Code (Sonnet 5.5), single agent. Branch `feat/track-b-data-auth`; `TSA_Figma_UIUX/` is the owner's and was left alone.
- Owner decisions: [OPEN_DECISIONS 2026-11-19](../../decisions/OPEN_DECISIONS.md): Science wholly from the captures; of any twin keep one; add all usable questions.
- Outcome: new `bank:owner-publish --keep-one-of-twins` confirms each exact twin as one equivalence group (no attempt can contain both; nothing deleted). Replay on a fresh copy of the pre-pool backup published 465 questions in one combined taxonomy (Math 170, Reading 100, Science 195; 270 twins confirmed; no open relation); the launcher reports "Full simulation: offered, at least 4 without repeats". A latent importer bug (a later batch adding a question to an existing passage) was fixed with a regression test.
- Verification: new `test:owner-twins`, `test:exchange-import` (8), `test:question-bank` (53), `test:demo:uni` (17), plan/taxonomy tests (7), `test:docs` pass. The retained Bank (1,410 files) and its image store are unchanged.
- Open for the owner: run `replay-all-pool.sh` on the retained Bank (only the owner publishes; see the report); read the new questions (no explanations exist); decisions on 9 held-back Math items, 13 Math items with `\overrightarrow`, and Science passages with three or more images. Not done: Chromium 100-question journey on the combined pool.
- Details, commands, results and owner steps are in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261119-all-stock-pool-twins.md); private evidence in `data/corpus-ingest/simulation-pool/` and `science-captures-2026-11-19/`, rehearsal copy `.local/all-pool-rehearsal*`.

# Current handoff — Science supply from owner captures (CP2 step 4.1)

- Date and implementer: 2026-11-19, Asia/Bangkok; Claude Code (Sonnet 5.5), single agent. Branch `feat/track-b-data-auth`; `TSA_Figma_UIUX/` is the owner's and was left alone.
- Authorized scope: the owner added `TSA_KhoaHoc_HoaHoc`, `_SinhHoc` and `_VatLy` (400 saved HTML practice pages) and decided to fill all Science from them, keeping only one of any twin; every database write on a copy.
- Outcome: 40 whole-passage Science questions (12 Chemistry, 15 Physics, 13 Biology; `SIM-SCIE-000901`–`000940`) replace the 16 PDF-derived Science pool items. No twin among them; importing them opens no duplicate relation; published end to end on a throwaway copy of the pre-pool backup (40 selectable, keys match the pages, 10 bundles). The retained Bank (1,410 files) and its image store are unchanged.
- Open for the owner: the Math/Reading exact-twin decision (still the blocker for the full test); retained-Bank replay steps in the report; reading the 40 items (no explanations exist, the Math placeholder is used).
- Not done: owner review sheet, Chromium 100-question journey, any retained-Bank write, rebuilding the stale rehearsal copy. No tracked source file changed.
- Details, commands, results and owner commands are in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261119-science-captures-pool.md); private tooling and evidence under `data/corpus-ingest/science-captures-2026-11-19/`.

# Current handoff — public student UI (CP3)

- Date and implementer: 2026-11-19, Asia/Bangkok; Claude Code (Sonnet 5.5), single agent. Branch `feat/track-b-data-auth`; `TSA_Figma_UIUX/` is the owner's and was left alone.
- Authorized scope: [CP3](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261118-1305-public-demo-launch/cp3-student-ui-public.md), inside `apps/candidate-web` and the browser scripts; no API change.
- Outcome: guest start, landing text, About page, full-test headline card, meta tags, no logout in public mode; local mode unchanged.
- Verification: `test:student-web:public` (new, 3 widths), `test:student-web`, `test:student-web:browser`, `test:demo:public` (13), `test:docs` pass. Not run: Android/iOS real devices, Firefox, Zalo/Facebook preview.
- Open for the owner: contact line for About; domain for Open Graph URL/image. CP2 content (twins, Science) is still the critical path.
- Details in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261119-public-student-ui.md).

# Current handoff — simulation pool selection (CP2 steps 1–3)

- Date and implementer: 2026-11-18, Asia/Bangkok; Claude Code (Sonnet 5.5), single agent. Branch `feat/track-b-data-auth` after the CP1 commit; `TSA_Figma_UIUX/` is the owner's and was left alone.
- Authorized scope: [CP2 steps 1–3](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261118-1305-public-demo-launch/cp2-content-enrichment.md): backup, combined taxonomy, pool selection, dry runs; every database write on a copy.
- Outcome: backup of `.local/track-b` verified (1,410 files, identical hashes; the retained Bank is unchanged). "TSA simulation taxonomy v1" registered on the copy. Eleven exchange files select Math 40 and Reading 20 exactly and 16 Science choice items; the Science gap is **24** items (suggested new passage sizes: 6+6+6+6, 5+5+5+5+4 or 4+4+4+6+6).
- **Blocker:** pool questions copied from served Math/Reading are exact twins. Creating them opens exact-duplicate relations that hide the served originals (Math 196 → 156 deliverable, Reading 100 → 80 served on the copy) and stop the copies being approved (`CONSTRAINT_CONFLICT`). Do **not** import the pool into the retained Bank until the owner chooses how to resolve the twins (recommended: adjudicate them as equivalent through the existing equivalence service, an owner step that still has to be built and rehearsed).
- Tooling added: `bank:register-taxonomy --domains`, `bank:owner-publish --taxonomy-version`, tests and a format-guide note. No migration, contract, key, application route or retained Bank change.
- Verification: new and related suites pass (7, 8, 53, 13 tests; none skipped). No browser journey, second reviewer, AI Science writing or owner approval exists yet.
- Private evidence: `data/corpus-ingest/simulation-pool/` (selection, exchange files, topic maps, `run-import.sh`), `.local/sim-pool-rehearsal/` (copy with the imported drafts), `.local/track-b-backups/pre-simulation-pool-261118/` and its `.sha256` manifest.
- Details, commands, results, limits and the owner's next action are in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261119-simulation-pool-selection.md).

# Current handoff — public demo mode (CP1)

- Date and implementer: 2026-11-18, Asia/Bangkok; Claude Code (Sonnet 5.5), single agent. Starting branch `feat/track-b-data-auth` at `c5606a6`; `TSA_Figma_UIUX/` is the owner's untracked folder and was left alone.
- Authorized scope: CP1 of the [public demo launch plan](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261118-1305-public-demo-launch/cp1-public-mode.md).
- Outcome: `DEMO_PUBLIC=true DEMO_PUBLIC_ORIGIN=https://<domain> npm run demo:uni` serves only `/student/` and the candidate APIs, one synthetic guest per browser (`POST /local-auth/guest`), 404 for every staff path, Host/Origin pinned to the public origin, security headers, `GET /healthz`. The local demo is unchanged. No migration, contract, retained Bank, `apps/candidate-web` or `data/` change.
- Verification: build, `test:demo:public` (13, new), `test:demo:uni` (17), `test:critical:privacy` (2), `test:student` (85), `test:student-web` (2), `test:b0` (112) and `test:docs` (13) all pass. Browser suites and a real-browser CSP check over https were not run.
- For CP3: the app reads `publicDemo` from `/local/demo-notice` and must sign in through `/local-auth/guest`; the current A/B login is 404 in public mode. For CP4: the proxy must forward Host and Origin and append `X-Forwarded-For`; health probe is `http://127.0.0.1:4180/healthz`. Offerings built at start expire after one day (restart daily or widen the window).
- Review: `/code-review` run on the diff; outcome in the report. No independent human or second-agent review is claimed.
- Details, guest flow, env vars, commands and limits are in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261119-public-mode.md).

# Previous handoff — student image delivery

- Date and implementer: 2026-11-17, Asia/Bangkok; Codex, single agent. Starting branch `feat/track-b-data-auth`, clean at `60cc4a0`.
- Authorized scope: connect the image library to local student delivery and browser-test it on disposable Bank copies.
- Outcome: the university launcher opens an existing private image store and the retained runtime forwards it to student
  components. No schema, public route, content, key, inspection rule or publication check changed.
- Verification: all requested suites pass. Chromium passed real Math graph, Science passage/option and cloze/matching
  journeys, mobile enlargement, answer reload and full correct results. Synthetic explanation release also passed.
  Sixteen image responses succeeded with no JavaScript exceptions. Firefox was not run.
- Safety: all 1,410 retained Bank hashes match. Real stock remains 276 Math + 100 Reading, with 141 unpublished exchange
  drafts. No retained approval, publication, import, push or merge occurred. All rehearsal processes were stopped.
- Evidence: private `.local/student-image-delivery-261117/` contains physical copies, manifests, scripts, suite logs,
  browser JSON and screenshots. The image test copy deliberately contains only ten eligible questions.
- Review: inline code review found no remaining issue; no independent reviewer was used. The owner retains authority
  over importing the reviewed package and publishing real questions. The held duplicate remains withheld.
- Current Git reference: implementation commit `4b77835`; the companion documentation commit records this handoff.
- Commands, results, reproduction and limits are in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261117-student-image-delivery.md).

# Previous handoff — delegated question content review

- Date and implementer: 2026-11-16, Asia/Bangkok; Codex, single agent. Starting branch `feat/track-b-data-auth`, clean at `f70e48a`.
- Owner decisions: use the requested replacement percentages, retain the qualifying-interval interpretation, define the
  probability event explicitly, then resolve remaining flagged content for correct answers and clear wording.
- Outcome: 42 higher-version drafts and four replacement starch roots are prepared privately. All 46 passed copy-only
  submission, approval, selectability, grading and formula checks. Six revised passage bundles were created.
- Safety: no retained Bank write, real import, approval, publication, push, merge, paid model call or duplicate change.
  Original source files and immutable Bank rows are preserved. The owner publication selector now excludes stale parents.
- The original source files have 28 uncertainty tags (19 Math, nine Reading/Science); the prior count of nine described
  only Reading/Science. This pass reviewed that whole flagged set and the named disagreements, plus passage siblings.
- Starch replacement ids are `SCIE-T26REV-000401` through `000404`. Their original parents contain unsupported TeX,
  so the unchanged reference-chain check prevents a descendant repair; keep those four originals out of publication.
- The final private package and manifest are in `data/corpus-ingest/pdf-2026-dot1/review-2026-11-16-r3/`; copy evidence is
  under `.local/content-review-261116-2332/`. No private content or answer file is staged.
- Content decisions are resolved; the remaining boundary is authorization for a backed-up retained import and owner
  publication. The held duplicate remains withheld. No further per-question decision sheet is required for this set.
- Current Git reference: safeguard commit `78e3ec9`; the companion documentation commit contains this handoff and report.
- Commands, observed failures, evidence limits and commit references are in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261116-2332-question-content-review.md).

# Previous handoff — exchange draft publication repair

- Date and implementer: 2026-11-16, Asia/Bangkok; Codex, single agent. No delegation or independent review.
- Starting state: clean `feat/track-b-data-auth` at `527c54b`, one local commit ahead of the remote.
- Authorized scope: image-store injection into all Bank publication services and owner approval; receipt-backed exchange
  candidate discovery and ordered passage bundles; regression tests and the four requested documentation surfaces.
- Result: all requested suites pass. On physical copies, nine Reading drafts and image-bearing `SCIE-T26SC-000101`
  became approved and selectable, with two passage bundles. All immutable content and every Math workflow state were
  preserved. All 1,410 retained Bank file hashes match; real stock remains 276 Math + 100 Reading and 141 exchange DRAFTs.
- Review: inline review with the code-review skill found no remaining implementation issue. No independent review is claimed.
- New owner decision: Science `SCIE-T26SC-000401`–`000404` share unsupported passage `\rightleftharpoons` and need
  authorized content revisions or a separately approved contract proposal. No content gate or answer was changed.
- Other owner decisions remain: the five Math key disagreements, nine uncertain keys, held duplicate `22b00db1`, and
  approval of any real publication. Do not confirm a blanket batch while those decisions remain unresolved.
- Evidence, commands, observed failures, retained-copy paths and follow-up are in the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261116-1417-exchange-draft-publication.md).
- Current Git reference: implementation commit `f529b55`; the companion documentation commit contains this handoff and report.
- Ownership: the implementation is complete; the owner retains publication authority. No push or merge is authorized.

# Previous handoff — program audit in progress

**2026-11-16 (Reading and Science).** 35 more drafts are in the retained Bank (9 Reading, 26 Science), none selectable. New: passage import in the exchange importer, `bank:register-taxonomy`, a Science taxonomy and 10 Science figures. Those two engineering questions are resolved by the publication repair above; real publication still awaits the owner. See the [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261116-1307-tsa-2026-dot1-reading-science-import.md).

**2026-11-16 (later).** The owner's 7 verification corrections are applied, and the TSA 2026 đợt 1 PDF was added: 106 Math drafts (agent-derived keys, not selectable) are in the retained Bank; Reading and Science are the next task and need passage import plus a Science taxonomy. See the [PDF import report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261116-1014-tsa-2026-dot1-math-import.md).

**2026-11-16 update (Claude Code session, single agent).** Added `tsa-question/1` (portable question format, offline
validator, standalone AI prompt, exportable package), an image asset library (migration 032), a draft importer
(migration 033), `bank:correct`, and a blind verification workflow, plus the resumed-notice fix. Of the five Math items
flagged on 2026-11-15, two were repaired and three withheld; one duplicate numeric twin is withheld too. A blind solve of
the 197 Math items that had none found 182 agreeing and 7 further defects; their corrections are prepared in the private
`data/corpus-ingest/audit-2026-11-16/corrections-verification.json` and verified on a copy, but NOT applied: the owner
must run `npm run bank:correct -- --spec <that file> --confirm "CORRECT 7"` (the agent's attempt was blocked, correctly,
because the brief forbids changing answers from model output without the owner). Passage-based questions cannot be
imported by the exchange importer, the empty legacy topic group remains, and nothing is pushed unless the report says so.
Full results: [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261116-0242-question-bank-architecture.md).

**2026-11-15 update (Claude Code session, single agent).** CI was failing because three Reading
interaction suites read the gitignored corpus; they now use a synthetic corpus, with
`npm run test:corpus:private` for the real one. Three commits are local and not pushed. The real-Bank
demo passes every student journey. The retained Bank was not changed. Open owner decisions: five
published Math items with inconsistent source keys, one published duplicate, and the source-credit
text for `demo:uni`. Details and the recommended next task are in the
[stabilization audit](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261115-2242-demo-stabilization-audit.md).

The owner requested a full-program audit and repair loop, single agent, and resumed
with full execution permissions on 2026-11-11. The current Codex session owns the
work. [Plan](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/2026-11-11-program-audit/plan.md);
[audit evidence and live verification handles](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261111-2256-program-audit.md).
Confirmed fixes cover numeric/cloze image routing, missing-route responses,
registered local route forwarding, stale simulation polling and publication source
selection. Startup role/capability drift and unsupported rights timestamps are now
rejected correctly too. The baseline has 605 passing integration checks; the latest
backend run has 543 passing checks, followed by affected timestamp/application
checks. Chromium/Firefox simulation journeys pass with Back navigation coverage.
Staff reviewers/managers now discover enabled numeric drafts without the author
template. Unsaved author edits and uncertain creation requests receive navigation
warnings; session changes still clear private fields immediately. All 101 app
tests and standard, numeric/native-dialog and cloze/matching Chromium staff
journeys pass. Initial browser harness failures and their corrections are recorded
in the audit report.
Ordinary deadline reads also fence stale responses and release only their own
read lock. Latest app tests: 109 passed; expiry/topic Chromium journeys and 33
topic/attempt backend checks passed.
The next pass corrected the CREATED reservation callout and verified 19 more
browser journeys, including admission, allocation races, save/grade failures,
rate limits, Firefox cloze/matching and disposable university/Reading Factory
launchers. Two stale journey assumptions were corrected against the frozen read
contract and explicit conflict recovery; details and original failures are in the
audit report. Final coverage reconciliation remains outstanding.
All audit-started processes have completed or were stopped. Retained
content, approvals and rights were not changed by the audit.
The full audit remains active. No independent review, retained publication or commit
is claimed. The prior Math handoff below remains valid for that preserved work.

## Previous handoff — Math cloze and matching

- Date and implementer: 2026-11-11, Asia/Bangkok; current Codex session, single agent. No subagents or independent reviewer.
- Task/status: [Math cloze/matching follow-up](TASK_BACKLOG.md#math-clozematching-follow-up), DONE_WITH_CONCERNS, uncommitted. [Plan](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/261111-2045-math-cloze-matching/plan.md); [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/codex-261111-2045-math-cloze-matching.md).
- Starting state: `feat/track-b-data-auth` at `61a35ab`, with only the preceding untracked Math diagnosis report. It was preserved; no concurrent implementers were used.
- Scope: private standalone Math intake, question/3 owner publication, separate published-only demo practice and retained DRAFT import. Excluded unrelated image/fraction work and retained publication.
- Changed surfaces: private factory/4 schemas/builder and admission mapping/namespace; Math package/intake tools; owner publication and university demo; regression/browser checks; owning guides, decision/task/state/plan/report records and journal.
- Authorization: [owner's 2026-11-11 Math instruction](../../decisions/OPEN_DECISIONS.md#math-cloze-and-matching-intake--2026-11-11). No new database migration or student contract version. No commits, paid APIs or retained approvals.
- Result: 22 new DRAFTs (10 cloze, 12 matching); Math 281 total, including 259 previously published. All existing question hashes, 100 Reading questions, 359 reviews, 24 rights records and 359 eligible versions are unchanged. All 600 source files are unchanged. New drafts remain unselectable.

## Verification evidence

Linux, Node 24.18.0, PostgreSQL 18.6 and local Chromium, 2026-11-11. Exact commands, logs, initial failures and fixes are in the report.

| Check | Observed result |
|---|---|
| Build, typecheck, generated contracts, consumer boundaries | PASS. |
| Affected Bank/import/local/student/scoring regressions | 251 passed. |
| Final focused Math/Reading/source-pin/stock checks | 16 passed. |
| Contract suite; app suite | 192 and 86 passed. |
| Synthetic publication and /api/v4 journey | Rights/self-approval gates passed; allocation/save/submit/grade 4/4. |
| Chromium student flow and 375px layout | Both types saved; 4/4 result; no console errors or overflow. Screenshot inspected. |
| Retained imports and replay | Two backups, 22 DRAFTs, exact keys and replay, preserved baseline counts/hashes. |
| Owner publication dry run | 22 Math candidates; three sources need rights; phrase `PUBLISH 22 MATH`. |
| `npm run docs:check`; `git diff --check` | PASS; only pre-existing pinned research warnings. |

Independent review: NOT PERFORMED, per the owner's single-agent experiment. Inline code review used the code-review skill. Firefox and browser inspection of every real corpus question were NOT RUN; browser content was synthetic. New plan/report links were checked separately because the docs checker excludes untracked plan/report discovery.

## Continuation

- Owner next action: review six derived pools, symbolic exact-text answers and source wording/key concerns in the report; then run `npm run bank:owner-publish -- --section MATH --confirm "PUBLISH 22 MATH"`. Restart `demo:uni` with the existing source credit and open `?student=postgres-v4`.
- Remaining sources: GiaiTich/000007 needs its graph; HinhHoc/000007 lacks complete question/key data; XacxuatThongke/000034 has no visible keys. Across Math, 119 captures remain without retained imports.
- Recovery: artifacts under `data/corpus-ingest/cp3b-interactions-2026-11-11/`. Dumps: `retained/backup/before-start-ovUMeA/database.dump` and `retained-text-only/backup/before-start-svvjST/database.dump`. Inspect original package/admission/receipt records before recovery; do not regenerate identities for committed batches.
- Ownership: implementation complete; no delegate ownership or background process remains. Backlog, project state and handoff were updated by the same implementer. Earlier CP6 evidence remains in its [report](https://github.com/GamBug/TSA-Platform/blob/3e24c92/plans/reports/claude-261110-2301-cp6.md) and Git history.
