# MongoDB collections and integrity

MongoDB is the only database. `server/repositories/mongo/ensureIndexes.js` creates indexes idempotently. Critical V2 transactions require a replica set or sharded cluster. Atlas development connection has been verified with transaction support. No production database is used for tests.

| Collections | Purpose / constraints |
| --- | --- |
| companies, users | Email-case-insensitive uniqueness; one company user; separate email and approval states; approval/date and duplicate-name indexes |
| otp_challenges, student_otp_challenges | One challenge per account; HMAC hashes, expiry and attempt checks on reads |
| sessions, student_sessions, admin_sessions | Unique token hashes, TTL expiry dates; ownership indexes; expiration enforced before TTL deletion |
| admin_users, bootstrap_locks | Unique admin email; first-admin lock; no public registration; role `SUPPORT_INVESTIGATOR` is read-only and outside the Admin Panel |
| support_sessions | Same unique token hash, TTL and owner indexes as admin_sessions |
| contact_requests | Student/company support requests; session-derived requester and email; optional owned record links; one attachment; time, requester and link indexes; no status and no edit route |
| students, student_skills, student_projects | One profile per account; unique student/skill case-insensitively; ordered project access |
| challenges | Company/date index, status/application-window index; embedded required skills and immutable-after-participation rubric; capacity counter and operation revision |
| applications | Unique challenge/student; student/challenge history and deadline indexes; acceptance, explicit start and backend deadline |
| submissions, submission_files | One submission per application; opaque unique file keys; authorized downloads only, files live in ignored server/uploads |
| evaluations | One evaluation per application; publication/ranking index; draft/private notes versus published student DTO |
| skill_assessments, skill_assessment_questions, skill_assessment_attempts | Existing manually reviewed MCQs; ordered unique question positions; one attempt per student/assessment; answer keys excluded from student DTOs |
| saved_students | Unique company/student; company-only note |
| approval_history, audit_logs | Actor, transition/action, resource and backend timestamp; time indexes; no passwords/tokens/private released values |
| notifications, announcements | Recipient/date/unread indexes; deterministic event-resource-recipient IDs deduplicate reminder/retry delivery |
| private_data_requests | Unique pending company/student via partial index; immutable requested scope and explicit consent history |
| private_data_grants | Request/company/student/field scope; active flag; grant access serialized with withdrawal |
| registration_logos, company_logos | Temporary one-use capability hashes with 30-minute TTL; max 2MB validated image; private stored image bytes |
| company_password_resets | Per-user HMAC OTP, cooldown, expiry and five-attempt cap; atomic consume/reset/session revocation |
| development_metadata | Explicit OSF development marker and synthetic fixture version; never authorizes arbitrary production-name cleanup |

## State machines

Company email state remains PENDING → VERIFIED independently of approval. Approval: PENDING_APPROVAL → UNDER_REVIEW → MORE_INFORMATION_REQUIRED/APPROVED/REJECTED. More-info corrections resubmit to pending. Rejected reapplication requires an explicit flag, at least 24h, max three. APPROVED → SUSPENDED → APPROVED; major identity edits → pending reapproval. Missing approval is pending.

Challenge: DRAFT → PUBLISHED → PAUSED/PUBLISHED, CLOSED or ARCHIVED. Closed can only archive. Company review/suspension holds active challenges as SUSPENDED, with suspended_from and timestamp. Admin approval alone does not resume them; explicit admin action restores only their prior published/paused state. Closed/archived challenges never reopen; remaining participant time is compensated while preserving those states.

Application: PENDING → ACCEPTED or REJECTED; pending/accepted may WITHDRAW. ACCEPTED → IN_PROGRESS only through explicit student start. Individual deadline = backend start + full duration, bounded by final deadline. IN_PROGRESS → SUBMITTED; updates until deadline. Unsubmitted active work expires, except during an authorized company hold.

Evaluation: DRAFT → PUBLISHED once every criterion is scored. Published immutable; exact maximum and 100% weight checks. Outcomes SHORTLISTED/SELECTED/NOT_SELECTED are manual and recorded separately; tied scores share competition ranks.

Consent: PENDING_ADMIN → AWAITING_STUDENT → CONSENTED or DECLINED. Only consented requests can be admin-approved. Approved grants expose exactly the consented fields to the requesting company while a hiring selection still applies. Student withdrawal revokes future reads. Denial/decline/withdrawal closes pending uniqueness scope.

## Cleanup and recovery

`server/scripts/development-data.js` positively identifies a development target, rejects unrelated nonempty collections, backs up documents plus index definitions to ignored local files, verifies readback, then transactionally installs the user-requested synthetic 3-company/3-student/1-admin dataset. It never drops a database or collection. Production NODE_ENV is rejected. The default `test` database additionally requires a known legacy demo fingerprint or explicit OSF development marker. Backups and credentials are never committed.

Tests use isolated osf_test_<random> databases and drop only their own named databases after execution. Final application data replacement runs separately, only after verification. See final report for actual backup path, target, counts and result; this document does not claim cleanup has already run.
