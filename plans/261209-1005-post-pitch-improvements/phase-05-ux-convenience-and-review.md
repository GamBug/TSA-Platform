---
phase: 5
title: "Phase 5: Student Exam UX, Choice-First In-Exam Feedback & Print/History"
status: done
priority: P1
effort: "13.5h"
dependencies: [1, 2]
---

# Phase 5: Student Exam UX, Choice-First In-Exam Feedback & Print/History

## Context Links

- [Full simulation screen](../../apps/candidate-web/src/screens/SimulationScreen.tsx)
- [Section attempt screen](../../apps/candidate-web/src/screens/AttemptScreen.tsx)
- [Result review screen](../../apps/candidate-web/src/screens/ResultView.tsx)
- [Simulation API client](../../apps/candidate-web/src/api/simulation.ts)
- [Shared student shell](../../apps/candidate-web/src/ui/Shell.tsx)
- [Full simulation released review contract](../../packages/contracts/src/released-review-v5.ts)
- [Released review v4 item schema](../../packages/contracts/src/released-review-v4.ts)

## Overview

Backlog card: `WEB-111`.

Upgrade the student exam experience and build a frictionless, **choice-first student feedback system** — including **per-question reporting directly DURING active tests** without interrupting the exam:

1. **Full-simulation answer & explanation review**: unlock all 100 answers and explanations after grading via a dedicated `/api/v5` review normalizer (`GET /api/v5/attempts/{id}/result` already returns every `ReleasedReviewItemV4Schema` item!).
2. **Full-simulation ergonomic parity**: add missing amber flag dots & 4-item legend on the question board, quick filter pills (`Tất cả / Chưa làm / Đánh dấu`), keyboard shortcuts (`A–D`, `N`/`P`, `F`), `onDirtyChange` unsaved-answer protection, per-section submit counts, and reload position persistence for section tests (`AttemptScreen.tsx`).
3. **Easy choice-first student feedback (in-exam, post-review & site-wide)**:
   - **During an active test** (`AttemptScreen.tsx` & `SimulationScreen.tsx`): compact non-blocking **"Báo lỗi câu này"** button right beside `Đánh dấu` opens a lightweight popover with 1-tap priority/reason chips (`Đề thiếu dữ kiện / khó hiểu`, `Lỗi công thức / hình ảnh`, `Nghi sai đáp án`, `Lỗi hiển thị`) + optional short note -> submits in **2 taps** without pausing the timer, closing the question, or discarding unsaved answers!
   - **Post-submission review & Site-wide**: same 1-tap choice chips on every review card (`ReviewList.tsx`) plus a subtle **"Góp ý"** button on the home/footer/result screens (`Tốc độ chậm`, `Khó dùng trên điện thoại`, `Chất lượng câu hỏi`, `Đề xuất tính năng`, `Khác` + priority choice).
   - **Non-technical Admin Feedback Inbox**: `AdminBao` sees incoming reports grouped by priority/category, clicks once to jump directly to the reported question in `All questions` (to inspect/withhold), and marks items `Reviewed` / `Resolved`.

**Recommended agent assignment:**
- **Implementer (Student exam UX & feedback UI):** Antigravity PRO (Gemini 4 Neon, High) or Codex Plus (GPT-5.3 Codex / Sol 6.1, High) — `/api/v5` review normalizer, React/TypeScript exam & feedback components, Vietnamese student copy, mobile `360px` ergonomics, Playwright tests.
- **Implementer (Feedback backend store & Admin Inbox):** Codex Plus (Sol 6.1, Medium-High) or Claude Code Sonnet (Medium) — rate-limited `/local/feedback` endpoint, sanitized JSONL store, slot-to-question-version resolution (never exposing internal IDs or keys to students!), and `FeedbackPanel.tsx`.
- **Independent reviewer:** Separate read-only session checking zero answer-key leakage, Vietnamese student copy compliance, rate limiting/XSS sanitization, and desktop/mobile (`1280px`, `768px`, `360px`) Playwright passes. (Verify live model availability before dispatch.)

## Key Insights

1. <!-- Red Team RT-04 --> **Critical `/api/v5` graded payload shape**: `db/migrations/030_full_simulation.sql:130-137` and `student-v3.ts:162-164` guarantee `GET /api/v5/attempts/{id}` returns **`slots: []` and `answers: []`** when `GRADED`, while `GET /api/v5/attempts/{id}/result` returns nested `ReleasedReviewItemV4Schema` records (`{ slotId, earned, question, response, correctAnswer, explanation }`). `apps/candidate-web/src/api/simulation.ts` MUST provide a pure `normalizeSimulationReview(result)` adapter deriving every `Slot`, `AnswerValue`, and flattened `ReviewSlot` directly from `result.items` (all 6 types, `apiVersion="v5"` threaded to `ContentBlocks`).
2. **In-exam per-question feedback privacy boundary**: During an active test, students only hold `(attemptId, slotId)` — they MUST NEVER receive `questionVersionId`, `displayId`, or `answerKey` in the client! The server feedback endpoint accepts `{ kind: 'question', attemptId, slotId, apiVersion, section, categories, priority, note }`, resolves `slotId -> questionVersionId` **server-side** via an internal read-only lookup (or stores `attemptId + slotId` resolved against the Bank snapshot in `AdminBao`'s Feedback Inbox), returning only `{ ok: true, id }` to the student.
3. **Zero-disruption in-exam UX**: Clicking **"Báo lỗi câu này"** while solving a Math or Reading question MUST NOT unmount `<AnswerControl>`, clear unsaved typed inputs, steal keyboard focus after closing, or pause/desync the server clock. Using an inline anchored popover / non-modal drawer with 1-tap choice chips keeps submission under 3 seconds.
4. **Full-simulation ergonomic gaps (`SimulationScreen.tsx` vs `AttemptScreen.tsx`)**: missing flag dots & legend (`368-381`), missing `onDirtyChange` (`352`), missing `A-D`/`N`/`P`/`F` shortcuts, missing per-section counts in submit modal (`392-400`), and missing reload position persistence in `AttemptScreen.tsx`.

## Requirements

### Functional — Student Exam UX (All Student-Facing Text MUST Be Vietnamese)
- [x] **Full-simulation answer & explanation review**:
  - Implement and unit-test `normalizeSimulationReview(result)` in `apps/candidate-web/src/api/simulation.ts` across all 6 interaction types (`SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE_GROUP`, `NUMERIC_RESPONSE`, `CLOZE`, `MATCHING`).
  - Extract shared `ReviewList.tsx` from `ResultView.tsx` and render it in `SimulationScreen.tsx` when `view.state === 'GRADED' && result`, with Vietnamese section tabs (`Tất cả / Toán học / Đọc hiểu / Khoa học`), filter (`Chưa đúng / Tất cả`), `apiVersion="v5"` image URLs, and collapsible `Lời giải`.
- [x] **Full-simulation ergonomic parity (`SimulationScreen.tsx`) & section-test polish (`AttemptScreen.tsx`)**:
  - Render amber flag dots + 4-item legend on `SimulationScreen.tsx`'s question board.
  - Add `Tất cả`, `Chưa làm`, `Đánh dấu` quick board filter pills to both `SimulationScreen.tsx` and `AttemptScreen.tsx`.
  - Wire `onDirtyChange` leave-warning + submit-dialog unsaved warning + per-section answered counts (`Toán x/40 · Đọc hiểu y/20 · Khoa học z/40`) and flagged count in `SimulationScreen.tsx`.
  - Add keyboard shortcuts (`A–D`, `N`/`P`, `F`, ignored inside inputs/dialogs/popovers or locked sections) to `SimulationScreen.tsx`.
  - Persist current `slotId` on reload in `AttemptScreen.tsx` (`sessionStorage`, matching `WEB-101`).

### Functional — Choice-First Student Feedback & Admin Feedback Inbox
- [x] **Student feedback submission endpoint (`POST /local/feedback`, public & local)**:
  - Works with same-origin check + per-IP sliding-window rate limit (e.g. max 15 submissions / hour via `createSlidingWindowLimiter`), max body 4 KiB, strict schema validation, zero personal data collected.
  - Accepts:
    - `scope: 'in_exam' | 'post_review' | 'general'`
    - `choices: string[]` (required 1-3 allowlisted choice codes, making submission 1-tap choice-first!)
    - `priority: 'low' | 'medium' | 'high'` (default inferred smartly from choice, e.g. `WRONG_KEY` / `BROKEN_FORMULA` -> `high`, selectable in 1 tap!)
    - `note?: string` (optional, trimmed, sanitized plain text max 500 chars)
    - Optional question reference for `in_exam` / `post_review`: `{ attemptId, slotId, apiVersion, section }` — validated against the authenticated student's own attempt before resolving the underlying `questionVersionId` / `displayId` **server-side only** (never returned to the student!).
  - Persists atomically to `.local/student-feedback.jsonl` (locally) or `/var/lib/tsa/student-feedback.jsonl` (VPS), `0600` mode, capped at 10 MiB / 10,000 entries.
- [x] **In-exam per-question feedback widget (`QuestionFeedbackButton.tsx`)**:
  - Placed discreetly beside `Đánh dấu` in both `AttemptScreen.tsx` and `SimulationScreen.tsx` (and on each card in `ReviewList.tsx`).
  - Tap 1: opens compact non-blocking popover (preserves unsaved answer state!).
  - Tap 2: student taps 1+ quick Vietnamese choice chips (`Nghi sai đáp án`, `Lỗi công thức / hình ảnh`, `Đề thiếu dữ kiện / khó hiểu`, `Lỗi hiển thị`) — priority auto-highlights (`Cao` / `Trung bình` / `Thấp`, 1-tap override) + optional 1-line note -> tap `Gửi` -> instant `Đã ghi nhận, cảm ơn bạn!` toast, popover closes, already-reported indicator shown for that slot.
- [x] **General site feedback widget (`GeneralFeedbackModal.tsx`)**:
  - Accessible via a clean **"Góp ý"** link in `PageFooter` and on graded result screens (`ResultView.tsx`, `SimulationScreen.tsx`).
  - Choice-first Vietnamese chips (`Tốc độ tải trang`, `Thao tác trên điện thoại`, `Chất lượng đề thi`, `Đề xuất cải thiện`, `Khác`) + 1-tap priority (`Khẩn / Quan trọng / Góp ý thêm`) + optional note.
- [x] **Non-technical Admin Feedback Inbox (`FeedbackPanel.tsx` + `/local/admin/feedback/*`, `OWNER` only)**:
  - `GET /local/admin/feedback` (filter by status `NEW`/`REVIEWED`/`RESOLVED`, priority `high`/`medium`/`low`, scope `question`/`general`), `POST /local/admin/feedback/status` (`OWNER` only, logged in audit log).
  - Unread badge on the **Feedback** tab in `AdminScreen.tsx` (e.g. `Feedback (4)`).
  - Each question-linked report shows the choice chips, priority pill, question preview + `displayId`, and a 1-click **"Open question"** button that switches to `All questions` and selects that exact question immediately!

- [x] **Browser-local practice history & printable PDF red-pen sheet (`apps/candidate-web`, zero backend)**:
  - <!-- Updated: Validation Session 1 (promoted 8D) --> Record completed attempts locally in `localStorage` (`tsa-student-web:history-v1`: date, mode, section scores, total, capped at 50 entries, 1-click **"Xóa lịch sử trên máy này"**) and show a clean compact **"Lịch sử luyện tập trên máy này"** card strip on `HomeScreen.tsx`.
  - Add clean `@media print` CSS in `apps/candidate-web/src/index.css` plus a **"In / Lưu PDF phiếu chấm"** button (`window.print()`) on both `ResultView.tsx` and `SimulationScreen.tsx` so students can save their graded red-pen sheet and explanations as a crisp PDF.
### Non-Functional
- [x] Zero changes to `packages/contracts`, `db/migrations`, or `/api/v1`-`/api/v5` routes.
- [x] Zero answer-key or internal question-ID exposure in `/local/feedback` responses (`test:critical:privacy` passes).
- [x] Minimum `44px` touch targets and zero horizontal overflow at `360px`, `768px`, and `1280px`.

## Related Code Files

- Create: `src/local/student-feedback.mjs` (validated, rate-limited feedback store + server-side `slotId -> questionVersionId` resolver)
- Create: `tests/ai/student-feedback.test.mjs`
- Create: `apps/candidate-web/src/attempt/ReviewList.tsx`
- Create: `apps/candidate-web/src/components/FeedbackWidgets.tsx` (`QuestionFeedbackButton` in-exam/review popover + `GeneralFeedbackModal`)
- Create: `apps/candidate-web/src/screens/FeedbackPanel.tsx` (`OWNER`-only non-technical Feedback Inbox)
- Create: `apps/candidate-web/test/simulation-review.test.mjs`
- Modify: `apps/candidate-web/src/api/simulation.ts` (type `items`, export `normalizeSimulationReview`)
- Modify: `apps/candidate-web/src/api/public.ts` (`submitFeedback` client helper)
- Modify: `apps/candidate-web/src/screens/SimulationScreen.tsx`, `AttemptScreen.tsx`, `ResultView.tsx`, `HomeScreen.tsx`, `AdminScreen.tsx`, `apps/candidate-web/src/ui/Shell.tsx`, `apps/candidate-web/src/index.css`
- Modify: `src/local/uni-demo.mjs`, `src/local/track-b.mjs` (allowlist `POST /local/feedback` in public & local modes), `src/local/admin/admin-routes.mjs` (`OWNER`-only `/local/admin/feedback` & `feedback/status`)
- Modify: `scripts/verify-student-web-browser.mjs`, `scripts/verify-student-web-public.mjs`, `scripts/verify-uni-demo-browser.mjs`, `tests/integration/local/uni-demo-public.test.mjs`

## Implementation Steps

1. Implement `src/local/student-feedback.mjs` with strict allowlisted choice codes, priority validation, HTML/control-char stripping, `createSlidingWindowLimiter` (15/hour per IP), atomic bounded JSONL append (`0600`), and server-side attempt-owned `slotId -> questionVersionId` lookup (verifying ownership so a student cannot probe another student's attempt!).
2. Mount `POST /local/feedback` in `src/local/track-b.mjs` (public + local allowlist) and `GET /local/admin/feedback` + `POST /local/admin/feedback/status` (`OWNER` only) in `src/local/admin/admin-routes.mjs`.
3. Implement `normalizeSimulationReview(result)` in `apps/candidate-web/src/api/simulation.ts` and unit-test all 6 types in `simulation-review.test.mjs`.
4. Extract `ReviewList.tsx`, wire it into `SimulationScreen.tsx` (`GRADED` state) and `ResultView.tsx`, and finish full-simulation ergonomic parity (flag dots, legend, board filters, `onDirtyChange`, keyboard shortcuts, per-section submit summary) + `AttemptScreen.tsx` reload persistence and board filters.
5. Build `FeedbackWidgets.tsx` (`QuestionFeedbackButton` + `GeneralFeedbackModal`) in pure Vietnamese, mount inside `AttemptScreen.tsx`, `SimulationScreen.tsx`, `ReviewList.tsx`, and `Shell.tsx` (`PageFooter`), ensuring in-exam popovers never clear dirty answers or interfere with keyboard shortcuts.
6. Build `FeedbackPanel.tsx` in `AdminScreen.tsx` with priority badges, status buttons (`Mark Reviewed` / `Mark Resolved`), and 1-click **"Open question"** jump into `QuestionsTab`.
7. Extend unit, PG, and Playwright browser suites (`student-feedback.test.mjs`, `simulation-review.test.mjs`, `verify-student-web-browser.mjs`, `verify-student-web-public.mjs`, `verify-uni-demo-browser.mjs`).

## Todo

- [x] Implement `src/local/student-feedback.mjs` + `tests/ai/student-feedback.test.mjs` and mount `/local/feedback` + admin feedback routes
- [x] Implement and unit-test `normalizeSimulationReview` across all 6 interaction types
- [x] Extract `ReviewList.tsx` and wire full-simulation 100-question answer & explanation review
- [x] Add flag dots, legend, board filters, keyboard shortcuts, `onDirtyChange`, and per-section submit summary to `SimulationScreen.tsx` + reload persistence to `AttemptScreen.tsx`
- [x] Build Vietnamese `QuestionFeedbackButton` (in-exam + review) and `GeneralFeedbackModal`
- [x] Build non-technical `FeedbackPanel.tsx` with unread badge and 1-click jump to reported question
- [x] Add browser-local practice history strip on `HomeScreen.tsx` and `@media print` / PDF button on `ResultView.tsx` & `SimulationScreen.tsx`
- [x] Verify across `1280px`, `768px`, and `360px` in Playwright and PG integration suites

## Verification & Success Criteria

- `node --test tests/ai/student-feedback.test.mjs` — PASS (rate limit, choice allowlist, attempt ownership, zero ID/key leakage).
- `npm run verify:student` — PASS (including `simulation-review.test.mjs`).
- `npm run test:student-web:browser` & `npm run test:student-web:public` — PASS (full-test review renders stems/keys/explanations when `view.slots` is `[]`, in-exam 2-tap feedback preserves unsaved typed answers, flag dots and reload restore pass at `1280px`/`768px`/`360px`).
- `npm run test:admin` & `npm run test:demo:uni:browser` — PASS (feedback appears in Admin Inbox, 1-click opens the exact question).
- `npm run test:critical:privacy` & `npm run verify` — PASS.

## Risk Assessment & Security

| Risk | Mitigation |
|---|---|
| Spam flooding `/local/feedback` fills VPS disk | Per-IP rate limit (15/h), 4 KiB body cap, 500-char note cap, 10 MiB file cap with safe rotation. |
| Student probes foreign `attemptId`/`slotId` via feedback endpoint | Validate student session cookie owns `attemptId` before resolving `slotId`; response returns `{ ok: true, id }` only, never exposing internal IDs. |
| In-exam feedback modal disrupts exam flow or discards typed answer | Non-blocking popover anchored inside question header; `<AnswerControl>` stays mounted and keyboard shortcuts pause only while popover is open. |
| Rendering 100 review items slows down phones | Default filter to `Chưa đúng` or active section tab (`Toán / Đọc hiểu / Khoa học`, 20-40 items per view). |
