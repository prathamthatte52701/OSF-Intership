# Item 4 — cleanup proof

Starting tree: 6fb362bb1b3d5e8e52678886ade0aee82237d77c. Searches cover server, client and server/client tests, excluding generated/dependency output. Semantic search returned a quota error; local rg and source reads provide the evidence below.

## Baseline / live route proof

`server/index.js` mounts `createWorkflowRouter` before `createPlatformRouter`. For the seven paths below, an isolated test-only harness wraps the matching workflow route's first handler with an identification response header, then sends real HTTP requests through the real app and MongoDB. It verified seven workflow responses: create/apply 201, edit/publish/start/evaluation/close 200. Payloads were also checked for PENDING application, startedAt, DRAFT evaluation and CLOSED challenge. No development record or production route was modified by that harness.

Command: `node artifacts/loop-item4-route-proof.mjs baseline`. Local ignored evidence: `loop-item4-proof-baseline.log` and `artifacts/item4-route-proof-baseline.json`. The same proof is repeated after cleanup passes. This harness adds no test to the suite and therefore does not change the baseline test count.

## Pass 1 — confirmed shadowed platform route bodies

Search: `rg -n 'router\.(post|put)|r\.(post|put)|createWorkflowRouter|createPlatformRouter' server/platform.js server/workflow.js server/index.js` plus the dynamic publish/pause/resume/close/archive loop in workflow.js.

| Deleted duplicate from platform.js | Live owner retained |
| --- | --- |
| POST /student/challenges/:id/applications | workflow.apply |
| POST /student/applications/:id/start | workflow.start |
| POST /company/challenges | workflow.create |
| PUT /company/challenges/:id | workflow.edit |
| POST /company/challenges/:id/publish | workflow.transition |
| POST /company/challenges/:id/close | workflow.transition |
| PUT /company/applications/:id/evaluation | workflow.evaluate |

GET /company/challenges is retained, along with all other live handlers. Pass 1 does not remove helper/repository functions until a subsequent search proves their remaining usage.

## Pass 2 — applied symbol proof

- `rg -n 'useScrollReveal' server client`: definition only in client/src/useScrollReveal.js; no import.
- `rg -n 'studentContactEmail' server client`: repository definition only; no caller/test.
- After pass 1, `rg -n 'validateChallenge|assertApplicationDeadline|toIsoDate' server client`: platform local definitions/calls within those dead helpers only. These helpers may be removed together.
- `rg -n 'PRIVATE_FIELDS|COOKIE_NAMES|APPROVAL_TRANSITIONS|challengeResponse' server client`: first three constants and workflow response function are used locally only. Remove only their export keyword, not their behavior. A test-local variable also happens to be named challengeResponse; it is not an import.
- `rg -n 'assertTransition|detectTransactionSupport|webUrl|markInProgress|saveEvaluation|applications\.apply|challenges\.create|updateIfDraft' server client`: actual test/helper imports and calls exist. Retain these functions/exports/repository methods.
- CompanyStudentProfilePage contact-email fetch reads a field the safe student DTO never supplies; remove that fetch/property/conditional display only. Keep its existing profile, project, application and saved-note layout/styles.

## Pass results

Baseline and pass counts/build outcomes are recorded in LOOP_STATE.md once actual runs finish. No test is removed or weakened for Item 4. Empty final scan passes produce proof/state updates, not artificial empty code commits.

Pass 1 result: both production builds passed; full backend 67 passed, 0 failed/skipped (283.19s), unchanged from baseline 67. Seven live workflow route calls passed again. Logs: loop-item4-pass1-build.log, loop-item4-pass1-backend.log, loop-item4-proof-pass1.log. No test was changed.

Pass 2 result: removed the listed three platform helpers, studentContactEmail, useScrollReveal.js, four local-only export keywords and the impossible contact-email branch. Retained all test-used methods/functions. Both builds and seven route proofs passed; 67 backend passed, 0 failed/skipped (264.97s), no test changes. Logs: loop-item4-pass2-build.log, loop-item4-pass2-backend.log, loop-item4-proof-pass2.log.

## Pass 3 — final whole-project scan

An rg --files backed scan of all server/client/test JS/JSX modules found no outside references for createFailedLoginLimiter (rateLimits.js, 2 local references), COUNTS (seed-demo.js, 3 local references), profileReady (StudentChallengeDetail.jsx, 2 local references), CompanyProfileEditor (CompanyWorkspace.jsx, 2 local references). Remove only their export keywords; local behavior/data remain. Named local-function occurrence scan found only CompanyPortal.jsx EmptyModule (definition only); its Clock3 icon name appears only in that dead function and its icon-map entry, so both are removed. Search: rg -n "EmptyModule|Clock3" client/src/company/CompanyPortal.jsx. Imported page modules are retained, not guessed unused from component names. Required safe-profile and deadline-purpose comments are corrected. No styles/landing/test edits.


Pass 3 result: both builds PASS; seven live workflow route calls PASS; full backend **67 passed, 0 failed/skipped**, 284.87s (loop-item4-pass3-backend.log), unchanged from baseline. Final rg-backed export scan reports no further no-outside-reference named exports outside the explicitly excluded landing/test declarations. No tests, styles, landing, environment, deployment or SMTP files changed.

## Brief self-verification

All seven duplicate bodies deleted; live workflow handlers confirmed by HTTP. Sole GET company/challenges retained. Unused hook removed. Only proven local-only exports removed; actual test-used exports retained. Only impossible contact fetch/property/display removed. Misleading student-profile comment corrected. Initial-start and existing-effective-deadline functions have separate one-line purposes and remain separate functions. Three scan passes completed, all builds and all full suites at the same 67 tests. Search evidence and deleted-symbol list above are complete. No test was weakened/deleted and no working API behavior changed.
