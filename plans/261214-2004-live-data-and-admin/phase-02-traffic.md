# When do students take exams?

[Moodle separates quiz reports by purpose](https://docs.moodle.org/en/Quiz_reports). Give operations a traffic calendar separate from grades. Start with server-confirmed attempts. Guest activity cannot establish unique people.

1. Trace reservation, start, submit, timeout and cancellation through src/local/uni-demo.mjs and the student runtime. Capture committed transitions with a stable attempt/event key for deduplication. Exclude rehearsals and smoke runs by explicit origin. Reconcile after downtime. Keep reporting failures off the answer-save path.
2. Store UTC instants. Display Asia/Ho_Chi_Minh. Calendar cells show starts. Select a day for hourly starts, submissions, expirations, peak concurrent open attempts and waiting-room demand where measured. Count concurrency by overlapping start-to-close intervals, excluding the closing instant. Show stale or missing intervals separately from zero. Open attempts do not prove online presence.
3. Filter by date, section and practice mode. Provide 7/30-day comparisons, last refresh, a keyboard-readable table and aggregate CSV. Show completion by start cohort with pending attempts separate. Link peak hours to the release preview so the owner can choose quieter windows.
4. Propose 30 days of pseudonymous events and 12 months of hourly totals, independent of exam retention. No answers, keys, IPs or device fingerprints. Restrict access on the server. Show collection start and gaps instead of inventing history.

Test two overlapping attempts spanning midnight, one replayed start and one timeout. Expect two starts overall, peak two, one submission and one timeout. Verify filters, time zone, no duplicate after restart, delayed data, retention purge, accessible phone layout and no student API exposure. Compare save latency under representative load against baseline. Disable reporting on regression and retain the source of truth.
