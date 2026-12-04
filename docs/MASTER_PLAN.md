# OSF integrated implementation plan

Scope follows the user's execution order and the two supplied master documents: backend first, functional frontend, shared light UI, review/fix loop, README, second review, backed-up development fixtures, commits and push. The latest requested fixture is 3 companies, 3 students and 1 admin; it supersedes the earlier no-demo instruction.

| Phase | Work | Status |
| --- | --- | --- |
| 0 | Repository, endpoint, index and existing UI inspection | Complete; baseline 31 backend tests passed |
| 1 | Registration V2, versioned policies and private logo | Implemented and integration tested |
| 2 | Approval, correction, reapplication, suspension and reapproval | Implemented; task-time holds and explicit resumption reviewed |
| 3 | Independent admin authentication and oversight | Implemented and tested |
| 4 | Session limits, remember me, rotation, revocation and origins | Complete; final backend regression 58/58 passed |
| 5 | Challenge lifecycle, deadlines, criteria and formats | Implemented and tested |
| 6 | Atomic acceptance/capacity, explicit timers and withdrawal | Implemented; concurrency/rollback tests passed |
| 7 | Draft/final evaluations, rankings and manual outcomes | Implemented and tested |
| 8 | Minimal company views and scoped student consent | Implemented; cross-role and withdrawal tests passed |
| 9 | Notifications, announcements and durable reminders | Implemented; restart deduplication tested |
| 10 | Role-scoped dashboards, UTC filters and private-safe CSV | Implemented and tested |
| 11 | Security, indexes and credential race review | Complete; final backend regression 58/58 passed |
| 12 | Backend handoff and integrated frontend | Implemented; production client build passes |
| 13 | Four-step registration and all three responsive portals | Complete; real Edge 4/4 and final-fixture UI checks passed |
| 14 | README then second frontend/backend/UI review | Complete; second review fixes and retests passed |
| 15 | Verified development backup and exact 3/3/1 fixtures | Complete; verified test database, backed up, 7 logins/index preservation passed |
| 16 | Final report, reviewed commits and verified push to main | Complete; final delivery verification recorded in report |

Preserve six unrelated untracked root PNGs. Tests create and drop only their own osf_test_* databases. Actual application cleanup requires positive development identity and a verified backup, and preserves indexes/collections. Production/unrelated databases are excluded. Study remains pending; actual SMTP and public production deployment are separate verification limits.
