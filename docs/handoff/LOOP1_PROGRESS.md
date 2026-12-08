# Admin panel Loop 1 progress

Starting SHA: `4758d6223058b22f5fc9eccd4be85296a6bdd855` on main; clean tree, origin/main synchronized.
Baseline: 191 passed, 0 failed, 0 skipped; 90.945 seconds including local replica-set startup/cleanup.
Authority: user-supplied Loop 1 specification and its quotations of the Dec 8 boss document. Original document not found in repository, Downloads or supplied attachments; unquoted sections cannot be independently verified.
Tests use the isolated local MongoMemoryReplSet, never a live database. No browser tests or UI redesign.

| Item | Name | Status |
|---|---|---|
| 1 | Admin role field and plumbing | DONE |
| 2 | Admin user management API | PENDING |
| 3 | Route permission matrix | PENDING |
| 4 | Assigned evaluator | PENDING |
| 5 | Assigned/unassigned visibility | PENDING |
| 6 | Separate OSF rubric | PENDING |
| 7 | Rubric scoring and legacy migration | PENDING |
| 8 | Immutable score revisions | PENDING |
| 9 | Audit old/new values | PENDING |
| 10 | Explicit idempotent review open | PENDING |

Next: Item 2, after the Item 1 commit is verified.
Progress records are included in each item commit; observed commit hashes are recorded with the next item so no history rewrite or artificial state commits are needed.

Item 1 backfill choice: dedicated `server/scripts/backfill-admin-roles.js`, matching the existing guarded repair script pattern. This keeps startup index setup separate from transactional data changes, and keeps standalone startup diagnostics working. Missing roles remain SUPER_ADMIN at read time until an operator deliberately runs the backfill. Run only on an identified development/test database: `node server/scripts/backfill-admin-roles.js --database=osf_dev_<name> --execute`. Tested twice against an isolated replica-set database; never run against live data.
The first Item 1 test attempt exposed missing middleware in the new isolated router fixture and leaked its setup connection; stopped that run, fixed the fixture, then reran the whole suite.

Deferred to Loops 2/3: queue redesign, History presentation, student feedback, Users and rubrics screen.

Item 1 DONE: role plumbing, reusable guard, bootstrap/demo explicit role and transactional backfill. Files: governance.js, scripts/bootstrap-admin.js, scripts/development-data.js, scripts/backfill-admin-roles.js, test/admin-roles.test.js. Full suite: 193 passed, zero failed/skipped; 139.907 seconds. Public and admin builds passed. No document interpretation needed; backfill mechanism is an explicit allowed choice.
