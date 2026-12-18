# Phase 5: Topic spread and reuse window (EXAM-103)

Implements ADR-016.

1. Migration `039_topic_labels_and_reuse_window.sql`: labels table and lookup, `tsa_private.reuse_history`, seen-questions lookup,
   patched stock and commit functions (seam replacement as in migration 037).
2. Spread step in `src/modules/assembly/`: 4:3:3 when possible, topic caps always, unseen first.
3. Allocation: reuse window 3 → 2 → 1 → 0 in capture and commit (`DEMO_REUSE_WINDOW`, default 3).
4. Guest sessions 30 days.
5. Tests: unit tests for the spread step, PostgreSQL tests for the window, the caps and the 30-day guest; `test:assembly`,
   `test:simulation`, `test:demo:uni`, `test:demo:public`, `verify:db`.
