# Admin page

The local demo (`npm start` or `npm run demo:uni`) has one account that signs in: **`AdminBao`**, with the password the
owner chose on 2026-11-22. Students need no account: a click on one of the home's four cards gives the browser its own
guest, as on the public site. The synthetic Student A/B buttons are no longer shown and the old staff workspace has been removed; the
bare address `http://127.0.0.1:4180/` opens the student app. Decision:
[OPEN_DECISIONS 2026-11-22](../decisions/OPEN_DECISIONS.md#admin-account-and-local-admin-page--2026-11-22).

Open `http://127.0.0.1:4180/student/?page=admin`: the terminal prints it, and every student page outside a test has
a **Quản trị** button in its header.

On the public site the page is **view only** by default (`DEMO_LIVE_ADMIN_ENABLED=false`). When the owner opts in
with `DEMO_LIVE_ADMIN_ENABLED=true` on staging/live, the workbench unlocks full `AdminBao` live editing (publish,
withhold, move, bulk actions, **AI studio** with `GPT-` draft creation, inline batch
question editor, and 1-click **Update live exams** reload) and contributor (`SUB_ADMIN`) draft creation without any
local Jev/CLI calls (`ensurePool()`). The admin UI defaults to Vietnamese (`vi`) with a 1-click English (`EN`) toggle; since 2026-12-18 the AI studio,
accounts, feedback, coverage and publish panels are fully Vietnamese too, and on phones the admin tabs scroll sideways
in one row. The toolbar's **Gọn** button switches the admin tables to compact rows (32 px instead of at least 40 px) and
is remembered in the browser. The traffic page keeps its reading notes in one "Cách đọc số liệu" block and, in Vietnamese
mode, writes the chosen dates as day/month/year beside the browser's date inputs.
Decision: [OPEN_DECISIONS 2026-11-24](../decisions/OPEN_DECISIONS.md#question-ids-identical-images-three-states-ai-writers-and-the-view-only-public-admin--2026-11-24)
and [OPEN_DECISIONS 2026-12-10](../decisions/OPEN_DECISIONS.md#adr-011-live-web-non-technical-admin-and-contributor-workbench--2026-12-10).

On desktop, the admin page scrolls to about three screen heights, with the question rows flowing in the page (the
list scrolls on its own only beyond 300dvh, and only on 100-row pages), pagination above and below the rows, and
the open question detail pinned beside the list while scrolling. The admin toolbar combines tabs and actions.
Expand **Hệ thống** for traffic, health and account tools. On Coverage it also reveals the subject shortcuts. The **AI studio** is the
exception to page scroll: from 1024 px it fills the screen like a chat app, so the composer is always in view and only
the conversation scrolls.

## Shared Bank mode

Once [connected](PUBLIC_DEMO_RUNBOOK.md#shared-admin-bank), PC admin actions use the same Bank as live.
Local AI tools and chats stay on the PC. The PC polls every five seconds, and open admin pages check for changes
every three seconds. The sync indicator opens System. A live AI draft carries its review flag across both screens.
Shared mode requires manual publication on both screens, including for previously automated local chats. The live exam update remains a separate action.
Running exams keep their existing snapshot until the operator reloads the demo.

After the first successful connection the PC can show cached questions offline. Confirmed changes queue on disk.
A queued response means the server has yet to confirm the result. Check the Bank after reconnecting before retrying
a draft or publishing it. AI validation and uncached images need a connection. If the same question changed,
review the latest version in the Bank. Mark the latest conflict reviewed in System to archive the original request.
Apply a fresh change if needed. Use the live host for whole-folder inbox imports. Whole-Bank restore undo is
disabled while sharing. The following comparison describes standalone defaults.

## PC admin vs live admin

With `DEMO_LIVE_ADMIN_ENABLED=true` the live admin is the same workbench as on the PC — same tabs, question
actions, coverage, feedback, accounts and refresh — with these differences only:

| PC (local demo) | Live site (live admin on) |
|---|---|
| **Live site** tab: publishes this Bank and release to the public site | No **Live site** tab (publishing to live is a PC job). Instead, after live edits, **Update live exams** reloads the served exams |
| AI studio writers/reviewers: the signed-in agents on this computer (Claude Code, Codex, Antigravity, OpenAI) plus OpenRouter Free | Only **OpenRouter Free**; a banner says free-AI output must be checked carefully before publishing |
| Difficulty raters and Jev rate studio questions | Perplexity Decider V1.3 Free rates generated questions. Local Jev and CLI raters stay off |
| Web research and auto-publish toggles available | Both hidden (the server cannot honour them); auto-publish stays off |
| **Rate difficulty** and **Bank examples** can be switched | Rate difficulty defaults on and can be switched off. Bank examples stay locked off |
| Studio attachments up to 24 MB, also PDFs and text | Images only, 2 MB each, 4 MB per message (server security cap) |
| Publishing asks for a plain confirmation (plus the Free AI checkbox for a free-AI question) | Every publish (one question, selected questions, AI studio) and **Update live exams** shows a red **QUAN TRỌNG** notice and waits for one checkbox, “Tôi đã kiểm tra kỹ câu hỏi này” (“các câu hỏi này” for several); free-AI questions add the Free AI warning |
| Starts with the usual local AdminBao password | Refuses to start in writable mode without an explicit strong owner password set on the server |

Contributors (`SUB_ADMIN`) get the same AI studio in both places (they save its batches as drafts) and still cannot publish,
withhold, move or use **Update live exams** — the server answers 403. Evidence:
[live admin parity audit](../../plans/reports/live-admin-parity-261211-1741.md).

**Rechecking live publishes on the PC.** Each live AI draft saved to the Bank and each live change (publish, withhold, restore or move)
carries a live-publish tag — who changed it, when, and whether it came from the free AI API — that travels to the PC
automatically in shared mode or with `npm run bank:pull-live` in standalone mode. On the PC, the **All questions** list filter **Trên web — cần kiểm tra lại** shows
exactly those questions, each row carries a **Trên web** badge, and the open question shows a
**Đã kiểm tra lại** button: pressing it records the recheck (by you, at that time) and clears the row from the queue,
while the tag history stays. A newer live change queues the question again. See
[runbook](PUBLIC_DEMO_RUNBOOK.md#live-and-pc-both-publish).

## What the admin can do

| Tab | What it does |
|---|---|
| **All questions** | Every question version in the Bank in three states: **DRAFT** (including versions waiting for Publish), **APPROVED** (an older approved version is marked superseded) and **QUARANTINED** (withheld). Each question shows its **id**: the exchange id of an imported question (`MATH-S261122A-000031`), otherwise `Q-` and 8 hex digits (`Q-08EBF611`), and its difficulty in colour: EASY green, MEDIUM amber, HARD red, unrated grey. Each image shows its library code (`IMG-GEO-000123`) under the picture and in the detail. Filter by section, state, type, difficulty, author/batch, missing explanation, and live drafts and changes awaiting a PC recheck (**Trên web — cần kiểm tra lại**); search text, question id, image code or taxonomy. Pages: first, previous, numbered pages, next, last, **Go to page** and 25, 50 or 100 per page. On the local real Bank, **Change status or section** changes the open question (below). |
| **Coverage** | Served questions per section by type and level against the targets, and the plan of the next batch. See [Coverage and gap planning](#coverage-and-gap-planning). |
| **Đề gốc** (Original papers) | The owner's original papers ([ADR-017](../decisions/OPEN_DECISIONS.md#adr-017--original-papers-as-pre-made-tests-approved-2026-12-18)), one row per section: filled slots, gaps, substitutes, slots whose question can no longer be served and the publication students see. On a writable Bank: **Lấp ô** (fill a slot), **Đăng** (publish) and **Rút đề** (withdraw); **Nhờ AI viết câu bù** opens the AI studio with a request for the missing slots; **Ghép đề mới** puts a pre-made full test together. See [Original papers](#original-papers). Owner only; absent on the view-only site. |
| **AI studio** | A chat with an AI writer for new questions or transcriptions; the platform checks, repairs, rates and AI-reviews every batch, then you press **Publish** (or the chat publishes on its own when **Auto-publish** is on). See [AI studio](#ai-studio) below. |
| **Live site** | Publish the local Bank and this release to the public demo (below). Shown only on the local demo with the real Bank. |
| **Lịch sử thay đổi** | The audit log in plain language with undo (below). Owner only. |

The **New question** composer and the **My drafts** tab were removed on the owner's request of 2026-12-12; new
questions come from the AI studio, and drafts are found in **All questions** with the DRAFT state filter.

The **Import & publish** tab is gone (owner decision of 2026-12-08: the AI studio replaces the ChatGPT inbox). Files
from the ChatGPT Projects still import from the terminal with `npm run questions:inbox`
([guide](CHATGPT_QUESTION_INBOX.md)); its routes stay on the server for that path and for the tests.

## Original papers

A pre-made test ("Đề soạn sẵn") is one section of an original paper, in the paper's own order. A section can be published
only when every slot holds an approved question that tests may serve; a gap (a question missing from the source, withheld
or no longer servable) is filled with a substitute, written in the AI studio or by hand and approved like any new
question. Every change is a dry run first, then a confirmation; the owner command backs the Bank up before it writes, and
the change history records it (`PAPER_FILL`, `PAPER_PUBLISH`, `PAPER_WITHDRAW`, `FULL_TEST_ADD`, `FULL_TEST_REMOVE`) with the usual undo of the latest change.

- **Lấp ô** takes the slot and an approved question: its id from **All questions** (`Q-…` or an exchange id; the newest
  approved version is used) or a version id. The database refuses a draft, a withheld question, a question of another section and a
  question already in the section.
- **Đăng** publishes a complete section. Students see it under "Đề soạn sẵn" only where the server runs with
  `DEMO_PAPERS_ENABLED=true` ([runbook](PUBLIC_DEMO_RUNBOOK.md#pre-made-tests)); publishing an unchanged section again
  keeps its publication.
- **Rút đề** asks for a reason and stops new attempts on the section; past attempts stay readable.
- **Full đề soạn sẵn (ghép tay)**: **Ghép đề mới** takes the name students see and one published Math, Reading and Science paper
  ([ADR-019](../decisions/OPEN_DECISIONS.md#adr-019--hand-picked-full-tests-approved-2026-12-22)). Students choose from this list; without
  any, they are offered the random full test only. A full test uses the current publication of its papers and is hidden while one of its
  sections is not published. To change one, withdraw it and put a new one together.

In shared-Bank mode the PC page sends these changes to the server Bank like any other change. The same actions run in a
terminal on the machine that holds the Bank (`TRACK_B_DATA_DIRECTORY`, default `.local/track-b`); the CLI refuses the PC's
retained Bank in shared-Bank mode:

```sh
npm run bank:papers -- apply [--confirm "PAPERS n SLOTS m"]     # register the papers of data/original-papers.json
npm run bank:papers -- status [--paper CODE]                    # gaps, substitutes, unservable slots, publication (read only)
npm run bank:papers -- fill --paper CODE --section MATH --ordinal 40 --version <version id> [--confirm "FILL CODE MATH 40"]
npm run bank:papers -- publish --paper CODE --section MATH [--confirm "PUBLISH CODE MATH"]
npm run bank:papers -- withdraw --paper CODE --section MATH --reason "..." [--confirm "WITHDRAW CODE MATH"]
npm run bank:papers -- full-add --name "Full đề 01" --math CODE --reading CODE --science CODE [--confirm "FULL-ADD ..."]
npm run bank:papers -- full-remove --test <full test id> --reason "..." [--confirm "FULL-REMOVE <full test id>"]
```

Re-running `apply` with the whole registry writes only what changed: a gap filled with a substitute stays filled while the
source still has no usable question for it, and the dry run counts it under "substitutes kept".

## Health strip and change history

Open **Hệ thống** (System) for Bank details, refresh, account tools and health. Pending live updates stay in the toolbar. Each item
appears only where this demo can measure it: Bank changes waiting for **Cập nhật đề thi trực tuyến** and students
currently in an exam (live-writable demo), live publishes not yet rechecked on the PC, and the time of the last Bank backup (rolling retention keeps the newest 20 backups and one per day for 7 days).

The **Lịch sử thay đổi** tab (owner only) reads the append-only audit log as plain sentences — who did what to which
question and when — filterable by actor and by kind of change. Undo works two ways, always behind the red important
notice with one checkbox, and every undo is itself logged and (on the live site) tagged for the PC recheck:

- **Newest Bank change:** restore the backup the change took right before it ran (recorded for changes made from the
  question page, bulk actions, whole-pool publish, inbox import and pool setup). Because it is the newest change,
  nothing made afterwards is lost. The button disappears when that backup has been pruned.
- **Older single-question changes:** the reverse action — publish becomes withhold, withhold becomes restore (the
  question returns as a draft awaiting publication), restore becomes withhold, and a move goes back when the old
  section was recorded. Bulk changes and AI-studio publishes record no single-question reverse, so they offer none.

A question without a reading passage cannot move to Science: every Science question needs its passage.

When a **Cập nhật đề thi trực tuyến** reload already happened after the change, the confirmation says students will
see the undone state only after the next reload.

## Publish to the public demo

Start the local demo from a terminal with the owner's deploy key loaded into its SSH agent (`ssh-add`).
Open the **Live site** tab. **Check** verifies the live release, local offerings and Bank snapshot and prints the
planned changes. **Publish to live** asks you to type `PUBLISH TO LIVE` and shows progress through release, Bank upload
and public verification. Publishing clears guest attempts in progress. Use the
[public demo runbook](PUBLIC_DEMO_RUNBOOK.md#publish-a-release-and-bank) for the CLI and rollback.

## AI studio

The **AI studio** tab replaces the manual ChatGPT Projects (owner request and decisions of 2026-11-24,
[OPEN_DECISIONS](../decisions/OPEN_DECISIONS.md#ai-studio-chat-writer-and-reviewer-agents-on-the-admin-page--2026-11-24)).
It runs only on the owner's computer (`npm start`), with the agents signed in there: Claude Code (`claude`),
Codex (`codex`), Antigravity (`agy`), or OpenAI with `OPENAI_API_KEY`. The subscriptions pay; there is no API cost
for the three agents.

The studio is laid out like a chat app: the chat list on the left (**New chat**, **What is the Bank missing?**, recent
chats), the conversation in a centred column with the composer at the bottom (a new chat opens with the composer in
the middle and request ideas under it), and **Chat settings** on the right. The **Settings** button in the chat header
and the panel icon fold either side panel away; the choice is remembered on that computer. Below 1024 px (the list)
and 1280 px (the settings) the panels open over the conversation.

1. **New chat**, then the chat settings, in groups: **Chat** (subject, **Question types**); **Agents** (**Writer** and
   **Reviewer**: agent, model and effort, read from each agent's own model list; the reviewer is a different agent by
   default); **Quality** (**Rate the difficulty**, **Fill the Bank's gaps**); **Sources** (**Web research**, **Learn
   from the Bank**: matching real questions of the subject, whole passages for Reading and Science, go into the
   writer's prompt); **Publishing** (**Auto-publish**, off by default). The conversation's header names the chat's
   subject in its colour.
2. Type the request in your own words ("1 bài đọc 900 từ về năng lượng tái tạo, 10 câu hỏi"), or attach exam pages,
   photos, a PDF or text (up to 10 files, 24 MB per message) to have them copied as questions with their key. A
   question that is not a request ("which topics are missing?") gets a plain answer.
3. The platform then works without you; the chat shows each step and has **Stop**:
   - the writer's batch gets the assigned batch id and ids and the fixed fields (scoring, status, timestamps);
   - a batch of five or more new questions whose type mix is off is sent back once (a request for particular types
     wins: the writer may resend it unchanged);
   - the validator, the chat's allowed types, plain-text labels and a dry run against the Bank find problems, which go
     back to the writer automatically (up to 3 rounds in all);
   - a figure the batch needs is drawn by the writer with Python in its sandbox, or by another agent;
   - the reviewer solves every question blind and checks key, single correct answer, passage support, data, Vietnamese,
     level and figures; questions it does not pass go back to the writer, and those still failing after the last round
     are dropped and listed.
4. The batch appears with every question (open one to see options, key, explanation and the reviewer's note).
   **Publish N questions** saves it as drafts (backup first) and publishes exactly those versions; **Save as drafts
   only** stops after saving. A passage is published only whole; a question that copies one already in the Bank stays a
   draft with its passage. Ask for changes in the chat before publishing: the writer revises the same batch.
5. **Review drafts** (in the chat settings) lets the reviewer check drafts of the test pool already in the Bank, for example
   files imported through the inbox; publish the passages that passed with one click.

The All questions list marks reviewed versions (**AI-checked ✓** or the verdict), and the state filter has
"DRAFT, AI-checked ✓". Failures read as sentences with a next step (**Try again**, **Choose another agent**, **Let the
writer fix it**): for example an agent that is not signed in names the command to run. Chats are kept in
`.local/ai-studio/` (attachments, batches and figures included) and survive a restart; a run interrupted by a restart
says so and offers **Try again**.

### Question types and sections

**Question types** (chat settings) sets what a new batch holds:

| Setting | A batch of 10 |
|---|---|
| **TSA mix** (default) | Math: 3 single choice, 2 Đúng/Sai, 3 typed number, 1 fill-in, 1 drag-and-drop. Reading: 4 single, 2 Đúng/Sai, 1 multiple, 1 fill-in, 2 drag-and-drop. Science: 3 single, 2 Đúng/Sai, 1 multiple, 2 typed number, 1 fill-in, 1 drag-and-drop. |
| **Test-ready** | 6 single choice, 3 Đúng/Sai, 1 multiple choice. |

The shares live in [coverage-targets.mjs](../../src/local/admin/coverage-targets.mjs); HUST publishes none, so they are
a practice choice. Transcriptions keep the source's types under either setting.

### Coverage and gap planning

The **Coverage** charts count filled slots by difficulty, capping each type at its own target. Pending and unrated
questions do not fill slots. Below the charts, each section has a table of question type by level (EASY, MEDIUM, HARD, unrated): each cell is
"served/target", with pending questions (written in a chat but not published) in brackets, a thin bar of the share
served in the level's colour, and, while questions are missing, a shaded background and "n missing" ("thiếu n"). Under it: the test-shaped passage sets of Reading and Science (at least 3 types, one of them
fill-in, typed or drag-and-drop, every question rated, levels within one question of 4:3:3), tests of stock without
repeats, and the plan of the next batch. Targets (owner decision D5, 2026-12-06): 6 tests of stock per section, the type
shares above and levels 4:3:3; levels are the AI difficulty ratings, else the author's label.

With **Fill the Bank's gaps** on (chat settings, default), each batch is planned from these deficits: a numbered list of
type and level slots in "This batch". The platform checks the returned batch against the plan (types and levels, within
one question each) and sends it back once with a PLAN message; an owner message that names types, levels or counts
still wins. Limits: a Math batch holds at most 5 HARD and at least 2 of each level in 10; a Reading or Science passage
keeps its test shape and moves at most one question per passage toward the largest type deficit and toward HARD. The
batch card shows the plan against the accepted batch.

**Thinking demand** ([THINKING_DEMAND.md](ai-studio/THINKING_DEMAND.md)). The writer (default: the strongest model of
its provider at high effort) reads the thinking-demand rules; a Reading passage gets a blueprint (least used first). A
deterministic lint refuses stems that name a paragraph (more than 2 per passage, or any MEDIUM or HARD one), a Reading
skill mix heavy on detail, HARD questions whose explanation names fewer than two paragraphs and passages outside
800-1,000 words; the reviewer reports where each paragraph's main idea sits, and a passage with more than 2
first-sentence paragraphs is sent back. Locally, with **Rate the difficulty** on (default), two raters (Claude Sonnet and
Gemini 4 Hydrogen in Antigravity) rate each new question, and Jev rates it too when the demo was started with
`OPENROUTER_API_KEY` (owner decision of 2026-12-08, [details](DIFFICULTY_RATINGS.md#jev-in-the-ai-studio)): Jev's
vote decides a one-level split (without Jev, Claude Opus is the third rater), and Jev's level stands alone when the two
raters cannot run; EASY against HARD stays with you. A question rated below its slot gets one "make it harder" round,
then keeps the rated level, which is the level saved in the Bank. Each of these is asked once; what remains is shown on
the batch card, with every rater's level in colour, Jev's confidence and, under **Rate the difficulty**, Jev's state
and spending. When the decided level differs from the writer's label, the label is shown struck through beside it.
After a writer round only the questions whose content changed are rated and reviewed again. Jev's line reads "Jev:
off — <reason>" when its budget setting or spending ledger cannot be used, "budget is $0" for a zero budget and
"budget reached" once the spending reaches the budget.

**Fill the biggest gap** opens a new chat for the section with the planned request written in, to edit and send.
**Fill N batches** runs N planned batches one after another in a new chat, re-planning before each; it stops at
**Stop**, at the first failure (an agent's usage limit too) or when the writer answers without a batch. Auto-publish
keeps the chat's own switch and is off by default. The Coverage tab and its routes (`GET /local/admin/coverage`,
`POST /local/admin/ai/session/fill`) exist only on the local demo.

**What students see.** Since 2026-11-29 the section tests and the full test deliver all six types
([ADR-009](../decisions/OPEN_DECISIONS.md#adr-009--mixed-question-types-in-the-section-tests-and-the-full-test-approved-2026-11-29)),
whole passages included, each question worth 1 point (a fill-in or drag-and-drop question only when every blank or row is
right). **Test-ready** now only means "choice types only". The full test draws from one taxonomy, the combined
simulation taxonomy, so a typed question reaches the full test only when it is filed there.

**Sections.** The subject of a chat decides where a batch is saved, and the chat corrects a wrong subject itself (owner
request of 2026-12-08). When your message plainly asks for another subject's questions ("Viết 10 câu Toán về hàm
số" in a Reading chat), the chat switches to that subject before the writer starts and says so in a notice. Only the
head of the message counts: its first line up to the first colon, so pasted material never moves the chat. The head
asks for a subject when it frames it as a request: the full TSA name ("tư duy toán học"), a question word right before
it ("câu Toán", "môn Khoa học", "phần Đọc hiểu"), an English noun right after it ("Math questions"), "bài đọc" for
Reading, or the subject alone or first before a comma, dash or colon ("Toán, 10 câu hàm số"). "Bài toán", "tính
toán" and "thanh toán" ask for nothing, and a head that names two subjects asks for neither. When the
writer's batch still belongs to another subject (the writer says so, or a Math batch carries a text of 300 words or
more), the chat switches once and the writer writes again for that subject. A second mismatch, or one in a gap-filling
batch, stops with a message and saves nothing. To undo a switch, change the subject in the chat settings.

Claude Code draws figures only inside its own sandbox, which needs `bubblewrap` and `socat`
(`sudo apt install bubblewrap socat`); until then Codex or Antigravity draws them. The writer and reviewer
instructions are [WRITER.md](ai-studio/WRITER.md) and [REVIEWER.md](ai-studio/REVIEWER.md); they reuse the format
files of the [ChatGPT Projects](chatgpt-projects/README.md), which stay as a manual fallback.

### Changing one question

**Change status or section** works on the latest version of the open question, as a check first (writes nothing) and
then **Confirm** with the printed phrase. Each confirmed change backs up the Bank and runs
`npm run bank:question` ([`scripts/question-change.mjs`](../../scripts/question-change.mjs)), the same owner workflow
as publication:

| Action | From | Result |
|---|---|---|
| **Publish** | DRAFT | Approved and served, with the same rights, checks and approval as the owner's publication (a question with a shared passage is published with its passage: use **Review drafts** in the AI studio or `npm run bank:owner-publish`). |
| **Withhold** (with a reason) | DRAFT, APPROVED | QUARANTINED: no longer served; tests already built with it are held. |
| **Back to draft** | QUARANTINED | DRAFT again, still not served. Check it, then press **Publish**: a withheld question never goes straight back to APPROVED. |
| **Move** to another section | DRAFT, APPROVED | A new version in that section; the old version stays as history. A published question is replaced at once; a draft stays a draft for **Publish**. |

Question versions are immutable, so nothing is edited in place. A move takes the new section's domain and skill in the
question's own taxonomy version when it has that section; a question of a single-subject corpus taxonomy goes to the
real-content taxonomy version that already serves the most questions in that section (the check names it). Practice-pool
questions stay in the pool and real content stays out of it. A question with a shared passage cannot be moved on its
own. **No duplicates:** a move is refused when an identical question is already in the target section; withhold this
one instead.
A move preview runs the workflow and approval checks in a transaction that is rolled back. A published question with
a confirmed equivalent fails the singleton check. A confirmed move commits the new version only if every required
check succeeds.

**One test pool (owner decision D1, 2026-12-06).** New batches go to the taxonomy the real tests use, "TSA simulation
taxonomy v1"; set `TSA_IMPORT_TARGET=practice-pool` to keep them in the separate practice pool (also the fallback when
no test pool exists). Served questions move there from the terminal as new versions of the same questions:
`npm run bank:question -- --taxonomy-version <test pool> --from-taxonomy <uuid> [--section MATH] [--types NUMERIC_RESPONSE,CLOZE,MATCHING]`
(or `--version <uuid>` for one question; a passage moves whole). The dry run lists what moves, what is skipped and why
(an identical question already in the test pool, a passage not served whole), and the served stock per section before
and after; the command refuses to commit if that stock would change. Moved questions keep their difficulty ratings;
`npm run bank:question -- --carry-ratings` repairs versions moved before ratings were carried.

Saving and publication from the page run the same owner commands as the terminal (`npm run questions:inbox` and
`npm run bank:owner-publish -- --taxonomy-version <test pool>`), one at a time, on the owner's retained Bank
(`.local/track-b`). Each command backs up the Bank before it writes. Nothing is approved without the admin pressing
**Publish** (with the confirmation phrase where one is asked), except the batches of a chat whose **Auto-publish**
switch the owner turned on.

The running demo serves the copy it made at start, so students see newly published questions **after the demo
restarts** (or after `bash infra/server/upload-bank.sh` and a server restart, for the public site). The **All
questions** tab re-reads the retained Bank after each saving or publication, so the admin sees new drafts at once.

In rehearsal mode (`npm run demo:uni:rehearsal`) the admin can browse the synthetic Bank, but saving and publication
are disabled (the studio says so: its batches need the real Bank to be saved).

### OpenRouter Free

Writer and reviewer stay on the default `openrouter/free` (OpenRouter picks the model); a pinned `:free` model can be
chosen in the chat settings. Contributors see the remaining allowance. AdminBao has no site daily cap.
All calls count toward the shared contributor limit. The cost breaker and OpenRouter limits apply to everyone.

**Rate difficulty** on the live site uses [Perplexity Decider V1.3 Free](https://openrouter.ai/perplexity/pplx-decider-v1.3:free)
through the Decisions API. Each final generated question costs one additional free request. It uses the local Jev
rubric and text view, including the passage when present. It does not see figures. The studio checks endpoint prices
before each batch and retains the writer's label when a score is unavailable. Transcriptions skip this rating.
Ratings are provisional. Review the content and levels manually. Saving a live AI question to the Bank flags it for
recheck even when rating is disabled or unavailable.

## Settings

| Variable | Effect |
|---|---|
| `DEMO_ADMIN_PASSWORD` | Replaces the admin password for this run (the automated checks use it). |
| `OPENAI_API_KEY` | Adds OpenAI as an AI studio writer. Paid by the owner's OpenAI account; the key is never sent to the student pages or to the import commands. Codex, Claude Code and Antigravity need no setting: the page finds them on `PATH` (restart the demo after installing one). |
| `OPENAI_MODEL` | The OpenAI model; default `gpt-5-mini` (REQUIRES_VERIFICATION: it must exist for the owner's account). |
| `OPENROUTER_FREE_API_KEY` | Turns on **OpenRouter Free** in the AI studio (the only AI on the live site). Use a key with a $0 credit limit. |
| `OPENROUTER_FREE_DAILY_LIMIT`, `OPENROUTER_FREE_USER_DAILY_LIMIT` | Free calls the site allows in one UTC day, shared (default 45) and per contributor (default 15). |
| `OPENROUTER_API_KEY` | Turns on Jev as the studio's difficulty rater (the owner's OpenRouter key with its $1 limit; [details](DIFFICULTY_RATINGS.md#jev-in-the-ai-studio)). Never sent to the pages, the agents or any other command. |
| `JEV_BUDGET_USD` | The most Jev may spend, a plain dollar amount with a dot (`0.25`), counted across restarts in `.local/ai-studio/jev-usage.json`; default 0.90. Any other value sets the budget to $0: Jev stays off and the studio says why. |
| `TSA_AI_STUDIO_DIRECTORY` | The AI studio's folder (chats, `reviews.json`, `jev-usage.json`); default `.local/ai-studio`. The browser checks point it at a throwaway folder. |

```bash
OPENAI_API_KEY=sk-... OPENAI_MODEL=<model> npm start
OPENROUTER_API_KEY=<the owner's key> npm start    # Jev rates the studio's new questions
```

`npm start` (and `npm run demo:uni`) also reads these variables from a `.env` file in the project folder, if there is
one (owner request of 2026-12-08). Git ignores `.env`, so the key stays on this computer; a variable set in the shell
wins over the file. Write one `NAME=value` per line, for example `OPENROUTER_API_KEY=` followed by the key, and restart
the demo after a change. The automated checks start the demo without this file.

## Security

- The password is stored as a scrypt hash in `src/local/admin/admin-auth.mjs`; sessions are in memory, last 8 hours and
  end when the demo stops. Five wrong passwords from one address lock that address for 15 minutes; 50 from all
  addresses together lock every sign-in for 15 minutes.
- The session cookie is `HttpOnly`, `SameSite=Strict` and limited to `/local/admin/` (and `Secure` on the public
  site). Every change also needs the page's CSRF token and the loopback `Origin`.
- An AI agent runs as a separate process without a shell, in its own temporary directory that holds only the prompt,
  the attachments and a figures folder, with the demo's password, the OpenAI key and the OpenRouter key removed from its
  environment. Jev's variables are also removed from the PostgreSQL programs, the import commands and every command of
  the live publish, Git included, so only the studio's Jev requests use the OpenRouter key; the PostgreSQL programs and
  the import commands also run without the demo's password and the OpenAI key. Codex runs
  in its read-only sandbox (workspace-write when it draws figures), Antigravity in its sandbox, Claude Code with only
  read and web tools (Bash and Write only when its sandbox is available). Its reply is data: it is validated, checked
  against the Bank and reviewed before anything is saved, and nothing is published without Publish or the chat's
  Auto-publish switch.
- The question list carries no keys. A question's key and explanation are sent only when the admin opens it.
- The Bank snapshot is read with the database owner connection at start, before requests are served, or from the
  retained Bank after an admin job. Request handlers hold no connection that can read keys.

## Checks

```bash
node --test tests/ai/jev-rater.test.mjs tests/ai/studio-section.test.mjs   # Jev requests, budget and ledger; the subject a message asks for
node --test tests/ai/child-environment.test.mjs tests/ai/question-change-message.test.mjs   # keys kept from child processes; the Publish refusal
npm --prefix apps/candidate-web test    # page numbers, the difficulty filter, amber text, Jev's line (no build; part of verify:student)
npm run test:admin                      # account, jobs, ZIP upload, AI generation and the AI studio (fake agents, fake Jev), rehearsal demo
npm run test:question-change            # publish, withhold, back to draft, publish again and move on a disposable Bank
node --test tests/integration/local/uni-demo-public.test.mjs   # public mode, including the view-only admin
npm run test:question-inbox             # inbox import, including figure files registered and attached
npm run test:demo:uni:browser           # Chromium: cards, guest start, practice, full test, admin sign-in, tabs, filters, pages, level colours,
                                        # the studio on a throwaway folder (Jev, struck writer label, layout) and the Live site tab (answered in the browser)
```
