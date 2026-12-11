---
phase: 3
title: "Phase 3: Important notice before every live publish"
status: completed
priority: P1
effort: "2h"
dependencies: [2]
---

# Phase 3: Important notice before every live publish

## Context Links

- [Owner decisions 2026-12-11](../../docs/decisions/OPEN_DECISIONS.md#owner-decisions-roomier-admin-page-and-live-admin--2026-12-11) (Q3: notice plus one checkbox)
- [Confirm modal](../../apps/candidate-web/src/screens/AdminScreen.tsx) (`ConfirmModal` line 182, `requireFreeApiCheck`)
- [Admin copy](../../apps/candidate-web/src/admin/admin-i18n.ts) (`FREE_API_WARNING_TEXT`, `freeApiVerifyCheck`)

## Overview

Backlog card: `WEB-113`. Today a small ochre checkbox appears only for free-AI questions. The owner wants an
important notice whenever they publish on the live site, kept to one checkbox. Make the notice prominent and show it
for every live publish (single, bulk, AI studio batch publish), not only free-AI ones.

## Requirements

- On the live site every **Xuất bản** confirmation shows a red, bold notice at the top of the modal, in Vietnamese
  (English under the EN toggle), e.g. "QUAN TRỌNG: Câu hỏi sẽ được đưa vào đề thi thật cho học sinh sau khi bấm
  'Cập nhật đề thi trực tuyến'. Hãy kiểm tra kỹ đề bài, công thức, đáp án và lời giải." plus, for free-AI questions,
  the existing Free-AI sentence.
- One checkbox "Tôi đã kiểm tra kỹ câu hỏi này" must be ticked before the confirm button enables.
- The same notice on the AI studio batch **Publish** and on **Update live exams** (which also states how many students
  are mid-test).
- PC behaviour unchanged except for free-AI questions (keeps today's checkbox).

## Implementation Steps

1. Replace `requireFreeApiCheck` with `liveNotice: 'free-ai' | 'live' | null` computed from `liveAdminEnabled` and
   `generatedViaFreeApi`; render the red notice block and the single checkbox.
2. Wire the studio publish and the live reload button through the same modal.
3. Add copy to `admin-i18n.ts`; assert the notice and the disabled confirm in the live-writable browser pass.

## Todo

- [x] Prominent live notice with one checkbox in the confirm modal
- [x] Same notice on AI studio publish and Update live exams
- [x] VI/EN copy and browser assertion

## Verification & Success Criteria

- `npm run verify:student`, `npm run verify`, `PG_BIN=/usr/lib/postgresql/18/bin npm run test:demo:uni:browser` pass.
- On the live-writable demo, confirm stays disabled until the box is ticked.
