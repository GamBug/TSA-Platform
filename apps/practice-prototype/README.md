# HTTP host

The HTTP server for every mode of TSA-Platform (`server.mjs`). The only page it serves is the React student app,
built from [`apps/candidate-web`](../candidate-web) and served at `/student/`; the bare home page and the old
`?student=` links redirect there. See the [codebase map](../../docs/architecture/CODEBASE_MAP.md) and the
[student web app guide](../../docs/guides/STUDENT_WEB_APP.md). Start the site with `npm start` from the repository
root.

| Part | What it is |
|---|---|
| `server.mjs` | Routing, request limits, public-origin checks, security headers, the waiting room and the `/student/` assets |
| `public/app/persistent-api.js` | The student app's API client (imported by Vite as `@legacy`; not served) |
| `public/app/demo-notice.js` | The server notice shown by the student app (imported the same way) |
| `src/` | The in-memory `/mock/` API and its synthetic fixtures, kept because routes change only through an ADR |

Tests: `npm run test:b0` (part of `npm run verify`).

The original student and staff screens and their browser journeys were removed on 2026-12-11. They are in Git history
at commit `a85ab42`.
