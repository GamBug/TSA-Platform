# Review of the uncommitted UI upgrade — 2026-12-08 18:46

Seven read-only reviewers (student app, admin page, studio backend, security, test integrity, accessibility and language, completeness), each finding checked by a skeptic that tried to refute it. Reported 30, confirmed 29. Known issues K1-K12 (listed in the plan) were excluded from the review.

## [high] student-app SA-1: After submitting (or running out of time on) the full test, the result page is often replaced by the full-test home

- Where: `apps/candidate-web/src/App.tsx:237`
- Problem: App now re-renders while the full test runs: SimulationScreen's layout effect calls onFocusChange(true) when the test becomes IN_PROGRESS and onFocusChange(false) when it leaves it. On every App render, `sessionLost` (App.tsx:237, a plain arrow defined after the admin/about early returns) is a new function and is passed as `onSessionLost` (line 261). That gives SimulationScreen a new `fail` (useCallback deps [onSessionLost], lines 67-71), then a new `home` (deps [fail, load], lines 96-103), and `useEffect(() => { void home() }, [home])` (line 105) runs home() again. Line 101 of home() treats only CREATED/IN_PROGRESS/SUBMITTED/EXPIRED as active and otherwise calls `setView(null)`. Grading is
- Fix: Make the callback stable and declare it with the other hooks above the `if (adminPage)` early return: `const sessionLost = useCallback((message: string) => toEntry(notice(message)), [toEntry])`. The control run confirms this alone keeps the result page. Also harden SimulationScreen so its mount effect does not depend on a prop's identity. Keep onSessionLost in a ref (`const lost = useRef(onSessionLost); useEffect(() => { lost.current = onSessionLost })`) and call lost.current inside `fail`, so `fail` and `home` stay stable and home() runs once on mount. Add a browser-suite check in verify-student-web-browser.mjs and verify-uni-demo-browser.mjs. After `result` appears, wait past one 2 s poll

## [medium] studio-backend SA-1: Unchanged questions are rated again after every writer round, so Jev is paid twice

- Where: `src/local/admin/ai-studio.mjs:524`
- Problem: rateBatch reuses a question's rating only when questionHash(question, passage) has not changed (line 524). questionHash hashes the whole question JSON (ai-review.mjs:13-14). Every writer reply goes back through normalizeExchange with `now: now()` (line 654), and that rewrites metadata.created_at and metadata.updated_at on every question to the current second (exchange-normalize.mjs:55, 86). In production, writer rounds are minutes apart. So after the "harder" round, or any fix round that follows a rating, every question has a new hash. The whole batch then goes to Jev again, and also to both raters and the reviewer. The integration tests check for "Jev rates the changed questions again" (ai-
- Fix: 1. Stamp a turn once: at the start of writeTurn take `const stamp = now()` and pass `now: stamp` to every normalizeExchange call in absorb. Alternatively, exclude metadata from questionHash. Either change also fixes the review cache (reviewHashes). 2. Make jevBatch's clock move forward so the tests cannot pass by accident. Adjust the first Jev test's `lastAt` assertion to the ticking value. 3. Compute the not-both-raters and 'did not answer' outcome notes over the whole document, counting decidedBy 'jev' and undecided questions from the cache after each pass. Today they count only `todo`; otherwise a re-rated subset overwrites ratingNote with 'Jev decided the levels alone' while earlier unra

## [medium] test-integrity SA-1: The 'a gap fill never moves the chat' check cannot fail

- Where: `tests/integration/local/ai-studio.test.mjs:681`
- Problem: This block claims to prove B3.2 (gap-fill and queued batches never switch the chat), but neither switch path can fire in it. The fill text is planRequestText(plan) = 'Write N new Reading questions …', which names the chat's own section. The fake writer answers every prompt without 'Subject: MATH.' with the Reading EXAMPLE, so there is no section mismatch. The assertions (section stays READING, no new info notice) hold whatever the code does.
- Fix: In the request test, make the fake writer answer the fill prompt (it contains "that fill the Bank's largest gaps") with a Math batch. Assert: section stays READING, no new info notice, the last message is the error notice 'This material belongs to Math, but the chat is set to Reading. Nothing was saved. Change the subject in the chat settings to Math and press Try again.' with actions ['settings','retry'], and exactly one writer call for the fill.

## [medium] test-integrity SA-2: No test checks that Jev's answer leaves an EASY-against-HARD split with the owner

- Where: `tests/integration/local/ai-studio.test.mjs:407`
- Problem: The owner decided on 2026-12-08 that NEEDS_OWNER (EASY against HARD) stays with the owner even when Jev answered (plan B2: 'Jev does not override it'). Every studio Jev test builds its disagreements with splitOnMedium (line 375), which is always a one-level MEDIUM/EASY split. No studio test has the two raters disagree EASY against HARD while Jev answers. NEEDS_OWNER is asserted only for decide() alone (tests/ai/difficulty-rating.test.mjs:66-68), not for the studio rule that combines it with Jev.
- Fix: Add a jevBatch test whose raters return M1 (claude) and M3 (agy) for the MEDIUM-labelled questions while Jev answers. Assert: rating.status 'NEEDS_OWNER', rating.level null, decidedBy 'ensemble', difficulty still the writer's label, raters roles 'A,B,J', and no call with 'opus' in calls.raters.

## [medium] test-integrity SA-4: Uncovered acceptance criterion: Live site tab, badge colours, and studio and coverage badges

- Where: `plans/261208-1632-ui-upgrade/plan.md:77`
- Problem: The admin criterion asks for a Live site tab when the live publish is available, and coloured difficulty badges in the list, detail, studio and coverage. The suites assert only that the Live site tab is absent in a rehearsal; no test has livePublish true. Badge checks read data-level only; no colour or class is asserted. The coverage tab is only opened (its admin-coverage container appears). No suite renders a studio batch card, so its level badges are never exercised.
- Fix: In the uni-demo browser suite, stub GET /local/admin/overview with livePublish true (a CDP Fetch.requestPaused rule or a published-mode fixture). Assert that admin-tab-live is listed and opens admin-live. Assert the computed colour or class of admin-difficulty and of the coverage header LevelBadges (all three levels render there whatever the data). Render a saved studio batch from a disposable studio directory and assert its studio-level badges.

## [low] student-app SA-2: Home full-test card re-enables every card while the browser is still navigating to the full test

- Where: `apps/candidate-web/src/App.tsx:197`
- Problem: openFullTest starts the guest and calls window.location.assign(modeHref('simulation')). The `finally` block then resets busy and opening right away. The navigation is asynchronous: the old document stays interactive until the new page commits. So the 'Đang mở bài thi…' status and the card's opening state disappear, and all cards become clickable again, while the page is still loading.
- Fix: Keep the opening state after a successful navigation: `try { await ensureSession() } catch (error) { setView({ name: 'cards', message: failure(error) }); setBusy(false); setOpening(null); return }` `window.location.assign(modeHref('simulation'))` with no reset after the assign. So that a Back navigation from the back/forward cache does not show a stuck deck, add `useEffect(() => { const reset = (event: PageTransitionEvent) => { if (event.persisted) { setBusy(false); setOpening(null) } }; window.addEventListener('pageshow', reset); return () => window.removeEventListener('pageshow', reset) }, [])`.

## [low] student-app SA-3: 'Đang mở bài thi…' is announced and all cards dim while signing out (and during the A/B sign-in catalog load)

- Where: `apps/candidate-web/src/components/MagicCards.tsx:222`
- Problem: DeckStatus and the cards' disabled/busy state both read App's generic `busy` flag. logout() (App.tsx:131-137) and login() also set that flag. The home or 'Thi từng phần' page therefore shows and announces (role=status) 'Đang mở bài thi…' and dims every card while the visitor is signing out. After an A/B sign-in, the same happens until showCards' catalog request returns.
- Fix: Show the status text only while a test is actually being opened. Pass `opening !== null` to DeckStatus in HomeScreen and CatalogScreen, or give DeckStatus a separate `opening` prop, and keep `busy` only for disabling the cards. Alternatively, give logout and login their own flag (for example `signingOut`, with 'Đang đăng xuất…' or no status text) instead of reusing `busy`.

## [low] admin-page SA-1: Jev status line says "Jev: on" when the budget is 0, and Jev can never rate

- Where: `apps/candidate-web/src/screens/AiStudio.tsx:133`
- Problem: JevLine adds " — budget reached" only when `budget > 0 && spent >= budget`. The server accepts JEV_BUDGET_USD=0 as a real budget (jev-rater.mjs line 113 keeps any finite value >= 0). rate() then refuses every call because spentUsd >= budget (line 172). The settings therefore say Jev is on while Jev rates nothing.
- Fix: In JevLine, use the server's rule instead of the `budget > 0` guard. Keep the defence against a missing field: `const budget = Number(jev.budgetUsd); const reached = Number.isFinite(budget) && spent >= budget`. When reached, show ' — budget reached' (or 'Jev: off — budget is $0' when budget === 0). Format the budget the way the server does: `budget.toFixed(budget < 0.01 ? 4 : 2)`.

## [low] admin-page SA-2: Question detail says "not rated" next to an AI-rated badge for versions the studio rated

- Where: `apps/candidate-web/src/screens/AdminScreen.tsx:416`
- Problem: For a version the AI studio saved with a decided level, detailDifficulty() turns the AUTHOR level into source 'AI'. The badge tooltip then says "HARD · AI-rated, medium confidence". The text beside it comes from difficultyLine(detail), which reads only the Bank's own rating row (detail.rating). The studio never writes that row, so the text says "Target HARD · not rated". The line below then says "Rated in the AI studio: HARD · …". The same Difficulty field contradicts itself.
- Fix: Let difficultyLine see the studio rating. Widen its parameter to Pick<QuestionDetail, 'difficulty' | 'rating' | 'studioRating'>. When rating is null and studioRating?.level is set, return `${target} · rated in the AI studio` (or `${target} · no Bank rating`) instead of 'not rated'. A smaller alternative: in QuestionPanel, drop the '· not rated' suffix when StudioRatingLine renders.

## [low] studio-backend SA-2: Jev's spending limit ignores bad input: a bad JEV_BUDGET_USD becomes $0.90, and an unreadable ledger counts as $0 spent

- Where: `src/local/admin/jev-rater.mjs:113`
- Problem: If JEV_BUDGET_USD is set but is not a number, or is negative, the code silently uses the $0.90 default (lines 112-113). That default is the most the owner's key allows. If the ledger file cannot be parsed (truncated, edited by hand, wrong field types), lines 115-120 swallow the error and start from $0 spent. The next answered request then overwrites the file with the new small total, so the old record is gone. No note or status says the limit was replaced. The test file even fixes this behaviour: jev-rater.test.mjs:108-110 expects '-1' and 'lots' to become 0.9.
- Fix: Budget: if JEV_BUDGET_USD is non-blank but not a finite number of at least 0, set the budget to 0 so Jev refuses. Add a note that names the variable and the expected format, for example '0.25 with a dot', and never include the key. Let status() expose the problem as an additive admin field. Ledger: only ENOENT starts from $0. If the file cannot be read, does not parse, or has the wrong field types, mark the ledger unreadable. rate() then refuses with a note such as "Jev's spending ledger cannot be read; fix or remove .local/ai-studio/jev-usage.json", and persist() never overwrites the file. Failing closed by treating the spending as equal to the budget also works. Tests: update jev-rater.tes

## [low] studio-backend SA-3: Studio ratings are saved to reviews.json in place; a half-written file stops the studio and the demo at the next start

- Where: `src/local/admin/ai-studio.mjs:209`
- Problem: saveReviews writes reviews.json with a plain writeFile (line 209), which empties the file and then writes it. session.json and the new Jev ledger use a temp file plus rename instead. This change makes reviews.json the only place that keeps the studio's decided level for each saved version (rating, raters, Jev), and saveReviews now runs even when a batch has no review. The file can be left as invalid JSON two ways: a write cut off half-way, or two saveReviews calls that overlap (one chat's publishTurn and another chat's draftReviewTurn), because two in-place writes of different lengths can interleave. At the next start, `readFile(...).then(JSON.parse, () => ({}))` (line 181) rejects, since th
- Fix: Write reviews.json the way save() writes session.json: a temp file in the same folder, then rename. Run saveReviews calls one at a time through a promise chain, as the Jev ledger's `writing` chain does. On load, ENOENT gives {}. A read or parse error moves the file aside (reviews.json.corrupt-<time>), records a warning, and starts empty, so `loaded` never rejects unhandled and no data is destroyed. Add an offline test that starts a studio on a torn reviews.json and expects list() to resolve and the corrupt copy to be kept.

## [low] security SA-1: Live publish still runs git with the demo's full environment, so OPENROUTER_API_KEY and JEV_BUDGET_USD reach those git processes

- Where: `src/local/uni-demo.mjs:235`
- Problem: The change strips Jev's variables from the live-publish job by passing `env: { ...withoutJev, ... }`, and the comment says "the live publish and the admin routes start other programs, so they never get its key". That only covers commands called with an explicit `{ env }`. In src/local/live-publish.mjs, `runPublishCommand(file, args, { env = process.env } = {})` (line 19) falls back to `process.env` whenever no options are given. Every git call in that file is made without options: `git status` (line 144), `git rev-parse HEAD` (line 149), `git rev-parse` in readLiveRelease (lines 56 and 58), `git tag --list` (line 112) and `git tag <release> <commit>` (line 180). `startUniDemoFromEnvironment`
- Fix: In src/local/live-publish.mjs, make every command default to the caller's env. Add `const withCallerEnv = (run, env) => (file, args, options = {}) => run(file, args, { env, ...options });` and put `run = withCallerEnv(run, env);` as the first statement of both publishLive and livePublishStatus. The six git calls then get the key-free job env. Calls that already name an env (ssh, curl, bash with shellEnv, pg tools with pgEnv, verify-public-live) keep theirs. The CLI (scripts/publish-live.mjs, env = process env) behaves exactly as before. This was validated on a scratchpad copy: 0 leaking children, 9/9 existing module tests pass. Add a test to tests/ai/live-publish.test.mjs: give a caller env

## [low] test-integrity SA-3: Uncovered acceptance criterion: cards for returning visitors and a card click with an existing session

- Where: `plans/261208-1632-ui-upgrade/plan.md:70`
- Problem: The criterion reads: 'four magic cards … to new and returning visitors; a card click starts a guest session when needed and opens that test.' Every card click in the suites comes from a fresh browser context (guest is null before the click). No suite clicks a card while a session exists. Those signed-in branches are separate code: ensureSession() does nothing, and openFullTest returns early and relies on the anchor's href. The only returning-visitor home check (verify-uni-demo-browser.mjs:311) waits for the logout button and three catalog-item cards; it never checks the full-test card. start-READING and start-SCIENCE are never clicked in any suite.
- Fix: In verify-uni-demo-browser.mjs:311, add `Boolean(full-test-card)` to the returning-home wait. In the desktop student-web journey, after a finished section test, open /student/, assert deckOf = {sections 3, fullTest 1}, click full-test-start and assert simulation-home with the same guestOf() id. From a signed-in home, click start-READING once and assert the attempt opens with the Reading section and the same guest.

## [low] test-integrity SA-5: Uncovered acceptance criterion: Jev's level and confidence shown in the studio batch

- Where: `plans/261208-1632-ui-upgrade/plan.md:80`
- Problem: The criterion asks that Jev's 'level and confidence show in the batch'. Only the server payload is tested (rating.jev and the role-J rater entry, ai-studio.test.mjs:436-437). The admin UI that shows it is never rendered by any test: the JevBadge 'Jev MEDIUM 81%' (data-testid studio-jev), the rater rows with role and model, the 'Levels: …' summary and the batch.jevNote info line.
- Fix: With a disposable studio directory holding a session fixture (a READY batch whose questions carry rating.jev and a batch.jevNote), open the AI studio in the browser suite. Assert the studio-jev text ('Jev MEDIUM 81%'), a 'J' row in studio-raters, the studio-levels summary and the studio-jev-note text.

## [low] test-integrity SA-6: A request switch followed by a writer mismatch in the same turn is untested

- Where: `tests/integration/local/ai-studio.test.mjs:632`
- Problem: Plan B3.3: after the writer answers, the chat switches only if it 'was not already switched in this turn'; otherwise the turn stops with the usual message. The request-switch test always has the writer answer correctly under the new section, so the `!switchedFirst` part of canSwitch is never exercised.
- Fix: Add a case: a Reading chat sends 'Viết 10 câu Toán về hàm số' and the writer answers every prompt with EXAMPLE. Assert section MATH, exactly one info notice, the last message 'This material belongs to Reading, but the chat is set to Math. Nothing was saved. Change the subject in the chat settings to Reading and press Try again.' with actions ['settings','retry'], and one writer call.

## [low] test-integrity SA-7: Public suite no longer checks a returning guest's home (old reload-to-catalog check replaced)

- Where: `scripts/verify-student-web-public.mjs:158`
- Problem: At HEAD (lines 95-99) the suite reloaded /student/ as a returning guest with no open attempt and asserted that the guest was kept and the section cards appeared. The new suite reloads only during the Math test, so the replacement checks resume, not the returning-visitor home. Visitor b later opens /student/ as a returning guest but clicks about-link without asserting the cards or the absence of an error banner.
- Fix: After visitor b's full test (or a's result), open /student/. Assert deckOf = {sections 3, starts SECTION_STARTS, fullTest 1}, guestId unchanged, and no [role="alert"] or home-message on the page before following about-link. Optionally assert a profile-derived meta value so a failed catalog cannot pass on the static cards.

## [low] test-integrity SA-8: The signed-in site header is no longer checked for tap targets anywhere, or for overflow at 360 px

- Where: `scripts/verify-student-web-browser.mjs:195`
- Problem: HEAD ran assertTapTargets and snap('-catalog') (which includes the no-horizontal-scroll check) on the catalog after the guest started (HEAD lines 141-146). That covered the signed-in masthead with its 'Đăng xuất' button at 360, 1440 and 390 px. Now both checks run only on the card pages before any guest exists, so the logout button is absent. The signed-in masthead screens (simulation-home, the reserved test, the result) get expectChrome but never assertTapTargets. The phone full test is layout-only and returns at line 351, before the result snap. The fullest header (brand, two mode links, 'Quản trị', 'Đăng xuất') is therefore never measured at 360 px.
- Fix: In fullSimulation, after simulation-home appears (signed in, header shown), call assertTapTargets(page) and snap(`${label}-simulation-home`) before the layoutOnly branch. The 360, 390 and 1440 px signed-in header with 'Quản trị' and 'Đăng xuất' is then measured for 44 px targets and horizontal overflow.

## [low] test-integrity SA-9: The AI studio layout check can pass without the settings panel it was written for

- Where: `scripts/verify-uni-demo-browser.mjs:428`
- Problem: The overlap and overflow check measures the 'Chat settings' aside, but its selects (the overflow cause in image 15) render only when a chat is open. AiStudio opens the latest chat from the studio directory, which for the rehearsal launched by start-uni-demo.mjs is the owner's .local/ai-studio. On a machine with no chats, the aside holds only the dashed 'Open or start a chat…' paragraph. layout.settings is then written into the report but never asserted. The section-chip check only requires studio-chat-section to exist; with no chat it shows the default MATH chip. Nothing compares the chip with the open chat's section.
- Fix: Give the launcher a disposable studio directory (for example an env var mapped to startUniDemo's existing aiStudioDirectory option) for the browser suite. Create a chat through POST /local/admin/ai/sessions, which makes no AI call, then assert layout.settings === true at 1280 and 1920 px and that studio-chat-section's text matches the chat's section. Never write into the owner's .local folder.

## [low] test-integrity SA-10: Jev tests do not pin the rubric texts or the 30 s timeout

- Where: `tests/ai/jev-rater.test.mjs:45`
- Problem: The plan says to 'use these texts exactly' for the score question, which encodes DIFFICULTY_RUBRIC.md. Both test files compare the request with the module's own jevQuestion export, which is circular. They also check only the first sentence's prefix and the three criterion labels. The timeout check accepts any AbortSignal. The module text matches the plan today (checked), but drift would go unnoticed.
- Fix: Assert jevQuestion.instructions and each criterion against literal strings copied from phase-03 (or a DIFFICULTY_RUBRIC.md excerpt). Make the per-request timeout injectable (for example `timeoutMs = 30_000` in createJevRater). Test it with a fake fetch that never resolves and a short timeout, expecting the 'no answer within 30 s or the network dropped ... after 4 tries' note, and assert the default is 30000.

## [low] test-integrity SA-11: Storing the studio rating when a version has no review is untested

- Where: `tests/integration/local/ai-studio.test.mjs:525`
- Problem: Plan B7 says the decided rating is stored for every created version that has one, 'even when there is no review'. In the only test, the reviewer passes every question, so every saved row has a review.
- Fix: Add a test in which the reviewer fails or is unset. Save the batch as drafts with a snapshot mapping V1 and V2 to its questions. Assert studio.ratingOf(V1) equals the decided rating, studio.reviewOf(V1) has no verdict, and reviews.json[V1].rating is present.

## [low] test-integrity SA-12: The demo's stripping of Jev's key from the admin routes and the live publish has no test

- Where: `src/local/uni-demo.mjs:236`
- Problem: The constraint is that the key is never passed to child processes. Tests cover the studio's agent CLIs (calls.envs) and runNodeScript. They do not cover the demo wiring that gives createAdminRoutes and createLivePublishJob `withoutJevEnv(adminEnv)`. The admin routes still serve POST generate, which spawns agent CLIs with that env (admin-generate.mjs:171, `env` passed straight through). The plan's test item 'OPENROUTER_API_KEY is not in the environment of any agent CLI call' is therefore only half covered. This is separate from K5 (PostgreSQL).
- Fix: Add a test that builds the admin handler the way uni-demo does. Either extract the local wiring into a small exported function or start the demo with adminEnv {OPENROUTER_API_KEY: fake, JEV_BUDGET_USD: '0.5'} plus a fake runAgentImpl/adminRunCommand and adminPublishOptions run hook. Assert that the env reaching generateQuestions' agent runner and the live-publish job has neither variable, while the studio still reports jev.configured true.

## [low] test-integrity SA-13: A Publish refusal still points the owner to the removed 'Import & publish' tab (outside the test lens)

- Where: `scripts/question-change.mjs:48`
- Problem: The admin page still offers Publish on each question (AdminScreen.tsx:328). For a question with a shared passage the server refuses with 'use Publish on the Import & publish tab', but this change removed that tab from the UI. No test pins this message.
- Fix: Change the message to point to the remaining paths, for example: 'A question with a shared passage is published with its passage: publish it from its AI-studio batch or a studio draft review, or with npm run bank:owner-publish'. Add a unit assertion on questionChangeProblem('PUBLISH', { version_no: 1, latest_version_no: 1, state: 'DRAFT', stimulus_version_id: 'p' }).

## [low] ux-a11y-language A11Y-1: Logging out on the local demo shows 'Đang mở bài thi…' and dims every card as if a test were opening

- Where: `apps/candidate-web/src/App.tsx:132`
- Problem: `logout` sets the shared `busy` flag. HomeScreen and CatalogScreen pass that same flag to `DeckStatus`, whose persistent `role="status"` line (MagicCards.tsx:222) then reads 'Đang mở bài thi…'. They also pass it to every card as `disabled`, which gives each slot data-state='busy' (opacity 0.55, index.css:355). Before this change, `busy` only disabled the catalog buttons and showed no 'opening' text. Now a sign-out is announced and shown as a test being opened.
- Fix: Drive the deck from 'a card is opening a test', not from the shared busy flag. Pass `busy={opening !== null}` to HomeScreen and CatalogScreen (App.tsx:245 and :249). openSection and openFullTest already set `opening` together with `busy`, and their `if (busy) return` guards still block double starts during logout or login. Keep `busy` for FullTestGate, because only enterFullTest sets it there. This also removes the wrong message during the A/B login's catalog load.

## [low] ux-a11y-language A11Y-2: A closed ('Chưa mở') section card drops its chip and text below AA contrast

- Where: `apps/candidate-web/src/index.css:356`
- Problem: `.magic-slot[data-state='closed'] .magic-card { opacity: 0.72; filter: grayscale(0.65); }` fades the whole card, including the 'Chưa mở' chip (11 px, the only text that says why the card cannot be used), the subtitle, the meta and the description. The plan asks for 'Text contrast AA' on the cards.
- Fix: Stop fading the text. Remove opacity and filter from `.magic-card` in the closed state. Put the grey only on decoration, for example `.magic-slot[data-state='closed'] :is(.magic-card__foil, .magic-card__art) { filter: grayscale(0.65); opacity: 0.6; }`, and optionally dim `.magic-card__cta`, since a disabled control is exempt. Leave the chip, subtitle, description and meta at their open colours (5.3-8.2:1). A child cannot be made more opaque than its faded parent, so overriding only the chip colour would not help unless the card-level opacity is removed.

## [low] ux-a11y-language A11Y-3: K1's ochre-on-wash pair is also used by the DRAFT chip, the SAVED batch chip and every MEDIUM text (LEVEL_TEXT)

- Where: `apps/candidate-web/src/admin/DifficultyBadge.tsx:18`
- Problem: K1 covers only the MEDIUM badge. The same low-contrast ochre text is also used in other new admin components: the DRAFT state chip (StateBadge.tsx:9, text-ochre on bg-ochre-wash), the SAVED batch status chip (AiStudio.tsx:393), LEVEL_TEXT.MEDIUM used by LevelWord, and the Coverage MEDIUM column. LevelWord appears in 'Levels:', the rater lists, 'Rated in the AI studio: …' and the plan line. The Coverage MEDIUM cells colour 'served / target' ochre, shaded with ochre-wash when a gap exists (CoveragePanel.tsx:42, :58). A fix scoped to LEVEL_CHIP.MEDIUM would leave all of these unchanged.
- Fix: Merge this into K1's fix at the token level rather than patching LEVEL_CHIP.MEDIUM alone. Add a darker ochre text token, for example `--ink-ochre-text: #8A5A12` exposed as `--color-ochre-text` (verified 5.16:1 on ochre-wash, 5.57:1 on paper-sheet, 4.72:1 on paper-recessed). Use `text-ochre-text` in LEVEL_CHIP.MEDIUM, LEVEL_TEXT.MEDIUM, STATE_CHIP.DRAFT and the SAVED statusChip. Keep #B7791F for borders, washes and the pulsing dot. Optionally apply it to the student 'Chưa lưu thay đổi' line (Interactions.tsx:107) too, which is pre-existing.

## [low] ux-a11y-language A11Y-4: (Pre-existing) The English admin page is announced as Vietnamese

- Where: `apps/candidate-web/src/App.tsx:59`
- Problem: index.html declares `<html lang="vi">` and App's effect sets `document.documentElement.lang = 'vi'` on every page, including `?page=admin`. AdminScreen sets no `lang` on its own content. The admin page must read as English, but its new English UI is exposed to assistive technology as Vietnamese text. This includes 'Admin sign-in', the tabs, the pagination, the difficulty badges and the studio settings. This was already the case before the change, but every new admin string inherits it.
- Fix: Add `lang="en"` to the three AdminScreen `<main>` roots (the loading state, AdminLogin and AdminWorkspace). Add `lang="vi"` to containers that render Vietnamese question content: list previews, QuestionPanel and studio ContentBlocks, explanations, and Vietnamese labels such as 'Đúng/Sai'. The student Masthead sits outside these roots, so it stays Vietnamese. Since this is pre-existing, it can be scheduled separately from this change.

## [low] completeness CL-1: Long explicit requests for another section never switch the chat before the writer runs

- Where: `src/local/admin/ai-studio.mjs:104`
- Problem: requestedSection() returns null for any message longer than 400 characters (MAX_REQUEST_CHARACTERS, line 96). Phase 3 B3.1/B3.2 sets no length limit, and neither does the decision record. The acceptance criterion says "A Math request in a Reading chat switches the chat to Math (with a notice) before writing". OPEN_DECISIONS (2026-12-08) says "a message that plainly asks for another section's questions switches the chat before the writer starts". For a detailed request over 400 characters, no switch happens and no notice appears before the writer starts. The writer is briefed for the wrong section. This is a false negative, the opposite of the loose-word false positives in K7.
- Fix: In requestedSection(), stop returning null for long messages and test only the request head: the first line, cut at its first colon, at most 400 characters. For example, `const head = plain.split('\n')[0].split(':')[0].slice(0, 400)`, then match the patterns against head. Change the line-47 assertion to expect MATH for 'Viết 5 câu hỏi Toán ' followed by 381 characters on one line. Keep the pasted-passage case (line 46) as null, and add a null case for a passage pasted on the same line after 'đoạn sau:'. Do this together with the planned K7 tightening. If the owner prefers to keep the cap, document it instead in docs/guides/ADMIN_PAGE.md (Sections paragraph) and in the 2026-12-08 decision: a

## [low] completeness CL-2: Passage-question Publish refusal points the owner to the removed Import & publish tab

- Where: `scripts/question-change.mjs:48`
- Problem: Removing the Import & publish tab (A1) made this refusal message stale. The admin detail still offers Publish for every DRAFT. For a question with a shared passage, the job prints "Cannot publish: A question with a shared passage is published with its passage: use Publish on the Import & publish tab." That tab no longer exists. The updated guide already names the new routes, but the message the owner actually sees was not updated.
- Fix: Change the text at scripts/question-change.mjs:48 to match the guide: 'A question with a shared passage is published with its passage: use Review drafts in the AI studio, or npm run bank:owner-publish'.

## [low] completeness CL-3: Home full-test card always looks open; the old 'not offered yet' notice is gone

- Where: `apps/candidate-web/src/components/MagicCards.tsx:189`
- Problem: Section cards show "Chưa mở" when the catalog says a section is closed. FullTestCard has no closed state, and HomeScreen always renders it as open. The old catalog checked simulationApi.catalog() and, when no full test was offered, showed full-test-pending: "Bài thi thử đầy đủ (100 câu) sẽ mở khi phần Khoa học hoàn tất. Bạn vẫn có thể thi riêng từng phần bên dưới." That notice was removed, nothing replaced it, and nobody asked for its removal. openFullTest starts a guest and navigates without checking offers, so students lose that information.
- Fix: - Signed-in visitors: load simulationApi.catalog() next to api.loadCatalog() in showCards (and after ensureSession in openSection), keep the offers in state, and pass `closed={offers !== null && offers.length === 0}` to FullTestCard on the home. MagicCard already shows "Chưa mở" and blocks the link. - New visitors: in openFullTest, after ensureSession(), read simulationApi.catalog(). When it is empty, stay on the home with a Vietnamese DeckStatus message, for example 'Bài thi thử đầy đủ chưa mở. Bạn vẫn có thể thi riêng từng phần.', instead of calling window.location.assign. - Leave the full-test gate as specified. - If the owner prefers not to touch this before the merge, record that the no

