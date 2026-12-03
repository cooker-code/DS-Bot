---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-evidence-final-smoke"
type: "verification-report"
title: "Fixed-candidate lifecycle smoke"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# Fixed-candidate lifecycle smoke

- Candidate: `cf1dbb0a9cb16d22754b3c4e0cb7cbb23d150da5`
- Isolated profile: `.dsh-test-lifecycle-final-cf1dbb`
- DSH: `ds-bot/dev/harness/node_modules/.bin/dsh` with `DSH_HARNESS=ds-bot/dev/harness`
- Ports: Web `3197`; mock model `8897`.

## Commands and results

1. `dev/bench.sh lifecycle-final-cf1dbb 3197 8897 reset` followed by `node dev/task-lifecycle-smoke.mjs lifecycle-final-cf1dbb 3197 test`
   - Passed.  The saved result is [final-test-smoke.json](final-test-smoke.json): requirements, development, independent testing and overall are completed; integration is explicitly not applicable; two formal TODOs have owner, status and round.
2. A second isolated reset followed by `node dev/task-lifecycle-smoke.mjs lifecycle-final-cf1dbb 3197 na`
   - Passed.  The saved result is [final-na-smoke.json](final-na-smoke.json): requirements, development and overall are completed; testing and integration are explicitly not applicable; one formal TODO is complete.
3. `node dev/task-lifecycle-ui-smoke.mjs lifecycle-final-cf1dbb 3197 <saved-task-id> .../final-na-ui.png`
   - Passed.  It opened the actual completed task in the isolated DSH UI and asserted the lifecycle panel, five stage rows, expanded TODO and visible formal evidence.  Screenshot: [final-na-ui.png](final-na-ui.png).

## Cleanup

- The final web/mock process-group PIDs before stopping were `70062` and `70057`.
- `dev/bench.sh lifecycle-final-cf1dbb 3197 8897 stop` completed. Both owned process groups exited and ports 3197/8897 were confirmed closed; the UI script itself closes its BrowserContext before its Browser in `finally`.
- The bench’s profile is distinct from the earlier `.dsh-test-lifecycle-plan` profile; no prior bench state or browser profile is reused.
