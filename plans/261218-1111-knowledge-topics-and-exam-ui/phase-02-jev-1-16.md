# Phase 2: Jev 1.16 (AI-108)

Change `JEV_MODEL` to `typesafe/jev-1.16` in `src/local/admin/jev-rater.mjs`, the tests and the browser script, and the guides.
One real rating call verifies the id only when `OPENROUTER_API_KEY` is present (owner-approved Jev budget); otherwise the
check stays owner-run, together with the unverified Jev batch from the post-pitch plan.
