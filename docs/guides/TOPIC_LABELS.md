# Topic labels

Every served question carries one subtopic code of the TSA handbook's knowledge map
([TSA_KNOWLEDGE_MAP.md](../question-bank/TSA_KNOWLEDGE_MAP.md)). Test assembly uses the labels to spread topics: a topic
holds at most about 1.5 times its fair share of a section and a subtopic at most three questions or passages, relaxed only
when the stock cannot fill the test ([ADR-016](../decisions/OPEN_DECISIONS.md#adr-016--topic-labels-topic-spread-selection-a-three-attempt-reuse-window-and-long-lived-guest-sessions-approved-2026-12-18)).
Unlabelled questions are not capped. The admin coverage page shows the served questions per topic.

New studio questions carry the writer's `subtopic` code (the studio refuses a question without a valid one). Labels of
questions already in the Bank come from `npm run bank:topics`:

| Step | Command | What it does |
|---|---|---|
| 1 | `npm run bank:topics -- propose [--snapshot <file>] [--section MATH] [--limit <calls>]` | Reads a Bank snapshot (default: the shared-Bank cache `.local/bank-sync/vps/snapshot.json`). A question whose writer gave a valid code keeps it; agy labels the rest, 40 questions or 8 passages per call, a passage once for all its questions. Codes outside the map are refused and retried once. Saves `.local/topic-labels/labels.json` (mode 0600) after every call, so a stopped run continues where it stopped. Writes no Bank. |
| 2 | `npm run bank:topics -- apply --labels <file>` | Dry run against the Bank of `TRACK_B_DATA_DIRECTORY`: labels to write, unchanged ones, versions not in this Bank, and topic counts. |
| 3 | `npm run bank:topics -- apply --labels <file> --confirm "LABEL n"` | Backs up the Bank (`<data directory>-backups`), then appends the labels. A label is bound to the version's content hash; a later label of the same version wins. Re-running writes only what changed. |

In shared-Bank mode the VPS Bank is authoritative and the command refuses the PC's retained Bank. Applying on the VPS is an
owner operation: copy the labels file to the server, stop the service in a maintenance window, run step 2 and step 3 there
as the `tsa` user with `TRACK_B_DATA_DIRECTORY=/var/lib/tsa/track-b`, and start the service again. Labels are metadata:
they change no question, key or published state.
