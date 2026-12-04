# Technical study — PENDING

Feature ideation is complete. Technical study is intentionally postponed and must not be marked complete when implementation finishes.

A future session must explain each feature in small, manageable parts using simple English, brief but medium depth: meaning, why OSF needs it, frontend behavior, backend behavior, MongoDB behavior, communication, security, validation and edge cases. Avoid repeating understood authentication fundamentals except to explain new mechanisms.

| Feature to study | Files / API reference | Study status |
| --- | --- | --- |
| Registration metadata and versioned consent | validation.js; registration API | Pending |
| Approval and identity reapproval | API_CONTRACT.md, Phase 2 | Pending |
| Admin authorization and sessions | API_CONTRACT.md, Phases 3–4 | Pending |
| Lifecycle and atomic participant capacity | API_CONTRACT.md, Phases 5–6 | Pending |
| Weighted evaluation and ranking | API_CONTRACT.md, Phase 7 | Pending |
| Privacy allow-lists and scoped consent | API_CONTRACT.md, Phase 8 | Pending |
| Durable notifications and reminders | API_CONTRACT.md, Phase 9 | Pending |
| Scoped aggregation and safe CSV | API_CONTRACT.md, Phase 10 | Pending |
| MongoDB integrity and failure recovery | API_CONTRACT.md, Phase 11 | Pending |

Do not begin teaching during implementation unless requested.

## Actual implementation references for later sessions

All entries remain **pending study**, including those whose implementation/tests are complete.

- Four-step registration, policy versions and one-use logo capability: client/src/workspace/AccountFlows.jsx; server/registration.js, logos.js, repositories/mongo/auth.js; `/registration-options`, `/registration-logo`, `/registrations`, `/policies`.
- Approval/reapproval and task-time protection: client/src/workspace/CompanyWorkspace.jsx, AdminWorkspace.jsx; server/governance.js and repositories/mongo/governance.js; `/company/approval`, `/company/registration`, `/admin/companies/:id/approval`.
- Shared portal shell, errors, dialogs and responsive controls: client/src/workspace/Shell.jsx, UI.jsx, api.js, workspace.css.
- Challenge lifecycle, atomic acceptance, start timers and rollback: client/src/workspace/CompanyChallenges.jsx and student/StudentPages.jsx; server/workflowRules.js, workflow.js and repositories/mongo/workflow.js; `/company/challenges`, `/company/applications/:id/accept`, `/student/applications/:id/start`.
- Weighted evaluation, immutable publication, manual outcomes and truthful funnel history: CompanyChallenges.jsx; server/workflowRules.js, analytics.js; evaluation/publish, decision, rankings and dashboard APIs.
- Minimal student DTO, explicit consent and withdrawal: SharedPages.jsx; server/privacy.js, consent.js and repositories/mongo/student.js; role-specific private-data-request APIs.
- Notification ownership, read state and durable reminder deduplication: SharedPages.jsx, Shell.jsx; server/notifications.js and governance repository; role notifications APIs.
- Admin role, first-admin bootstrap and credential recovery: AdminWorkspace.jsx; server/sessions.js, governance.js, companyRecovery.js, scripts/bootstrap-admin.js.
- Backup safety, database identity, index preservation and synthetic development fixtures: server/scripts/development-data.js; server/test/development-data.test.js.
- Real browser integration, isolated MongoDB, SMTP stubs and responsive/keyboard evidence: client/test/platform.spec.js and server/test/v2-integration.test.js. Explain what a test proves and what real SMTP/production checks remain separate.
