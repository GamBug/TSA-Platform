# Live rollout: student web redesign — 2026-12-20

Status: DONE. The redesigned student pages are live on `https://tsa.smartnovi.tech` as release `demo-261220-rc1`
(`6acf232`, merge of [PR #47](https://github.com/GamBug/TSA-Platform/pull/47)). Previous serving release:
`demo-261218-rc3`.

Owner approval (Claude Code session, Asia/Bangkok): "Ok duyệt, đưa lên live đi" at 19:52 on 2026-12-20, after checking
the local previews of the branch. Plan: [student web redesign](../261220-1739-ui-ux-redesign-codex/plan.md), with
[round 2](../261220-1739-ui-ux-redesign-codex/round-2-owner-feedback.md).

## What changed for students

Only the student app (`apps/candidate-web`), the static waiting room (`infra/server/waiting-room.html`) and two tests
that pinned colours or a phone scroll position. No migration, contract, route or server-code change.

- A calmer, exam-like layout with left-aligned headings, one primary action per screen and a plain exam sheet.
- The Magic Cards, red as the brand colour and the pixel cat stay. The Science card is copper instead of plum.
- No card or notice has a thick coloured stripe on one side (student pages, admin page, waiting room). The owner called
  this pattern AI slop. There are no cards inside cards and no red uppercase kickers. The red bar beside "TSA Practice"
  is the only stripe left, kept on purpose as the brand mark.
- The signed-in full-test page shows the full-test Magic Card with "Giữ chỗ đề ngẫu nhiên" and "Giữ chỗ đề soạn sẵn".
- On phones the result title comes before the score. The footer links stay on one line. Printing is a secondary
  button.

## Checks

| When (+07:00) | Check | Result |
| --- | --- | --- |
| before the PR | worktree: `npm run verify:student`, `test:student-web:browser`, `test:student-web:public`, `test:demo:uni:browser`, `npm run verify` | all PASS (verify:student 60/60) |
| 19:53–20:08 | PR #47 CI: contracts, student app, PostgreSQL core and servers (two runs each) | all pass |
| 20:08 | VPS baseline: `/healthz` `{"ok":true}`, disk 41 %, load 0.18, live `demo-261218-rc3` | ok |
| 20:09–20:10 | `bash infra/server/release.sh demo-261220-rc1` | "Bank schema is current (40 migrations)", `current` switched, "Service restarted." |
| 20:11 | service log | "Full simulation: offered"; published Math 694, Reading 300, Science 473; 9 full simulations without repeats |
| 20:11–20:15 | `systemctl`, `/healthz` locally and publicly | active, `NRestarts=0`, `{"ok":true}`, public 200 |
| 20:15 | `node scripts/verify-public-live.mjs https://tsa.smartnovi.tech --skip-load` | "All checks passed", no 5xx (p95 25.9 s for the first full test after the restart) |
| 20:15 | public `/waiting-room.html` | SHA-256 equal to the committed file |
| 20:16 | live home at 1440 and 390 px in Chromium | new layout served |

## Rollback

`ssh vps 'sudo ln -sfn /opt/tsa-platform/releases/demo-261218-rc3 /opt/tsa-platform/current && sudo systemctl restart tsa-demo'`
([runbook](../../docs/guides/PUBLIC_DEMO_RUNBOOK.md#rollback)). Restart only when no attempts are active. The Bank did
not change, so a code rollback is enough.
