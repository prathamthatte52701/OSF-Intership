# Master Prompt 01 — backend implementation

Scope: backend, MongoDB, authorization, business logic, tests and handoff. No frontend redesign.

Execution: implement → positive/negative/authorization/concurrency tests → fix → document → commit → continue.

| Phase | Work | Status |
| --- | --- | --- |
| 0 | Repository inspection and baseline | Build passed; Mongo tests network retry pending |
| 1 | Registration V2, policies, logo, duplicate flags | In progress |
| 2 | Company approval, correction, suspension | Pending |
| 3 | Separate admin authentication and APIs | Pending |
| 4 | Session lifetimes, remember me, revocation, origins | Pending |
| 5 | Challenge lifecycle, criteria, deadlines | Pending |
| 6 | Acceptance, atomic capacity, start timers, withdrawal | Pending |
| 7 | Evaluation drafts/publication, rankings, decisions | Pending |
| 8 | Allow-listed student views, consent and grants | Pending |
| 9 | Notifications, announcements, durable reminders | Pending |
| 10 | Scoped dashboards, analytics, CSV | Pending |
| 11 | Security/integrity review and indexes | Pending |
| 12 | Full integration, regression, break tests, handoff | Pending |

Existing: company/student auth, profiles/projects, challenges/applications/submissions, manual assessment review, talent and saved students. Missing: approval, admin, consent, notification infrastructure, V2 acceptance/evaluation lifecycle.

Preserve six unrelated untracked root PNGs. Never run seed cleanup against the configured database automatically.
