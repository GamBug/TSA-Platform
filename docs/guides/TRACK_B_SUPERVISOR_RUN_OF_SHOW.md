# Run of show: university demo

One command starts an unofficial, non-profit TSA practice site from the local Bank.
Students only receive questions the owner has approved and published. The site
does not claim HUST affiliation or official scoring. Setup details and the older
synthetic launchers are in the [supervisor demo guide](TRACK_B_SUPERVISOR_DEMO.md).

## Prerequisites

Linux, Node 24.18.0, npm 11.16.0 and PostgreSQL 18.6 binaries (`PG_BIN` may name
their directory). Run `npm ci --ignore-scripts` once from a clean checkout.
The private Bank lives in the ignored `.local/track-b` folder (override with
`TRACK_B_DATA_DIRECTORY`); it is not in Git.

## Publish items (owner only, once)

Imported corpus items start as DRAFTs. Only the owner publishes them, with one
command, under the [2026-11-11 owner attestation](../decisions/OPEN_DECISIONS.md#corpus-permission-attestation-and-owner-publication--2026-11-11):

```sh
npm run bank:owner-publish                                   # dry run: counts and the exact phrase
npm run bank:owner-publish -- --confirm "PUBLISH 100 ALL"    # use the phrase the dry run printed
```

The confirmed run backs up the Bank, records the attested display rights on the
corpus sources required by the selected candidates, sends the drafts to review, groups each Reading passage into one
bundle, and approves each item only if every Bank publication check passes.
Reading passages are delivered whole, through topic practice. Numeric-answer
Math items (`question/2`) are published by the same command, through the numeric
routes. Math cloze/matching drafts (`question/3`) use the same command through
`/api/v4`; the command enables each required protocol separately and repeats
the existing publication checks.
Skipped candidates do not grant rights to their exclusive sources. A confirmed
run with no supported candidates makes no rights or workflow changes.

## Start

| Command | Content | Use it for |
|---|---|---|
| `npm run demo:uni` | Published items from the private Bank only | The real presentation |
| `npm run demo:uni:rehearsal` | Original synthetic items, labelled **REHEARSAL** on every student page | Practising the run of show before items are published |

Students use the React student app ([guide](STUDENT_WEB_APP.md)). Build it once after
checkout or after an update with `npm run setup:student && npm run build:student`; the
launcher serves it at `/student/`. The original student screens are retired from the
demo: their old `?student=` links redirect to the matching mode of the new app. Topic
practice is paused until it is rebuilt in the new app.

`npm run demo:uni` first backs up the private Bank to `.local/track-b-backups/`,
then restores that backup into a temporary demo database. The private Bank is
never migrated or written. If any item is published, set the visible source
credit first, for example:

```sh
DEMO_UNI_SOURCE_CREDIT="Nguồn câu hỏi: <tên nguồn>, dùng với sự cho phép phi lợi nhuận" npm run demo:uni
```

The launcher refuses to start without that credit when published items exist.
The default port is 4180 (`DEMO_UNI_PORT` changes it). If the port is busy, stop
the process that owns it (`lsof -i :4180`) instead of choosing another port.

When ready, the terminal prints:

- the approved, published and deliverable counts per section;
- how many full simulations a student can take without repeated questions;
- any shortage, for example "Full simulation: NOT offered — short by Mathematics 40";
- whether the separate numeric-answer practice is offered (four questions, one
  taxonomy version, published `question/2` items only);
- whether Math cloze/matching practice is offered (four standalone published
  `question/3` items from one taxonomy version, six minutes);
- the student, numeric practice, cloze/matching, full-simulation and admin URLs
  (student links open `/student/` with `?mode=numeric`, `?mode=interactions` or
  `?mode=simulation`).

Synthetic items are never substituted for missing published items. With too few
published items the catalog shows only what exists, and the simulation is not
offered.

## Present (about 10 minutes)

Use a fresh private browser window. Students need no account; only the [admin page](ADMIN_PAGE.md) asks for a password.

| Step | Browser action | Point to make |
|---|---|---|
| 1 | Open the student URL: four cards, Toán học, Đọc hiểu, Khoa học and Thi thử đầy đủ (the first click gives each browser its own guest). | The notice block: unofficial practice, not affiliated with HUST, non-profit, content source. |
| 2 | Choose **Bắt đầu** on a section card: the test opens with its clock running. During the test the site header is hidden; **Ẩn** hides the question board. | Practice draws only published, unseen questions; the clock is the server's. |
| 3 | Answer (options save at once and show **Đã lưu**), flag one with **Đánh dấu**, then **Nộp bài** and confirm. | Server-graded correct count; **Xem lại đáp án và lời giải** opens the released review; notices repeat on the result page. |
| 4 | Choose **Thi thử đầy đủ** in the top bar (or its card on the home), then **Giữ chỗ bài thi thử (100 câu)** and **Bắt đầu bài thi thử**. | 100 questions, Mathematics 40/60 min, Reading 20/30, Science 40/60. Only the open section's clock runs. |
| 5 | Answer a few questions, switch to Reading, then go back to Mathematics. | Returning resumes that section's remaining time; an expired section is read-only. |
| 6 | **Nộp cả bài** and confirm. | Correct answers per section and out of 100, labelled unofficial practice. |
| 6a | Optional: open a typed-number, fill-in or drag-and-drop question in either test. | Numbers are typed as decimals and saved with **Lưu câu trả lời**; fill-in answers are typed; matching cards can be dragged, tapped or chosen from a list. Each question scores only when every field or row is correct. |
| 7 | Choose **Đăng xuất**, then **Quản trị** in the header, and sign in as `AdminBao`. Filter **All states** to `DRAFT`. | The admin sees the whole Bank with answer keys, including unpublished questions students never see. |

If the simulation is not offered, say so and show section practice instead. The
terminal summary states the exact shortage.

## Public mode

`DEMO_PUBLIC=true npm run demo:uni` serves the student app and the candidate APIs to the
public internet through a reverse proxy, and nothing else. It is the same disposable demo
copy, restored from the private Bank at each start; every attempt is lost on restart.

| Variable | Meaning |
|---|---|
| `DEMO_PUBLIC` | `true` enables public mode; `false` or unset keeps the local demo unchanged. |
| `DEMO_PUBLIC_ORIGIN` | Required with `DEMO_PUBLIC`: the canonical public origin, for example `https://demo.example`. The launcher refuses to start if it is missing, not `https://`, or carries a path. |
| `DEMO_GUEST_POOL` | Number of guest identities created at start, 1 to 9999 (default 1000). |
| `DEMO_GUESTS_PER_HOUR` | New guests one client address may create per hour (default 10). |
| `DEMO_UNI_PORT` | As before (default 4180). The server still binds `127.0.0.1` only. |

Reverse proxy requirements: terminate TLS; forward the original `Host` header (a request whose
Host is not the public host answers 403); forward `Origin` unchanged; append the client address
to `X-Forwarded-For` (the last entry is used, and only when the request comes from the proxy on
this machine). Probe `http://127.0.0.1:4180/healthz` for liveness; it answers `{"ok":true}` and touches no attempt.

What a visitor can reach: `/student/` and its assets, the candidate APIs (`/api/v1` to `/api/v4`
attempt, catalog and topic routes), `GET /local-auth/session`, `POST /local-auth/guest` and
`GET /local/demo-notice`. Every other path, including `/`, the old student screens, the mock API and
all staff, bank and exam-manager routes, answers 404 with no detail. No staff handler is created and
no staff or fixed student account can sign in. Responses in both demo modes block framing with
Content-Security-Policy and `X-Frame-Options: DENY`, and carry `X-Content-Type-Options: nosniff`
and `Referrer-Policy: same-origin`. The student page policy permits same-origin scripts and KaTeX
fonts plus inline styles.

Guest flow: the student app calls `POST /local-auth/guest` with an empty JSON body and the `Origin`
header. A browser without a session gets the next unused guest (201, cookies `tsa_local_session`
HttpOnly and `tsa_local_csrf`, both `Secure; SameSite=Lax`). A browser that already holds one sends
the CSRF header and gets the same guest back (200, nothing consumed). Guests are never recycled:
when all are taken the answer is 503 "Bản demo đã đủ lượt truy cập, vui lòng thử lại sau."; a client
address over its hourly limit gets 429 with `Retry-After`. Sessions last 8 hours.
`GET /local/demo-notice` carries `publicDemo: { enabled: true, guestPath: "/local-auth/guest" }` in public mode only.

```sh
npm run test:demo:public   # public mode: 404s, Host/Origin, guests, limits, headers, SIGTERM
```

## Stop

Press **Ctrl+C once** and wait for the prompt. The server, the worker and the
demo database stop, and the temporary demo copy is deleted. The private Bank and
its backups remain. Attempts made during the demo are discarded with the copy.

## Verify

```sh
npm run test:demo:uni            # stock planning, backup, isolation and notice rules
npm run test:student-web:browser # React student app journeys, desktop and mobile
npm run test:demo:uni:browser    # Chromium rehearsal of this run of show
```

The browser check writes screenshots and `report.json` to
`/tmp/tsa-uni-demo-evidence/` (override with `UNI_DEMO_ARTIFACT_DIR`) and fails if
any process, port or demo folder remains after Ctrl+C.
