# Admin panel Loop 1 progress

Starting SHA: `4758d6223058b22f5fc9eccd4be85296a6bdd855` on main; clean tree, origin/main synchronized.
Baseline: 191 passed, 0 failed, 0 skipped; 90.945 seconds including local replica-set startup/cleanup.
Authority: original boss document found during Item 2 at `C:/Users/Pratham/Downloads/osf latest work.docx`, titled **OSF Insider Admin Panel: Project Evaluation Documentation**, Dec 8, 2026. Read its complete text, including the section 2 role matrix and sections 3–5. The original file's generic name was missed by the initial filename search. The supplied Loop 1 specification defines this loop's scope and resolves its implementation decisions.
Tests use the isolated local MongoMemoryReplSet, never a live database. No browser tests or UI redesign.

| Item | Name | Status |
|---|---|---|
| 1 | Admin role field and plumbing | DONE |
| 2 | Admin user management API | DONE |
| 3 | Route permission matrix | DONE |
| 4 | Assigned evaluator | DONE |
| 5 | Assigned/unassigned visibility | DONE |
| 6 | Separate OSF rubric | DONE |
| 7 | Rubric scoring and legacy migration | DONE |
| 8 | Immutable score revisions | DONE |
| 9 | Audit old/new values | DONE |
| 10 | Explicit idempotent review open | DONE |

Item 1 commit verified and pushed: `73229fb39a8ab580c66c9301aa2dfa9deebf6e42`.
Item 2 commit verified and pushed: `3ec800d53dc01b698f18290f09105a2403ad829e`.
Item 3 commit verified and pushed: `50040e44dc949d6e3e846619294ce6f847c6bd1e`.
Item 4 commit verified and pushed: `c767d2fe833cc72aafa486d4a21cfe461915e81e`.
Item 5 commit verified and pushed: `f9ef97bf8333f2053ff8a32c223661cc233bdedc`.
Item 6 commit verified and pushed: `95be15fad367a30241410c96977e07f08baeabaf`.
Item 7 commit verified and pushed: `ee20a9162d58729f105385eccad348f68c8a08e7`.
Item 8 commit verified and pushed: `f5fdeff28a930f7062a7e9d0cf5519534bf060c6`.
Item 9 commit verified and pushed: `692d628821252261f674cf02e9b411c7b589f383`.
All ten items are implemented and verified. Final gate: 215 passed, zero failed/cancelled/skipped/todo; 103.561 seconds including local replica-set startup/cleanup. Both production builds passed. Item 10 and the final report are included in the final loop1(item-10) commit; its own hash is available in Git and the completion reply. No further Loop 1 implementation remains.

Item 10 DONE: dedicated POST `/admin/evaluations/:id/open`, visibility-scoped transactional SUBMITTED → UNDER_REVIEW through changeApplicationStatus, and a functional detail-screen call after a successful GET. Files: osfEvaluation.js, client/src/admin/pages/Evaluations.jsx, test/open-review.test.js. Item gate: 215 passed, zero failed/skipped; both builds passed. Ten concurrent first opens produce exactly one status revision/history entry, audit and student notification; later opens and every other status leave the stored application unchanged. GET remains read-only; other evaluators' assignments return 404 and non-admins remain rejected.

Item 10 INTERPRETATION: §4 “Evaluator opens it” does not name the endpoint; use POST `/admin/evaluations/:id/open`, called only after the detail read succeeds. No new UI components, layout or CSS. The final original-document role-matrix review, static score-maximum/bundle/append-only checks and final whole-suite/build gates passed. See LOOP1_FINAL_REPORT.md for the complete report, interpretations and operational limits. Final push/author/remote SHA/clean-tree verification follows the commit without adding an artificial state commit.

Item 8 DONE: append-only osf_score_revisions, immutable rubric snapshots, latest-row snapshot, scoped detail scoreHistory and guarded idempotent backfill. Files: osfScoreHistory.js, osfScores.js, osfEvaluation.js, repositories/mongo/ensureIndexes.js, scripts/backfill-osf-score-history.js, test/osf-score-history.test.js. Full suite: 209 passed, zero failed/skipped; both builds passed. The score/edit-rubric/score test proves criterion ID reuse cannot change earlier labels, maximum marks, rationale, notes, total, outcome, actor or time. Concurrent saves retain each revision once; no revision mutation endpoint exists.

Item 8 INTERPRETATION: §3 retention includes preserving available pre-feature scores before the next overwrite. Backfill can recover earlier weighted-rubric definitions from immutable configuration audits; if unavailable, save fails safely rather than guessing. Already-overwritten pre-feature revisions and missing historical actor/time cannot be reconstructed; no fabricated records or metadata. Run only on a verified development/test target: `node server/scripts/backfill-osf-score-history.js --database=osf_dev_<name> --execute`. Tested repeat execution leaves current scores, application metadata and revisions identical. No live backfill performed. History-tab rendering remains Loop 2. Detail API: `scoreHistory` (newest first), each record has scores, total/maximum, notes/outcome, savedBy/savedAt and rubricSnapshot; current evaluation also carries rubricSnapshot.

Item 9 DONE: consistent previous_value/new_value at mutation audit calls, including previous OSF total/outcome; reserved identity/time fields protected, aliases retained, old rows unchanged/readable, no edit/delete endpoint. Files: adminControls.js, applicationStatus.js, companyStage.js, consent.js, crossQuestions.js, governance.js, osfEvaluation.js, shortlist.js, repositories/mongo/governance.js, repositories/mongo/workflow.js, test/audit-values.test.js, docs/handoff/LOOP1_AUDIT_REVIEW.md. Full suite: 212 passed, zero failed/skipped; both builds passed. Every audit call and creation/read/export exemption is listed in the audit review.

Item 9 INTERPRETATION: §5 old/new audit values do not override §2's assignment scope or privacy rules. Answer/note content remains scoped; audits use old/new revision metadata or totals/outcomes. Bulk parent events use bounded affected-status counts; individual application status audits retain full old/new fields. Existing Audit UI code tolerates missing old/new fields; no UI/browser changes. g.admins() and notification dedup remain unchanged.

Item 7 DONE: weighted per-criterion marks/rationales, resolved rubric detail, totals out of 100 across queue/detail/shortlist, shared live-total engine and additive legacy migration. Files: osfEvaluation.js, osfScores.js, shortlist.js, workflowRules.js, shared/weightedScore.js, scripts/migrate-osf-scores.js, client/src/admin/pages/Evaluations.jsx, testSupport/osfScore.js, updated OSF assertions in nine existing test files, new test/osf-weighted-scoring.test.js. Full suite: **203 before, 206 after**, zero failed/skipped; 87.679 seconds. Both builds passed. Company tests final-directive, company-applicants, v2-integration and workflow-rules remain unchanged and pass. No tests removed, skipped or weakened.

Item 7 INTERPRETATION: §5 “short rationale” has no length/optionality detail: require nonempty rationale per criterion, at most the existing description limit (1000). Historical missing rationales remain empty. Editable positional criteria require `rubricRevision` on saves; stale forms receive 409 and old marks are not prefilled under changed labels. Fractional marks follow the existing rubric engine and §5's number input. Latest Mongo fields use criterion_scores, weighted_total and score_revision; the old revision counter and every original column remain, plus the complete immutable original document in legacy_evaluation. Converted legacy state starts at score revision 1. Run only on a verified non-production target: `node server/scripts/migrate-osf-scores.js --database=osf_dev_<name> --execute`; tested twice in isolated MongoDB, never run live.

Item 7 UI note for Loop 2: after a rubric edit, the current form deliberately clears old criterion inputs to avoid presenting old marks under new labels. History presentation belongs to Loop 2; no tabs, CSS or layout redesign were added. Item 8 subsequently completed immutable save retention and rubric snapshots.
Progress records are included in each item commit; observed commit hashes are recorded with the next item so no history rewrite or artificial state commits are needed.

Item 1 backfill choice: dedicated `server/scripts/backfill-admin-roles.js`, matching the existing guarded repair script pattern. This keeps startup index setup separate from transactional data changes, and keeps standalone startup diagnostics working. Missing roles remain SUPER_ADMIN at read time until an operator deliberately runs the backfill. Run only on an identified development/test database: `node server/scripts/backfill-admin-roles.js --database=osf_dev_<name> --execute`. Tested twice against an isolated replica-set database; never run against live data.
The first Item 1 test attempt exposed missing middleware in the new isolated router fixture and leaked its setup connection; stopped that run, fixed the fixture, then reran the whole suite.

Deferred to Loops 2/3: queue redesign, History presentation, student feedback, Users and rubrics screen.

Item 1 DONE: role plumbing, reusable guard, bootstrap/demo explicit role and transactional backfill. Files: governance.js, scripts/bootstrap-admin.js, scripts/development-data.js, scripts/backfill-admin-roles.js, test/admin-roles.test.js. Full suite: 193 passed, zero failed/skipped; 139.907 seconds. Public and admin builds passed. No document interpretation needed; backfill mechanism is an explicit allowed choice.

Item 2 DONE: Super Admin create/list/deactivate/role APIs; transactionally revoke sessions, audit mutations and serialize operator changes to preserve the last active Super Admin. Files: governance.js, test/admin-management.test.js, testSupport/adminHarness.js. Final full suite: 195 passed, zero failed/skipped; 154.984 seconds. Both production builds passed. INTERPRETATION: §2 “create and deactivate admin users, assign roles” leaves URLs and inactive spelling unspecified; use `/admin/users`, `/:id/deactivate`, `/:id/role` and existing `account_status: INACTIVE`. No additional status concept or screens.

Item 3 DONE: backend route matrix and per-target status permissions, preserving all osfOnly checks. Files: governance.js, adminControls.js, shortlist.js, companyStage.js, consent.js, test/admin-permissions.test.js. Full suite: 197 passed, zero failed/skipped; both production builds passed. INTERPRETATION: company-suspension resumption follows §2 company lifecycle management (“approve or reject companies”), so OSF_ADMIN+; student account suspension is account management, distinct from “manage users” paired with admin users/roles, so OSF_ADMIN+. Audits remain read-only through the API; own account/notifications, dashboard, queues, scoring, questions and shortlist reads remain accessible to all three roles.

Item 4 DONE: nullable assigned_evaluator_id, single/bulk assign and unassign, assignee id/name on evaluation rows/detail, evaluator filter, queue index and per-change audits. Files: osfEvaluation.js, repositories/mongo/workflow.js, repositories/mongo/ensureIndexes.js, test/evaluator-assignment.test.js. Full suite: 199 passed, zero failed/skipped; 161.520 seconds. Both builds passed. INTERPRETATION: §5 “bulk-assign evaluator” is queue management, absent from the Evaluator's §2 Can-do list, so OSF_ADMIN+. Endpoint names/batch size are unspecified: PUT `/admin/evaluations/:id/assignee`, POST `/admin/evaluations/assign`, explicit null unassigns, at most one queue page (100) per atomic batch. Legacy missing assignment fields resolve as null; new applications explicitly store null. Company/student response whitelists remain unchanged.

Item 5 DONE: reusable DB assignment scope on application/evaluation lists, totals, detail, files, scoring and questions; write lock rechecks scope on transaction retries. Files: adminVisibility.js, adminControls.js, osfEvaluation.js, crossQuestions.js, shortlist.js, test/evaluator-visibility.test.js, testSupport/adminHarness.js. Full suite: 201 passed, zero failed/skipped; both builds passed. INTERPRETATION: §2 “View assigned or unassigned submissions” also scopes shortlist-board candidates and the generic status route, closing alternate access paths. The board retains only a nonidentifying global capacity count. Real file downloads, missing/null/own assignments, intersected filters, restricted totals/paging, 404 detail and write denials, and higher-role access were verified.

Item 6 DONE: separate editable `challenges.osf_rubric`, Super Admin GET/PUT configuration, shared criteria validation, transactional audit and read-time defaults without seeding. Files: osfRubric.js, osfEvaluation.js, workflowRules.js, test/osf-rubric.test.js. Full suite: 203 passed, zero failed/skipped; both builds passed, including unchanged company scoring tests. INTERPRETATION: §3/§5 do not prescribe default marks; use 10 for each of Solution Quality, Relevance, Student Contribution, equal weights 100/3. A distinct challenge field preserves company ownership and avoids another collection. Shared validation now returns InputError for null/malformed criterion objects; valid company behavior is unchanged. No rubric screens or scoring-shape changes in this item.
