# Contact and usability

1. In apps/candidate-web add a compact “Liên hệ hỗ trợ” section on home, help and results. Use the exact owner-supplied email and Zalo group invite from the December 14 request. Keep personal values out of tracked files. Supply public display values through approved deployment configuration and verify both against the request before release.
2. Offer “Gửi email”, “Sao chép email” and “Tham gia nhóm Zalo”. Identify the external group before opening it in a separate tab with no referrer. Give a selectable fallback if clipboard access fails. Never attach answers, identity, session URLs or logs. Keep the existing question feedback flow for specific errors. Avoid distracting links during timed work.
3. Test Vietnamese labels, keyboard focus, narrow phones, zoom, mail handler absence, failed clipboard and returning from Zalo. Confirm the invite destination without joining. Check no external request before interaction. Permit removal of an expired invite without removing email. Run npm run verify:student.

## Follow-up proposals for separate approval

- Prioritize a visible last successful save and recovery guidance if restart tests reveal uncertainty. Test an offline save and reconnect before claiming success.
- Add a maintenance notice with planned reopening time to infra/server/waiting-room.html once admission control exists. Measure blocked starts and successful returns without tracking individuals.
- After collecting a baseline, compare peak waiting time, save failures and expired attempts week over week. Investigate spikes before adding alerts. Keep thresholds configurable only if real operating data justifies it.
