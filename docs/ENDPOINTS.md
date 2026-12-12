# Endpoint source inventory

Static declarations; dynamic routes are described in API_CONTRACT.md. Lifecycle writes belong solely to workflow.js.

| Method | Path | Source |
| --- | --- | --- |
| GET | `/api/company/dashboard` | `server/analytics.js:14` |
| GET | `/api/student/dashboard` | `server/analytics.js:18` |
| GET | `/api/admin/dashboard` | `server/analytics.js:22` |
| GET | `/api/company/challenges/:id/results.csv` | `server/analytics.js:25` |
| POST | `/api/auth/forgot-password` | `server/companyRecovery.js:9` |
| POST | `/api/auth/reset-password` | `server/companyRecovery.js:18` |
| POST | `/api/company/private-data-requests` | `server/consent.js:11` |
| GET | `/api/company/private-data-requests` | `server/consent.js:21` |
| GET | `/api/admin/private-data-requests` | `server/consent.js:22` |
| POST | `/api/admin/private-data-requests/:id/request-consent` | `server/consent.js:23` |
| GET | `/api/student/private-data-requests` | `server/consent.js:26` |
| POST | `/api/student/private-data-requests/:id/consent` | `server/consent.js:27` |
| POST | `/api/admin/private-data-requests/:id/approve` | `server/consent.js:33` |
| POST | `/api/admin/private-data-requests/:id/deny` | `server/consent.js:41` |
| POST | `/api/student/private-data-requests/:id/withdraw` | `server/consent.js:45` |
| GET | `/api/company/private-data-requests/:id/data` | `server/consent.js:51` |
| POST | `/api/admin/auth/login` | `server/governance.js:20` |
| GET | `/api/admin/auth/session` | `server/governance.js:31` |
| POST | `/api/admin/auth/logout` | `server/governance.js:32` |
| POST | `/api/admin/auth/logout-all` | `server/governance.js:33` |
| GET | `/api/admin/auth/sessions` | `server/governance.js:34` |
| DELETE | `/api/admin/auth/sessions/:id` | `server/governance.js:35` |
| GET | `/api/admin/settings` | `server/governance.js:36` |
| POST | `/api/admin/auth/change-password` | `server/governance.js:37` |
| GET | `/api/company/approval` | `server/governance.js:44` |
| POST | `/api/company/approval/resubmit` | `server/governance.js:49` |
| PUT | `/api/company/registration` | `server/governance.js:50` |
| GET | `/api/admin/companies` | `server/governance.js:65` |
| GET | `/api/admin/companies/:id` | `server/governance.js:70` |
| GET | `/api/admin/companies/:id/logo` | `server/governance.js:75` |
| POST | `/api/admin/companies/:id/approval` | `server/governance.js:76` |
| POST | `/api/admin/companies/:id/challenges/:challengeId/resume` | `server/governance.js:80` |
| GET | `/api/admin/students` | `server/governance.js:95` |
| POST | `/api/admin/students/:id/status` | `server/governance.js:96` |
| GET | `/api/admin/challenges` | `server/governance.js:105` |
| GET | `/api/admin/audit-logs` | `server/governance.js:106` |
| GET | `/api/health` | `server/index.js:127` |
| GET | `/api/registration-options` | `server/index.js:128` |
| GET | `/api/policies` | `server/index.js:129` |
| POST | `/api/registrations` | `server/index.js:134` |
| POST | `/api/registrations/:id/resend-otp` | `server/index.js:145` |
| POST | `/api/registrations/:id/verify-email` | `server/index.js:162` |
| POST | `/api/registrations/:id/resend-setup` | `server/index.js:183` |
| POST | `/api/auth/resend-password-setup` | `server/index.js:191` |
| POST | `/api/auth/setup-password` | `server/index.js:208` |
| POST | `/api/auth/login` | `server/index.js:220` |
| GET | `/api/auth/session` | `server/index.js:239` |
| POST | `/api/auth/logout` | `server/index.js:241` |
| POST | `/api/auth/logout-all` | `server/index.js:247` |
| GET | `/api/company/profile` | `server/index.js:252` |
| PUT | `/api/company/logo` | `server/index.js:258` |
| GET | `/api/company/logo` | `server/index.js:265` |
| POST | `/api/company/profile` | `server/index.js:271` |
| POST | `/api/auth/change-password` | `server/index.js:294` |
| POST | `/api/registration-logo` | `server/logos.js:14` |
| POST | `/api/company/challenges/:id/announcements` | `server/notifications.js:29` |
| POST | `/api/student/auth/register` | `server/platform.js:178` |
| POST | `/api/student/auth/verify-email` | `server/platform.js:193` |
| POST | `/api/student/auth/resend-otp` | `server/platform.js:209` |
| POST | `/api/student/auth/login` | `server/platform.js:225` |
| GET | `/api/student/auth/session` | `server/platform.js:243` |
| POST | `/api/student/auth/logout` | `server/platform.js:244` |
| POST | `/api/student/auth/change-password` | `server/platform.js:252` |
| POST | `/api/student/auth/logout-all` | `server/platform.js:270` |
| POST | `/api/student/auth/forgot-password` | `server/platform.js:275` |
| POST | `/api/student/auth/reset-password` | `server/platform.js:289` |
| GET | `/api/student/profile` | `server/platform.js:307` |
| PUT | `/api/student/profile` | `server/platform.js:311` |
| POST | `/api/student/projects` | `server/platform.js:330` |
| PUT | `/api/student/projects/:id` | `server/platform.js:338` |
| DELETE | `/api/student/projects/:id` | `server/platform.js:346` |
| GET | `/api/students/:id` | `server/platform.js:351` |
| GET | `/api/challenges` | `server/platform.js:359` |
| GET | `/api/challenges/:id` | `server/platform.js:366` |
| GET | `/api/student/applications` | `server/platform.js:372` |
| GET | `/api/company/challenges` | `server/platform.js:378` |
| GET | `/api/company/challenges/:id/applications` | `server/platform.js:384` |
| GET | `/api/company/applications/:id` | `server/platform.js:393` |
| GET | `/api/company/applications/:id/student` | `server/platform.js:402` |
| GET | `/api/company/applications/:id/file` | `server/platform.js:408` |
| GET | `/api/student/applications/:id/file` | `server/platform.js:412` |
| PUT | `/api/student/applications/:id/file` | `server/platform.js:416` |
| PUT | `/api/student/applications/:id/draft` | `server/platform.js:446` |
| PUT | `/api/student/applications/:id/submission` | `server/platform.js:458` |
| GET | `/api/student/applications/:id/submission` | `server/platform.js:472` |
| GET | `/api/student/applications/:id/submission/versions` | `server/platform.js` — retained submission history (FRD section 11) |
| GET | `/api/company/applications/:id/submission` | `server/platform.js:478` |
| POST | `/api/company/assessments` | `server/platform.js:497` |
| GET | `/api/company/assessments` | `server/platform.js:507` |
| PUT | `/api/company/assessments/:id` | `server/platform.js:510` |
| POST | `/api/company/assessments/:id/questions` | `server/platform.js:523` |
| PUT | `/api/company/assessments/:id/questions/:questionId` | `server/platform.js:537` |
| DELETE | `/api/company/assessments/:id/questions/:questionId` | `server/platform.js:552` |
| POST | `/api/company/assessments/:id/publish` | `server/platform.js:558` |
| POST | `/api/company/assessments/:id/close` | `server/platform.js:564` |
| GET | `/api/student/assessments` | `server/platform.js:569` |
| GET | `/api/student/assessments/:id` | `server/platform.js:572` |
| POST | `/api/student/assessments/:id/attempts` | `server/platform.js:577` |
| GET | `/api/student/assessment-attempts` | `server/platform.js:584` |
| GET | `/api/student/assessment-attempts/:id` | `server/platform.js:589` |
| PUT | `/api/student/assessment-attempts/:id/answers` | `server/platform.js:595` |
| GET | `/api/company/assessments/:id/attempts` | `server/platform.js:618` |
| GET | `/api/company/assessment-attempts/:id` | `server/platform.js:622` |
| PUT | `/api/company/assessment-attempts/:id/evaluation` | `server/platform.js:626` |
| GET | `/api/company/talent` | `server/platform.js:638` |
| GET | `/api/company/talent/:id` | `server/platform.js:653` |
| GET | `/api/company/saved-students` | `server/platform.js:658` |
| POST | `/api/company/saved-students/:studentId` | `server/platform.js:666` |
| DELETE | `/api/company/saved-students/:studentId` | `server/platform.js:672` |
| GET | `/api/company/challenges/:id` | `server/workflow.js:16` |
| GET | `/api/company/applications/:id/evaluation` | `server/workflow.js:17` |
| POST | `/api/company/challenges` | `server/workflow.js:18` |
| PUT | `/api/company/challenges/:id` | `server/workflow.js:19` |
| POST | `/api/company/challenges/:id/extend-deadline` | `server/workflow.js:21` |
| GET | `/api/student/challenges/:id/eligibility` | `server/workflow.js` — `{eligible,code,reason,applicationId?}` from `server/eligibility.js` |
| POST | `/api/student/challenges/:id/accept` | `server/workflow.js` — decision D1 self-accept; replaces the removed apply and company accept/reject routes |
| POST | `/api/student/applications/:id/start` | `server/workflow.js:23` |
| POST | `/api/student/applications/:id/withdraw` | `server/workflow.js:24` |
| PUT | `/api/company/applications/:id/evaluation` | `server/workflow.js:26` |
| POST | `/api/company/applications/:id/evaluation/publish` | `server/workflow.js:27` |
| POST | `/api/company/applications/:id/decision` | `server/workflow.js` — always 403 PERMISSION_DENIED (decision D2: OSF records outcomes) |
| POST | `/api/admin/applications/:id/status` | `server/adminControls.js` — admin only; `{status}` one of the OSF/company-stage statuses; guarded by `server/applicationStatus.js` |
| GET | `/api/company/challenges/:id/rankings` | `server/workflow.js:29` |

Backend loop Item 5: POST /api/auth/login, /api/student/auth/login and /api/admin/auth/login each perform one Argon2id verification for an eligible credential or a fixed startup dummy hash. Unknown/ineligible accounts keep their existing generic 401 and failed-login limits. No endpoint or success-response shape changed.

Backend loop Item 2 applies to all API error responses, including JSON parser, upload/download callbacks, guards and rate limiters. Existing `error` text remains; `code` and `next` are added. Session guards distinguish absent role cookie (`UNAUTHENTICATED`) from present invalid/expired/revoked role cookie (`SESSION_EXPIRED`). Non-approved operational company routes return `COMPANY_NOT_APPROVED`, naming the stored approval state. Foreign writes return `ORIGIN_NOT_ALLOWED`. Unknown API paths now return JSON `NOT_FOUND`.

Item 3: POST `/api/student/applications/:id/start` now requires literal `{acceptShortenedWindow:true}` for a capped duration. Otherwise 409 LATE_START_CONFIRMATION_REQUIRED carries the offered times. Under one hour returns START_WINDOW_TOO_SHORT; expired deadline remains CONFLICT. Successful start adds deadlineShortened, plus normalDurationDays/grantedHours only when shortened. See API_CONTRACT.md.

Item1 admin session only: POST `/api/admin/challenges/:id/close` (required reason, transactional PUBLISHED/PAUSED -> CLOSED); GET `/api/admin/applications` (filters/pagination); GET `/api/admin/applications/:id` (safe detail + submission metadata); GET `/api/admin/export/applications.csv`; GET `/api/admin/export/challenges.csv` (filtered5000-row cap, formula-safe, audited). Live GET `/api/admin/challenges` moved from governance.js to adminControls.js and retains legacy rows with filters/pagination/closure metadata. Company challenge DTOs add closedBy/closedReason/closedAt where present. See API_CONTRACT.md for precise privacy and error shapes.

Item6: GET `/api/policies` reads docs/POLICIES.md and returns current release versions/content without the obsolete pre-release flag. GET `/api/registration-options` and POST `/api/registrations` use the same POLICIES constants. Both current versions and explicit acceptances are required; acceptance time is server-generated. Public policy pages provide date, numbered sections and anchored TOCs.

| GET | `/api/admin/evaluations` | `server/osfEvaluation.js` |
| GET | `/api/admin/evaluations/:id` | `server/osfEvaluation.js` |
| GET | `/api/admin/evaluations/:id/file` | `server/osfEvaluation.js` |
| PUT | `/api/admin/evaluations/:id` | `server/osfEvaluation.js` |
| POST | `/api/admin/evaluations/:id/questions` | `server/crossQuestions.js` |
| GET | `/api/student/applications/:id/questions` | `server/crossQuestions.js` |
| PUT | `/api/student/applications/:id/questions/:round` | `server/crossQuestions.js` |
| GET | `/api/admin/challenges/:id/shortlist` | `server/shortlist.js` |
| POST | `/api/admin/challenges/:id/shortlist` | `server/shortlist.js` |
| POST | `/api/admin/applications/:id/company-stage` | `server/companyStage.js` |
| POST | `/api/student/contact-requests` | `server/contactRequests.js` |
| GET | `/api/student/contact-requests` | `server/contactRequests.js` |
| PUT | `/api/student/contact-requests/:id/attachment` | `server/contactRequests.js` |
| POST | `/api/company/contact-requests` | `server/contactRequests.js` |
| GET | `/api/company/contact-requests` | `server/contactRequests.js` |
| PUT | `/api/company/contact-requests/:id/attachment` | `server/contactRequests.js` |
| POST | `/api/support/auth/login` | `server/support.js` |
| POST | `/api/support/auth/login/verify-2fa` | `server/support.js` |
| GET | `/api/support/auth/session` | `server/support.js` |
| POST | `/api/support/auth/logout` | `server/support.js` |
| GET | `/api/support/overview` | `server/supportRequests.js` |
| GET | `/api/support/contact-requests` | `server/supportRequests.js` |
| GET | `/api/support/contact-requests/:id` | `server/supportRequests.js` |
| GET | `/api/support/contact-requests/:id/attachments/:attachmentId` | `server/supportRequests.js` |
| GET | `/api/support/search` | `server/supportSearch.js` |
| GET | `/api/support/students/:id` | `server/supportRecords.js` |
| GET | `/api/support/companies/:id` | `server/supportRecords.js` |
| GET | `/api/support/challenges/:id` | `server/supportRecords.js` |
| GET | `/api/support/submissions/:id` | `server/supportRecords.js` |
| GET | `/api/support/submissions/:id/file` | `server/supportRecords.js` |
| GET | `/api/support/submissions/:id/evaluation` | `server/supportRecords.js` |
| GET | `/api/support/submissions/:id/history` | `server/supportRecords.js` |
| GET | `/api/support/investigations/:requestId` | `server/supportInvestigation.js` |
| POST | `/api/admin/users/:id/two-factor/reset` | `server/governance.js` |
