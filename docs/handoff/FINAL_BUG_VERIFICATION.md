# Final scoped bug verification — 5 December 2026

Started 14:45 UTC (20:15 IST). Target 40 minutes, maximum 50 minutes. Scope: attached seven-bug directive only. Existing development fixtures remain untouched; API tests use an isolated osf_test database. Preserve unrelated six PNGs. No new dependencies or UI redesign.

| Bug | Existed? | Action / evidence | Status |
| --- | --- | --- | --- |
| 01 | Yes: closed start returned 200 | Status allow-list for start; frontend availability; direct API lifecycle and closed existing-submission test passed | Fixed / PASS |
| 02 | Yes: late starts refused; candidate decisions lacked evaluation/deadline gate | Effective deadline cap, late-start disclosure, backend draft/final decision gate; targeted API test passed | Fixed / PASS |
| 03 | Yes | Admin-denial company/student notifications, distinct student decline, shared reason/privacy checks passed | Fixed / PASS |
| 04 | Yes | All 3 roles: 0/20/21/100/125 records, stable cursor pages, ownership/global read counts passed | Fixed / PASS |
| 05 | Yes | Exact 24h/1h/expiry boundaries, restarts, extension versions, completed/suspended checks passed | Fixed / PASS |
| 06 | Yes | Repeated pause/resume/close, concurrent duplicates, suspension/reinstatement history passed | Fixed / PASS |
| 07 | Yes | Company/admin counts, all statuses, expiry boundary, extension and preserved history passed | Fixed / PASS |

Targeted failures are recorded as reproduction evidence, not passes. Final test totals/build/Git evidence will be added after all seven loops.

Final verification:

- Full backend: `node --test --test-concurrency=3 --test-timeout=180000 server/test/*.test.js` — **67 passed, 0 failed, 0 skipped**, 184.88s (`directive-final-backend.log`).
- Real Edge browser: `npm run test:browser --workspace client` — **5 passed, 0 failed**, 4.4min (`directive-browser.log`). The fifth test covers closed/shortened starts, disabled and API-bypassed decisions, admin-denial navigation, and 125 notifications with Load More/read persistence in each of the three portals.
- Production: `npm run build` — public and independent admin builds both passed (`directive-build.log`). Existing non-failing dependency/chunk warnings remain; no new dependency was added.
- **Final total: 72 passed, 0 failed, 0 skipped.** Seven targeted API groups are included in the full backend total and are not added again.
- Initial full run: 66/67 passed; an existing test explicitly expected a start after closure. Corrected that test to start before closing, verify its draft window remains available, then check expiry. The new Bug 01 test independently rejects accepted-but-not-started closed tasks. The entire suite then passed. Reproduction/failed runs are not counted as passing evidence.

Implementation notes:

- Closed/archived/draft/suspended starts fail independently of the UI. Existing started work after manual closure retains its effective window. Effective deadline is capped by the overall deadline and preserves legitimate stored suspension compensation.
- Candidate outcomes require submitted work, elapsed effective deadline and published evaluation. Rejection of a pending application remains independent.
- Denials use a shared reason only; confidential extra administrative notes are not echoed. Consent and selected-hiring checks remain mandatory; denial never creates a grant.
- Notification pagination is keyset-based (createdAt descending, ID ascending) with latest 20, validated cursor and a matching compound index. Read actions do not discard loaded pages; global counts/read-all cover all records.
- Reminder transactions recheck active task/company/challenge state and send only the currently eligible window, idempotently per effective deadline, including legitimate extensions.
- Status notifications use a transactional monotonic status revision; duplicate/no-op transition requests create no second event. Accepted/pending students also receive authorized resumption updates.
- Active means PUBLISHED and deadline strictly in the future. Computed listing flags/filters preserve stored historical statuses and records.

Data and scope: all tests used their own isolated osf_test database and cleaned it up. The existing 3-company/3-student/1-admin development fixture was not reset or edited. Landing, general UI design and dependencies were not changed. Six unrelated root PNGs are preserved. No unrelated UI work follows this assignment. SMTP/legal/hosting operations were outside this directive; no new claim is made about them.

Remaining blockers within Bugs 01–07: **none**.

Git: final fixes/tests/docs are committed with the existing identity on main and pushed normally after staged diff/secret review. Exact final commit and remote equality are verified in the closing response and ignored server/data/final-git-verification.json; no force push, identity change or credential commit.


## Files changed

- `README.md`
- `client/src/student/StudentChallengeDetail.jsx`
- `client/src/student/StudentPages.jsx`
- `client/src/workspace/AdminWorkspace.jsx`
- `client/src/workspace/CompanyChallenges.jsx`
- `client/src/workspace/SharedPages.jsx`
- `client/src/workspace/workspace.css`
- `client/test/platform.spec.js`
- `docs/handoff/API_CONTRACT.md`
- `docs/handoff/FINAL_BUG_VERIFICATION.md`
- `docs/handoff/STATE.md`
- `server/analytics.js`
- `server/consent.js`
- `server/governance.js`
- `server/notifications.js`
- `server/platform.js`
- `server/repositories/mongo/applications.js`
- `server/repositories/mongo/challenges.js`
- `server/repositories/mongo/ensureIndexes.js`
- `server/repositories/mongo/workflow.js`
- `server/test/final-directive.test.js`
- `server/test/mongo-repository.test.js`
- `server/test/platform.test.js`
- `server/test/v2-integration.test.js`
- `server/test/workflow-rules.test.js`
- `server/workflow.js`
- `server/workflowRules.js`
