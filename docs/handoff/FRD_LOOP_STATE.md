# FRD loop state — Student Challenge Module + three backend bugs

Starting SHA: `aa70190253d5353407050059e92532036e0583be` (main, equal to origin/main after fetch, 8 December 2026).
Spec: master loop prompt + FRD `osf kaam latest .docx` (text extracted locally, not committed).
Pre-existing local work kept: `docs/handoff/nine-bugs/browser.mjs` (prepared issue 03–08 checks) and `docs/handoff/nine-bugs/upload.test.mjs` (prepared upload contract tests). Not created in this loop; preserved.

## Baseline

- `npm run build`: exit 0, public + admin (`artifacts/frd-baseline-build.log`).
- Full backend `node --test --test-concurrency=3 --test-timeout=180000 server/test/*.test.js`: 98 pass, 0 fail, 0 skipped, 446.8s, exit 0 (`frd-baseline-backend.log`). Real isolated `osf_test_*` databases.
- Unfiltered browser `npm run test:browser --workspace @osf/client`: 5 passed, 7.8min, exit 0 (`frd-baseline-browser.log`).
- Known failures: none.

## Items

| # | Item | Status | Evidence / commit |
|---|---|---|---|
| 1 | Upload transport under shared network layer | DONE | New `client/src/ui/states/upload.js` (`uploadRequest`, `useUpload`, 120s `UPLOAD_TIMEOUT_MS`), `UploadStatus` in components.jsx; http.js exports `roleOf`, `reportNetworkFailure/Success`. Callers moved: company logo (`workspace/api.js uploadBinary`, CompanyWorkspace), registration logo (AccountFlows), student file (studentApi.uploadFile, StudentPages SubmissionPanel). Prepared contract tests `docs/handoff/nine-bugs/upload.test.mjs` 7/7 (previously could not run: module absent). Real Edge `browser.mjs --issue=08` PASS (`frd-item1-browser.log`): offline zero PUTs company+student, MIME/size messages, double click one request, 8s slow notice + Cancel clean state, real 401 opens recovery dialog with typed company name kept and no replay after sign-in, progress events to 100% on 9MB real upload, server format rejection message. Gates: both builds exit 0; full backend 98/98 zero failed/skipped (item 2 reproduction file excluded); unfiltered browser 5/5 7.8min; upload unit 7/7; nine-bug acceptance rerun 04, 06, 08-offline PASS (issues 04 and 06 from the earlier batch are now complete). Commit `934381a6e14ef0527d4ada3c7a2d7cdaf82eaa52`, pushed, remote equal. |
| 2 | Repeated challenge edit notifications | DONE | Reproduced against isolated DB (`frd-item2-before.log`): 3 distinct edits -> 1 CHALLENGE_UPDATED row (expected 3); 2 concurrent edits both 200 -> 1 row. Test `server/test/challenge-edit-notifications.test.js` normalises the legacy fixture (adds expected deliverables) so edits reach the notification path. Fix: `edit()` now `findOneAndUpdate` with `$set` + `$inc operation_revision` (returnDocument after) and notifies from the updated document; focused 4/4 (`frd-item2-after.log`). Gates: build exit 0; full backend 102/102 zero failed/skipped (`frd-item2-backend.log`); unfiltered browser `npm run test:browser --workspace @osf/client` exit 0, 5 passed 0 failed 0 skipped, 11.9m (`frd-item2-browser.log`; first attempt had been stopped by memory pressure, rerun after memory freed). Commit `28c816f5c9d852aa4f96376e764faf3101fb17ea`, pushed, remote equal. |
| 3 | One application status vocabulary | DONE | Inspect: live path writes PENDING; legacy `applications.js apply()` and `seed-demo.js` wrote APPLIED; `decide`/`withdraw`/suspension notify lists require PENDING, so APPLIED rows were stuck. Student APPLIED readers (`StudentOverviewPage`, submission branch) were unreachable: overview not rendered (live overview is `student/ui/Overview.jsx` on `/student/dashboard`, `applied` = all applications) and the branch sat behind `canEdit` (IN_PROGRESS/SUBMITTED only). Reproduced (`frd-item3-before.log`): 2 fail (legacy writer APPLIED; client list diverges), APPLIED row accept 409. Fix: `server/applicationStatus.js` (`APPLICATION_STATUSES`, `LEGACY_APPLICATION_STATUSES`), client mirror `client/src/ui/applicationStatus.js` used by admin filter; legacy writer + seed source + talent-discovery fixture use PENDING; APPLIED removed from admin `severity.js` (PENDING, EXPIRED added), company `applicantsShared.jsx` (PENDING, ACCEPTED, REJECTED, WITHDRAWN added so count pills no longer show 'Applied 0'), student `data.mjs`; dead overview code deleted. Migration `server/scripts/migrate-application-status.js` (idempotent, documented in README, not run on any live DB). Test `server/test/application-status.test.js` 4/4: mirror equality, writers, fresh application counted on `/student/dashboard` + admin filter returns exactly the right row for every status, migration twice identical. Changed assertion: talent-discovery fixture status APPLIED -> PENDING (retired spelling; test intent unchanged). Grep: APPLIED only in applicationStatus.js legacy map, migration script and its test. Gates: build exit 0; backend 105/105 0 skip (8m25s); browser 5/5 0 skip (9.5m). Commit `56dd0a31902e9115ead92a90d639560d07b24aa7`, pushed. |
| 4 | FRD status model | IN_PROGRESS | |
| 5 | Accept Challenge + eligibility | TODO | |
| 6 | Workspace + Submit Your Work | TODO | |
| 7 | OSF evaluation (admin) | TODO | |
| 8 | Cross-questioning | TODO | |
| 9 | Top-N shortlisting | TODO | |
| 10 | Company evaluation stage | TODO | |
| 11 | Status tracking + notifications | TODO | |
| 12 | Final integrated gate | TODO | |

## Decisions on ambiguity

- FRD §3 says acceptance sets "In Progress"; prompt Item 5 says `ACCEPTED`, then `IN_PROGRESS` on first workspace entry. Prompt is more specific and still satisfies FRD (status reaches In Progress when the workspace unlocks); taken.
- FRD §6 says cross-questions go to "shortlisted students"; FRD §10 flow and prompt put Cross-Questioning before Shortlisted/Not Shortlisted. Flow order taken: cross-questioning is an evaluation step before the shortlist decision.
- Browser suite runs installed Edge (`msedge` channel) per existing Playwright config, not bundled Chromium; prompt said Chromium. Existing config kept (no dependency/config change).

## Next action

Item 4: restore the extended `server/applicationStatus.js` (enum, `STATUS_TRANSITIONS`, `changeApplicationStatus` helper: guarded update + one audit + one notification), add `POST /api/admin/applications/:id/status`, make company `/decision` return 403 PERMISSION_DENIED (D2), add labels to student `statusMap` and admin `STATES.application`, write `server/test/status-model.test.js` first, then gates.
