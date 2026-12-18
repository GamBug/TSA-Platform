# Phase 8: Documentation and acceptance

Priority P1 · Size S · Depends on the phases the owner approved.

## Steps

1. Remove the token aliases kept since Phase 1 once nothing uses them.
2. Update `docs/guides/STUDENT_WEB_APP.md` (design section: the token roles, the red rule, the notebook utilities, Magic Card
   motion) and `docs/guides/ADMIN_PAGE.md` (header and navigation).
3. Run `npm run verify:student`, `npm run test:student-web:browser`, `npm run test:student-web:public`, `npm run verify`;
   record commands and outputs. Stop every demo, cluster and browser started.
4. Before/after screenshot set (student 37 states, admin every tab) for the owner's acceptance; optional five-student check of
   reading comfort on a phone and a laptop (owner's call).
5. Code review of the whole change before merge. Deployment and `publish:live` only when the owner asks.

## Acceptance

All criteria in [plan.md](plan.md#acceptance-criteria-whole-plan) met, or each gap listed with its reason.
