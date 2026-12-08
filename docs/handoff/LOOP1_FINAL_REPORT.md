# OSF Admin Panel — Loop 1 report

Authority: *OSF Insider Admin Panel: Project Evaluation Documentation*, Dec 8, 2026, original `C:/Users/Pratham/Downloads/osf latest work.docx`, together with the supplied Loop 1 execution specification. Starting commit: `4758d6223058b22f5fc9eccd4be85296a6bdd855`.

## Implementation and per-item gates

Each item passed the complete backend suite and both production builds before its commit. Baseline measured here: **191 passing, zero failed/skipped**, 90.945 seconds including local MongoDB startup/cleanup. No tests were removed or skipped. Existing OSF assertions changed where the required score shape changed; company-score assertions stayed unchanged.

| Item | Implementation and principal files | Passing tests after | Commit |
|---|---|---:|---|
| 1 | Three roles, session/auth plumbing, reusable role guard, explicit bootstrap/demo role and guarded legacy backfill: `server/governance.js`, `server/scripts/{bootstrap-admin,development-data,backfill-admin-roles}.js` | 193 | `73229fb` |
| 2 | Super Admin user creation/listing/deactivation/role changes; session revocation, self-change protection and serialized last-Super protection: `server/governance.js`, `server/test/admin-management.test.js` | 195 | `3ec800d` |
| 3 | Backend role matrix and per-target application-status permissions: `server/{governance,adminControls,shortlist,companyStage,consent}.js` | 197 | `50040e4` |
| 4 | Atomic single/bulk assignment and unassignment, active assignee checks, queue filter, assignee names and index: `server/osfEvaluation.js`, `server/repositories/mongo/{workflow,ensureIndexes}.js` | 199 | `c767d2f` |
| 5 | Database-scoped assigned/unassigned visibility, correct totals/paging, hidden-record 404 and scoped writes/files: `server/{adminVisibility,adminControls,osfEvaluation,crossQuestions,shortlist}.js` | 201 | `f9ef97b` |
| 6 | Editable independent `challenges.osf_rubric`, Super Admin configuration and read-time defaults: `server/{osfRubric,osfEvaluation,workflowRules}.js` | 203 | `95be15f` |
| 7 | Weighted scores out of 100, criterion rationales, stale-rubric protection, additive migration and functional admin form changes: `server/{osfEvaluation,osfScores,shortlist,workflowRules}.js`, `shared/weightedScore.js`, `server/scripts/migrate-osf-scores.js`, `client/src/admin/pages/Evaluations.jsx` | 206 | `ee20a91` |
| 8 | Immutable revision records and rubric snapshots, detail history and guarded historical backfill: `server/{osfScoreHistory,osfScores,osfEvaluation}.js`, `server/scripts/backfill-osf-score-history.js`, `server/repositories/mongo/ensureIndexes.js` | 209 | `f5fdeff` |
| 9 | Consistent previous/new audit values, previous score total/outcome, protected identity fields and complete call-site review: audit callers, `server/repositories/mongo/governance.js`, `docs/handoff/LOOP1_AUDIT_REVIEW.md` | 212 | `692d628` |
| 10 | Dedicated idempotent review-open POST, scoped transactional status gate and detail-screen call; GET stays read-only: `server/osfEvaluation.js`, `client/src/admin/pages/Evaluations.jsx`, `server/test/open-review.test.js` | 215 | Final `loop1(item-10)` commit containing this report |

Detailed test filenames, item timings and recovery state are in [LOOP1_PROGRESS.md](LOOP1_PROGRESS.md). Audit classifications are in [LOOP1_AUDIT_REVIEW.md](LOOP1_AUDIT_REVIEW.md).

## Final verification

Final independent regression run: **215 passed, zero failed/cancelled/skipped/todo**, 103.561 seconds including local replica-set startup/cleanup (test execution 97.693 seconds). This is **24 more passing tests** than the measured 191-test baseline. Both public and admin production builds passed with zero errors. The separate Item 10 gate also passed all 215 tests and both builds before this final run.

The root has no `npm test` script. The complete suite was run with the repository's actual command, `npm test --workspace @osf/server`. Process `MONGODB_URI` was cleared so the runner started one real local MongoMemoryReplSet; each file used an isolated disposable test database. Root `.env` was not edited and its live URI was not used. Production builds used `npm run build` for public and admin bundles.

The original document's §2 matrix was re-read against all admin route declarations, including dynamically generated notification routes:

- Any admin role: own authentication/session/settings/notifications, dashboard, challenge filters, scoped applications/evaluations/files, scoring, cross-question assignment, shortlist reads, read-only audit log and scoped review-open.
- OSF Admin or Super Admin: company lifecycle, student account management, private-data requests, shortlist finalization, company stage and evaluator assignment.
- Super Admin: admin users/roles, OSF rubric configuration/read, challenge closure and existing report exports.
- Generic application-status writes allow every role only for Under Review and Cross-Questioning; shortlist and company-stage targets require OSF Admin or Super Admin. Login remains public. Role failures use 403; inaccessible assigned submissions use 404.

Static review found no retired score maximum `30`, `/ 30` or `MAX_SCORE * 3` in server/admin sources. Numeric 30 used for unrelated limits is unaffected. Audit logs and score revisions have insert/read paths, with no API to edit/delete them. Default criteria resolve without writing data; default and custom rubric scoring pass end to end. Public build JavaScript contains none of the new admin-only `scoreHistory`, `rubricRevision`, `assignedEvaluator` or `/admin/evaluations` tokens. Changed client source is limited to the admin evaluation page; no CSS, dependency, deployment, environment or SMTP files changed.

The company rubric field and company evaluation collection remain separate. The shared weighted-score implementation preserves the existing company helper contract; unchanged `final-directive`, `company-applicants`, `v2-integration` and `workflow-rules` tests pass. `g.admins()` and notification deduplication are unchanged.

## Recorded interpretations

- **Item 2, §2 “create and deactivate admin users, assign roles”:** unspecified URLs use `/admin/users`, `/:id/deactivate`, `/:id/role`; deactivation uses existing `account_status: INACTIVE`.
- **Item 3, §2 company lifecycle:** company-suspension resumption belongs to OSF Admin+ company management. Student account suspension is account management, distinct from admin-user/role management; it also requires OSF Admin+.
- **Item 4, §5 “bulk-assign evaluator” and §2 exhaustive Evaluator capabilities:** assignment is OSF Admin+ queue management. Unspecified API names use PUT `/admin/evaluations/:id/assignee` and POST `/admin/evaluations/assign`; null unassigns; one atomic batch accepts at most 100 IDs, matching a queue page.
- **Item 5, §2 “View assigned or unassigned submissions”:** scope also applies to shortlist candidate reads and the generic status route, preventing alternate access paths. The board can retain a nonidentifying global capacity count.
- **Item 6, §3 scoring and §5 rubric configuration:** defaults use maximum 10 each and equal weights of 100/3. A distinct `challenges.osf_rubric` field keeps company criteria untouched. Read-time defaults require no seeded rows.
- **Item 7, §5 “short rationale” and number input:** new scores require nonempty criterion rationale up to 1000 characters; historical missing text stays empty. Fractional marks follow the existing engine. Saves carry the displayed rubric revision and reject stale forms with 409 so positional criterion IDs cannot silently change meaning.
- **Item 8, §3 revision retention:** retain available pre-feature state before its next overwrite. Recover old rubric definitions from immutable configuration audits where possible; reject unavailable definitions rather than guess. Previously lost score revisions, actors or timestamps cannot be fabricated.
- **Item 9, §5 old/new audit values together with §2 access/privacy:** global audit visibility does not expose protected answer/note text. Use revision metadata and score totals/outcomes; bulk parent events use bounded status counts while each application retains its individual old/new status audit.
- **Item 10, §4 “Evaluator opens it”:** unspecified route name is POST `/admin/evaluations/:id/open`. The screen invokes it only after a successful detail read. Every later open returns the current state without writes, including non-Submitted states.

Item 1's dedicated transactional backfill script and Items 6/8's storage choices were explicitly allowed by the supplied specification. Each interpretation is also recorded in its item commit message/progress entry.

## Operational limits and deliberately deferred work

All ten Loop 1 items are implemented. No live database migration, seeding, cleanup or production operation was performed. Guarded idempotent scripts for role backfill, legacy score migration and score-history backfill were exercised twice against isolated local test databases. Their usage commands and target restrictions are in the progress file; an operator must select the intended development/test database before executing them outside tests. Missing legacy roles already resolve to Super Admin at read time; legacy scores remain readable before migration.

History cannot reconstruct revisions overwritten before this feature existed. A historical custom rubric must be recoverable from its stored snapshot or configuration audit; otherwise a save/backfill fails safely. These are explicit data limitations, not silent data substitutions.

No browser, Playwright or UI automation ran, as required. Human review should check the functional weighted form and review-open interaction in the admin browser. After rubric edits, old marks are deliberately not prefilled under new labels; the complete immutable API history is available, while History-tab presentation remains Loop 2.

Deliberately left to Loops 2/3: queue/layout redesign, tabs and History presentation, student-visible feedback/publishing, Users and rubrics screens, and audit presentation/export enhancements. No student/company portal or UI redesign work was included.

Git uses the existing verified identity, main branch and normal non-forced pushes. There is one `loop1(item-N)` commit per item. Final commit author, remote SHA and clean-tree verification are reported after the last push; a commit cannot embed its own hash.
