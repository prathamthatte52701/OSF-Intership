# Contact & Investigation Panel — Backend Loop 1 progress

Specification: "OSF INSIDER — Contact & Investigation Panel, Feature Requirements & Development Brief"
(`osf latest kaam .docx`, supplied by the product owner; not stored in this repository).

Rules: items run in order, one commit each (`contact-loop1(item-N): …`), full server suite after each item.
Resume at the first item not marked `DONE`.

Test command: `npm test --workspace @osf/server` (local replica set; on this machine with
`MONGOMS_VERSION=7.0.14`, the cached binary).

| Item | Subject | Status |
| --- | --- | --- |
| 1 | Contact request records and submission routes | DONE |
| 2 | Support Investigator role, read-only lock | DONE |
| 3 | Internal evaluator notes hidden by default | DONE |
| 4 | Demo investigator accounts | DONE |
| 5 | Verification pass | DONE |

## Item 1 — Contact request records and submission routes (DONE)

Built: `contact_requests` collection and indexes; `POST`/`GET /student/contact-requests` and
`/company/contact-requests`; `PUT …/:id/attachment`. The submission upload code in `platform.js` is now one
shared helper (`uploadBody`, `storeUpload`, `removeUpload`) used by both.

- INTERPRETATION: the doc describes the panel reading stored requests with a request ID, submitted date and
  attachments, and §5.1 says students and companies submit them from their dashboards. No such feature existed,
  so the submission side is a required dependency and is built to the §3B field list.
- INTERPRETATION: no `status` field. §3B only forbids a control that changes it; nothing displays or sets one.
- INTERPRETATION: one supporting attachment per request, the same count a submission keeps, with the same types,
  content checks and 10 MB limit. It cannot be replaced, so the original request is never edited. The API returns
  a list (`attachments`) because §3B says "attachments"; the count is one constant.
- INTERPRETATION: any signed-in company may submit, whatever its approval state, since a held or rejected company
  is one that needs support.
- INTERPRETATION: `requester_id` is the account that submitted (student account ID, or company ID).
  `requester_name` is the student's profile name (empty if no profile yet) or the company name. The email is the
  account's registered email.
- INTERPRETATION: `submission_id` stores the Submission ID people are shown (`OSF-XXXXXXXX`).
- INTERPRETATION: "belongs to the requester" means, for a student: their own profile, the challenges they applied
  to, those challenges' companies, their own submitted work. For a company: itself, its own challenges, students
  who applied to them, and work submitted to them.
- INTERPRETATION: no admin notification. Existing `g.admins` notices are for events an admin acts on in the Admin
  Panel; admins have no contact-request screen, and the investigator sees new requests in the panel (§3A).

Test result: full server suite 237 passed, 0 failed, 0 skipped.

## Item 2 — Support Investigator role, locked read-only at the backend (DONE)

Built: role `SUPPORT_INVESTIGATOR` (`roles.js`), kept out of `ADMIN_ROLES`; cookie `osf_support_session`;
`support_sessions` collection; `POST /support/auth/login`, `…/verify-2fa`, `…/logout`, `GET /support/auth/session`;
`supportAuth`; a write guard on all of `/api/support`. Admin sign-in and 2FA moved into `accountAuth.js` and are
shared by both panels (same hashing, lockout counter, OTP challenges, 4-hour non-persistent session).

- INTERPRETATION: keeping the role out of `ADMIN_ROLES` means every existing admin route refuses it by default.
- INTERPRETATION: correct credentials on the wrong panel get 403 with a plain message; wrong ones stay 401.
- INTERPRETATION: a support cookie with no admin cookie gets 403 on admin routes, except
  `GET /admin/auth/session`, which stays 401 so the admin portal still shows its sign-in page (cookies ignore
  ports, so one browser can hold both).
- INTERPRETATION: a Super Admin may create or assign the role. Moving an account into or out of it ends the
  sessions of the panel it leaves; deactivating or resetting the password ends both.
- INTERPRETATION: admin notifications skip support accounts, which cannot open the Admin Panel.
- INTERPRETATION: support sessions use the same signed-in rate limit as other sessions.

For the frontend loop:
- Support sign-in is a POST on a non-admin path, so `protectOrigin` expects `APP_ORIGIN` (port 3000). A panel served
  from another origin needs that origin allowed.
- The admin evaluator dropdown is filled from `/admin/users`, which now includes support accounts. The server
  refuses to assign one (409); the dropdown should filter them out.
- Two-factor can be on for a support account, but there is no route for the investigator to switch it.

Test result: full server suite 242 passed, 0 failed, 0 skipped. With the role added to `ADMIN_ROLES` and the write
guard removed, all the new tests fail (checked, then restored).

## Item 3 — Internal evaluator notes hidden by default (DONE)

Built: `includeInternalNotes` (default `false`) on `osfEvaluationView`, `scoreRevisionView` and the Top 10
candidate row (`candidateView` in `shortlist.js`). The Admin Panel callers opt in; their responses are unchanged.

- INTERPRETATION: the same rule covers the company's private applicant notes, which `listForChallenge` returns as
  `internalNotes`. Only the owning company's applicant list asks for them.
- When the flag is off the key is absent, not blank.
- A test sweeps every registered `/support` GET route for note fields and fails if a route is added without a
  sample request in `SUPPORT_REQUESTS` (`server/test/internal-notes.test.js`).

Test result: full server suite 246 passed, 0 failed, 0 skipped.

## Item 4 — Demo investigator accounts and the credentials file (DONE)

Built: `installSupportAccounts` in `server/scripts/development-data.js`, run with
`--database=<db> --execute --support-accounts`. It only inserts, in one transaction, with `role`
`SUPPORT_INVESTIGATOR`, `account_status` `ACTIVE` and two-factor off; running it twice adds nothing.

Done on the `test` development database: two accounts, Nisha Menon and Farhan Sheikh. Their rows were appended to
the ignored `DEMO_ACCOUNTS.md`; the shared password is read from that file and is in no tracked file. Both accounts
were then signed in through `/support/auth/login` against that database (200, session 200) and refused by
`/admin/auth/login` (403).

- INTERPRETATION: the full reset refuses a database holding collections it does not list, and it deletes data. The
  new path deletes nothing, so it keeps the same development-database identification (marker, or an `osf_*` test
  name, never production) without the delete-protection sweep.
- Note: while checking the credentials file layout, the shared local password was shown once in the agent's own
  terminal output. It was not written to any tracked file.

Test result: full server suite 247 passed, 0 failed, 0 skipped.

## Item 5 — Verification pass (DONE)

- §2, §6, §7 re-read against the code. Every write route is refused to the role; the namespace is read-only apart
  from its own session routes; there is no export or download route; sessions are individual, HttpOnly,
  non-persistent, four hours. §7's audit of access to sensitive records has nothing to record yet: no support route
  reads platform records until the next loop, which must add that audit with the reads.
- Default deny is a test, not a one-off check: `server/test/support-default-deny.test.js` probes all 188
  registered routes with a support session and with a forged admin session. No non-GET route is reachable by the role
  except `POST /support/auth/logout`; the other support auth writes are the sign-in routes.
- A separate read-only review (access control, specification match, regressions) found no way past the lock.
  Fixed from it: the 2FA step now writes the account row, so a role change in the same instant cannot yield a
  session for the old role; the development script now rejects unknown arguments, so a mistyped
  `--support-accounts` cannot become the full reset.
- Builds: `npm run build` (public and admin) passed.
- Final test run: 248 passed, 0 failed, 0 skipped.

## Open points for the product owner and the frontend loop

1. Admin Panel screens were not touched (backend only). The "Assign evaluator" dropdown and filter now list the two
   support accounts, and choosing one fails with 409. "Edit role" on a support account shows EVALUATOR because the
   list lacks the new role. Both need a small `.jsx` change.
2. A student can link a challenge or company only after applying to it. A student who could not accept a challenge
   has to describe it in the text. Say so if published challenges should be linkable.
3. The optional email code works for support accounts but no screen or route switches it on for them.
4. A student with no saved profile is recorded without a requester name (the email is still recorded).
5. The support panel's sign-in origin: see Item 2.

## Route access table

### Reachable by a Support Investigator session (2)

Its own session: read it, or end it.

```
GET /support/auth/session
POST /support/auth/logout
```

### Public, no sign-in (27)

Open to any anonymous visitor. A support session adds nothing: none of these reads the support cookie to decide access.

```
GET /challenges
GET /challenges/:id
GET /health
GET /policies
GET /registration-options
POST /admin/auth/login
POST /admin/auth/login/verify-2fa
POST /auth/forgot-password
POST /auth/login
POST /auth/logout
POST /auth/resend-password-setup
POST /auth/reset-password
POST /auth/setup-password
POST /registration-logo
POST /registrations
POST /registrations/:id/resend-otp
POST /registrations/:id/resend-setup
POST /registrations/:id/verify-email
POST /student/auth/forgot-password
POST /student/auth/login
POST /student/auth/logout
POST /student/auth/register
POST /student/auth/resend-otp
POST /student/auth/reset-password
POST /student/auth/verify-email
POST /support/auth/login
POST /support/auth/login/verify-2fa
```

### Refused: Admin Panel routes (403 with a support cookie, 403 with a forged admin session) (59)

The role is not in `ADMIN_ROLES`, and a support cookie is not an admin session.

```
DELETE /admin/auth/sessions/:id
GET /admin/applications
GET /admin/applications/:id
GET /admin/audit-logs
GET /admin/audit-logs/export.csv
GET /admin/auth/sessions
GET /admin/challenges
GET /admin/challenges/:id/osf-rubric
GET /admin/challenges/:id/shortlist
GET /admin/companies
GET /admin/companies/:id
GET /admin/companies/:id/logo
GET /admin/company-evaluations
GET /admin/dashboard
GET /admin/dashboard/evaluation-overview
GET /admin/evaluations
GET /admin/evaluations/:id
GET /admin/evaluations/:id/file
GET /admin/evaluations/:id/student
GET /admin/evaluations/export.csv
GET /admin/export/applications.csv
GET /admin/export/challenges.csv
GET /admin/notifications
GET /admin/notifications/unread-count
GET /admin/private-data-requests
GET /admin/settings
GET /admin/students
GET /admin/users
POST /admin/applications/:id/company-stage
POST /admin/applications/:id/status
POST /admin/auth/change-password
POST /admin/auth/logout
POST /admin/auth/logout-all
POST /admin/auth/two-factor/confirm
POST /admin/auth/two-factor/request
POST /admin/challenges/:id/close
POST /admin/challenges/:id/shortlist
POST /admin/companies/:id/approval
POST /admin/companies/:id/challenges/:challengeId/resume
POST /admin/evaluations/:id/feedback/publish
POST /admin/evaluations/:id/open
POST /admin/evaluations/:id/questions
POST /admin/evaluations/:id/questions/:round/reviewed
POST /admin/evaluations/assign
POST /admin/notifications/:id/read
POST /admin/notifications/read-all
POST /admin/private-data-requests/:id/approve
POST /admin/private-data-requests/:id/deny
POST /admin/private-data-requests/:id/request-consent
POST /admin/students/:id/status
POST /admin/users
POST /admin/users/:id/deactivate
PUT /admin/challenges/:id/osf-rubric
PUT /admin/evaluations/:id
PUT /admin/evaluations/:id/assignee
PUT /admin/evaluations/:id/questions/:round
PUT /admin/evaluations/:id/questions/:round/deadline
PUT /admin/evaluations/:id/rank-override
PUT /admin/users/:id/role
```

### Refused: company and student routes (401) (99)

They need a company or student session, which a support account does not have.

```
DELETE /company/assessments/:id/questions/:questionId
DELETE /company/saved-students/:studentId
DELETE /student/projects/:id
GET /auth/session
GET /company/applications/:id
GET /company/applications/:id/evaluation
GET /company/applications/:id/file
GET /company/applications/:id/student
GET /company/applications/:id/submission
GET /company/approval
GET /company/assessment-attempts/:id
GET /company/assessments
GET /company/assessments/:id/attempts
GET /company/challenges
GET /company/challenges/:id
GET /company/challenges/:id/applications
GET /company/challenges/:id/rankings
GET /company/challenges/:id/results.csv
GET /company/contact-requests
GET /company/dashboard
GET /company/logo
GET /company/notifications
GET /company/notifications/unread-count
GET /company/private-data-requests
GET /company/private-data-requests/:id/data
GET /company/profile
GET /company/saved-students
GET /company/talent
GET /company/talent/:id
GET /student/applications
GET /student/applications/:id/feedback
GET /student/applications/:id/file
GET /student/applications/:id/questions
GET /student/applications/:id/submission
GET /student/applications/:id/submission/versions
GET /student/assessment-attempts
GET /student/assessment-attempts/:id
GET /student/assessments
GET /student/assessments/:id
GET /student/auth/session
GET /student/challenges/:id/eligibility
GET /student/contact-requests
GET /student/dashboard
GET /student/notifications
GET /student/notifications/unread-count
GET /student/private-data-requests
GET /student/profile
GET /students/:id
POST /auth/change-password
POST /auth/logout-all
POST /company/applications/:id/decision
POST /company/applications/:id/evaluation/publish
POST /company/approval/resubmit
POST /company/assessments
POST /company/assessments/:id/close
POST /company/assessments/:id/publish
POST /company/assessments/:id/questions
POST /company/challenges
POST /company/challenges/:id/announcements
POST /company/challenges/:id/archive
POST /company/challenges/:id/close
POST /company/challenges/:id/extend-deadline
POST /company/challenges/:id/pause
POST /company/challenges/:id/publish
POST /company/challenges/:id/resume
POST /company/contact-requests
POST /company/notifications/:id/read
POST /company/notifications/read-all
POST /company/private-data-requests
POST /company/profile
POST /company/saved-students/:studentId
POST /student/applications/:id/start
POST /student/applications/:id/withdraw
POST /student/assessments/:id/attempts
POST /student/auth/change-password
POST /student/auth/logout-all
POST /student/challenges/:id/accept
POST /student/contact-requests
POST /student/notifications/:id/read
POST /student/notifications/read-all
POST /student/private-data-requests/:id/consent
POST /student/private-data-requests/:id/withdraw
POST /student/projects
PUT /company/applications/:id/evaluation
PUT /company/assessment-attempts/:id/evaluation
PUT /company/assessments/:id
PUT /company/assessments/:id/questions/:questionId
PUT /company/challenges/:id
PUT /company/contact-requests/:id/attachment
PUT /company/logo
PUT /company/registration
PUT /student/applications/:id/draft
PUT /student/applications/:id/file
PUT /student/applications/:id/questions/:round
PUT /student/applications/:id/submission
PUT /student/assessment-attempts/:id/answers
PUT /student/contact-requests/:id/attachment
PUT /student/profile
PUT /student/projects/:id
```

### Refused: admin session probe (401 with a support cookie, 403 with a forged admin session) (1)

Stays 401 so the admin portal shows its sign-in page.

```
GET /admin/auth/session
```

---

# Backend Loop 2 — the read APIs

Start condition checked: every Loop 1 item `DONE`, 248 tests passing, clean tree.

| Item | Subject | Status |
| --- | --- | --- |
| 0 | Five carried-over fixes (0a–0e) | DONE |
| 1 | Contact request list and detail | DONE |
| 2 | Overview counts | DONE |
| 3 | Search | DONE |
| 4 | Student records | DONE |
| 5 | Company records | DONE |
| 6 | Challenge, submission, evaluation, history | DONE |
| 7 | Investigation view | DONE |
| 8 | Access trail | DONE |
| 9 | Verification pass | DONE |

## Item 0 — Carried-over fixes (DONE)

- 0a: the role editor lists `SUPPORT_INVESTIGATOR` and always includes the account's current role (one `.jsx`).
- 0b: the evaluator dropdowns list only roles that can hold an assignment (one `.jsx`). `GET /admin/users` unchanged.
- 0c: INTERPRETATION: a student may link any challenge that exists. This includes one still in draft, whose ID is
  random and not published; the link reveals only that it exists. A student's company link still needs an application.
- 0d: `SUPPORT_APP_ORIGIN` for `/api/support` writes. INTERPRETATION: default `http://localhost:4500` (now 4001, see the port change below).
- 0e: a student with no profile is named by their registered email.

Test result: 249 passed, 0 failed, 0 skipped; admin build passed after 0a and 0b. The screen changes in 0a and 0b
were checked by build only; no browser run.

## Loop 2 · Item 1 — Contact request list and detail (DONE)

`GET /support/contact-requests` (filters `requesterType`, `from`, `to`, `challengeId`, `submissionId`, `page`,
`limit`), `GET /support/contact-requests/:id`, `GET /support/contact-requests/:id/attachments/:attachmentId`.

- Every link is `{ id, state, name? }` with `state` `RESOLVED`, `NOT_LINKED`, `NOT_FOUND` or `RESTRICTED`.
- INTERPRETATION: the only restricted linked record is a draft challenge (§3D grants published challenges).
- INTERPRETATION: besides the four optional links, `links.requester` points at the requester's own student or
  company record, so §5.3 (verify and identify the requester) can be followed.

Test result: 250 passed, 0 failed, 0 skipped.

## Loop 2 · Item 2 — Overview counts (DONE)

`GET /support/overview` → `{ totalRequests, byRequesterType: { STUDENT, COMPANY }, recentRequests }`.
INTERPRETATION: "recently received" is the newest five, in the same shape as the list.

Test result: 250 passed, 0 failed, 0 skipped.

## Loop 2 · Item 3 — Search (DONE)

`GET /support/search?q=` → `{ query, limitPerType: 10, results: { students, companies, challenges, submissions,
contactRequests }, truncated }`, each hit `{ type, id, label, state }`.

- INTERPRETATION: "registered email" finds students and companies by account email, and also the requests sent
  from that email.
- INTERPRETATION: a Submission ID matches by prefix, as the admin queue does. A draft challenge is never matched by
  title; its exact ID returns `RESTRICTED` with no label.

Test result: 251 passed, 0 failed, 0 skipped.

## Loop 2 · Item 4 — Student record (DONE)

`GET /support/students/:id` → `{ student: { profile, account, updatedAt, applications: [...] } }`. Each application
has its challenge, company, status and label, dates, Submission ID, version list, cross-question rounds as the
student sees them, and the company-stage view as the student sees it.

- INTERPRETATION: no assessment-eligibility field exists in the schema, so nothing is returned for it.
- INTERPRETATION: statuses are the stored application statuses. OSF scores are not here; they are under §3F.

Test result: 252 passed, 0 failed, 0 skipped.

## Loop 2 · Item 5 — Company record (DONE)

`GET /support/companies/:id` → `{ company: { profile, approval: { status, reason, changedAt, history },
publishedChallenges, applicants, privateDataRequests } }`.

- INTERPRETATION: "published" means any status except draft (an archived challenge that was never published would
  also show; nothing records that).
- INTERPRETATION: registration details are the company's own profile view, including PAN and MSME numbers.
- INTERPRETATION: "submitted feedback" is the company's published evaluations only. Private-data requests show the
  requested field names and decisions, never the values.

Test result: 253 passed, 0 failed, 0 skipped.

## Loop 2 · Item 6 — Challenge, submission, evaluation and history (DONE)

`GET /support/challenges/:id`, `…/submissions/:id`, `…/:id/file`, `…/:id/evaluation`, `…/:id/history`.
`:id` is the Submission ID or the application ID. A draft challenge answers 403 `RESTRICTED`; a missing record 404
`NOT_FOUND`. The Top 10 ranking is now one function, `shortlistCandidates`, used by the admin board and here.

- INTERPRETATION: "requirements" is the challenge's required skills (with its description and objective), "deadline"
  its final deadline, in the same shape the company routes return.
- INTERPRETATION: "authorized score information" is marks, totals and outcome. Per-criterion rationale, the written
  reason of a rank override, and feedback not yet published to the student are internal text and are not returned.
- INTERPRETATION: history is the audit entries of that application, without this panel's own access entries.
  `adminRole` is the acting administrator's current role.
- Earlier submission versions list their text and links; replaced files are not kept by the platform.

Test result: 254 passed, 0 failed, 0 skipped.

## Loop 2 · Item 7 — Issue investigation view (DONE)

`GET /support/investigations/:requestId` → `{ requestId, requester, student, company, challenge, application,
submission, evaluation, timeline, findings, followUp }`.

- INTERPRETATION: provenance is `{ source: { type, id, timestamp }, data }` on each record and on each timeline
  entry, and covers every field inside it.
- INTERPRETATION: the request is about one application: the one holding the named submission, otherwise the
  student's application for the named challenge.

Findings (each with type, explanation, record and timestamp):

| Type | Code | Shown when stored data has |
| --- | --- | --- |
| MISSING_LINK | LINKED_RECORD_NOT_FOUND | a named ID that resolves to nothing |
| MISSING_LINK | APPLICATION_WITHOUT_SUBMISSION | an accepted or started application with no submission, deadline still ahead |
| MISSING_LINK | SUBMISSION_WITHOUT_EVALUATION | submitted work with no OSF evaluation (also normal while it waits) |
| INCONSISTENT_STATUS | STATUS_WITHOUT_SUBMISSION / SUBMISSION_WITH_EARLIER_STATUS | status and submission contradict each other |
| INCONSISTENT_STATUS | FEEDBACK_WITHOUT_EVALUATION | a publish entry with no evaluation |
| INCONSISTENT_STATUS | COMPANY_STAGE_WITHOUT_SHORTLIST | a company-stage status never shortlisted |
| INCONSISTENT_STATUS | STATUS_HISTORY_MISMATCH | history the status machine does not allow |
| EXPIRED_DEADLINE | CROSS_QUESTIONS_UNANSWERED | an unanswered round past its deadline |
| EXPIRED_DEADLINE | DEADLINE_PASSED_WITHOUT_SUBMISSION | the challenge deadline passed with nothing submitted (reported instead of the missing submission) |
| INCOMPLETE_RECORD | SUBMISSION_FIELDS_MISSING | required submission fields empty, checked by the submission form's own validator |

INTERPRETATION: follow-up stage and owner come from the application status; the admin roles are those the Admin
Panel lets act on that stage.

| Application status | Stage | Owner | Admin roles |
| --- | --- | --- | --- |
| PENDING, ACCEPTED, IN_PROGRESS | STUDENT_WORK | student | none |
| SUBMITTED, UNDER_REVIEW | OSF_EVALUATION | OSF | EVALUATOR, OSF_ADMIN, SUPER_ADMIN |
| CROSS_QUESTIONING, round open and unanswered | CROSS_QUESTIONING | student | none |
| CROSS_QUESTIONING, otherwise | CROSS_QUESTIONING | OSF | EVALUATOR, OSF_ADMIN, SUPER_ADMIN |
| SHORTLISTED and company stage | COMPANY_STAGE | OSF | OSF_ADMIN, SUPER_ADMIN |
| NOT_SHORTLISTED, SELECTED, NOT_SELECTED | DECIDED | OSF | OSF_ADMIN, SUPER_ADMIN |
| EXPIRED, REJECTED, WITHDRAWN | CLOSED | OSF | OSF_ADMIN, SUPER_ADMIN |
| no application, company not approved | COMPANY_APPROVAL | OSF | OSF_ADMIN, SUPER_ADMIN |
| no application otherwise | UNDETERMINED | none | none |

Test result: 255 passed, 0 failed, 0 skipped.

## Loop 2 · Item 8 — Access trail (DONE)

INTERPRETATION: §7 asks for the access to be recorded and is done now. The §8 Phase 2 item is the reporting screen
over these records, which is not built.

One `audit_logs` entry per successful view, with actor from the session, `record_type` and `record_id`:

| Action | Route | Resource ID |
| --- | --- | --- |
| support.view.student | `/support/students/:id` | student ID |
| support.view.company | `/support/companies/:id` | company ID |
| support.view.submission | `/support/submissions/:id` | application ID |
| support.view.submission_file | `/support/submissions/:id/file` | application ID |
| support.view.evaluation | `/support/submissions/:id/evaluation` | application ID |
| support.view.history | `/support/submissions/:id/history` | application ID |
| support.view.investigation | `/support/investigations/:requestId` | request ID |

INTERPRETATION: the §7 "sensitive records" are the five the loop names plus the submission's file and history.
Not recorded: overview, lists, search, one contact request and its attachment, and challenge records.

If the audit write fails the read still succeeds and a warning is logged.

Test result: 256 passed, 0 failed, 0 skipped.

## Loop 2 · Item 9 — Verification pass (DONE)

- Document §3A–§3G, §4, §6, §7 re-read against the code. One gap no item listed was filled: §2 and §5.4 name
  notifications. Student and company records now list the latest 50, and the investigation timeline includes the
  student's notifications about the application.
- Item 0 (0a–0e) still in place and tested.
- Every `/support` route is a GET behind `supportAuth`, apart from Loop 1's session writes. None passes the
  internal-notes flag; the only files served are a request attachment and a submission file; no export.
- The only `.jsx` changes are 0a and 0b; `server/adminControls.js` is unchanged.
- A separate read-only review (data leaks, document match, logic) led to seven fixes: archived never-published
  challenges are restricted; deadline findings use the task deadline and skip suspended challenges; the
  investigation stays on the application's records and reports disagreeing links; rounds OSF closed early are not
  "unanswered"; history works without a submission, and account and challenge status changes are listed; whole
  email addresses match first; the team field is not reported when the challenge changed after submission.
- Left as is: skill-assessment attempts are not shown. §3C asks for assessment *eligibility*, and nothing stores one.

Final: 256 tests passed, 0 failed, 0 skipped. `npm run build` (public and admin) passed. No browser run.

## For the frontend loop

Sign in: `POST /api/support/auth/login` (`/verify-2fa`), `GET …/auth/session`, `POST …/auth/logout`; origin
`SUPPORT_APP_ORIGIN` (default `http://localhost:4001`; it was 4500 when this was written); cookie `osf_support_session`.

Link = `{ id, state, name? }`, state `RESOLVED | NOT_LINKED | NOT_FOUND | RESTRICTED`. Errors carry `code`
(`NOT_FOUND`, `RESTRICTED`, …) and `error`. `Entry` = `{ id, action, at, actorRole, adminRole, previousValue, newValue }`.

| GET `/api/support/…` | Response |
| --- | --- |
| `overview` | `{ totalRequests, byRequesterType: { STUDENT, COMPANY }, recentRequests: [Summary] }` |
| `contact-requests?requesterType&from&to&challengeId&submissionId&page&limit` | `{ requests: [Summary], total, page, limit }`; Summary = id, requesterType, requesterName, requesterEmail, subject, createdAt, studentId, companyId, challengeId, submissionId, links { requester, student, company, challenge, submission } |
| `contact-requests/:id` | `{ request: Summary + description, attachments: [{ id, name, mimeType, sizeBytes, uploadedAt }] }` |
| `contact-requests/:id/attachments/:attachmentId` | the file |
| `search?q=` | `{ query, limitPerType, results: { students, companies, challenges, submissions, contactRequests: [{ type, id, label, state }] }, truncated }` |
| `students/:id` | `{ student: { profile, account, updatedAt, notifications, accountHistory: [Entry], applications: [{ applicationId, challenge, company, status, statusLabel, appliedAt, acceptedAt, startedAt, individualDeadline, statusChangedAt, submissionId, submittedAt, submissionVersions, crossQuestions, companyEvaluation }] } }` |
| `companies/:id` | `{ company: { id, profile, approval: { status, reason, changedAt, history }, publishedChallenges, applicants: [{ applicationId, challengeId, student, status, outcome, appliedAt, forwarded, companyEvaluation, submittedFeedback }], privateDataRequests, notifications } }` |
| `challenges/:id` | `{ challenge, company, students: [{ applicationId, student, status, submissionId }], history: [Entry] }` |
| `submissions/:id` | `{ submissionId, applicationId, status, challenge, company, student, submission, file, versions }` |
| `submissions/:id/file` | the file |
| `submissions/:id/evaluation` | `{ submissionId, applicationId, status, challenge, company, student, assignedEvaluator, submittedAt, statusChangedAt, evaluation, scoreHistory, crossQuestions, shortlist: { outcome, rank }, companyEvaluation }` |
| `submissions/:id/history` | `{ submissionId, applicationId, entries: [Entry] }` |
| `investigations/:requestId` | `{ requestId, requester, student, company, challenge, application, submission, evaluation (each { source: { type, id, timestamp }, data } or null), timeline: [{ event, at, source, detail }], findings: [{ type, code, explanation, record, timestamp }], followUp: { stage, owner, adminRoles, basis } }` |

`:id` for submissions is the Submission ID or the application ID.

---

# Support panel frontend loop

| Item | Subject | Status |
| --- | --- | --- |
| 1 | Admin origin check ignores path case | DONE |
| 2 | Feedback state (not written, draft, published) | DONE |
| 3 | Audit-log export row cap | DONE |
| 4 | `support/` workspace and shell | DONE |
| 5 | Overview and contact requests | DONE |
| 6 | Search | DONE |
| 7 | Student and company records | DONE |
| 8 | Challenge, submission, evaluation, history | DONE |
| 9 | Investigation view | DONE |
| 10 | States pass and final verification | DONE |

Verification here is code, the server suite and the builds. No browser run is part of this loop.

## Item 1 — Admin origin check (DONE)

`protectOrigin` matched `/api/admin` case-sensitively while Express routes are not, so `POST /API/ADMIN/...` was
checked against the public origin. The admin branch now has the `i` flag. Test: upper-, mixed- and lower-case admin
paths are refused with the public origin and accepted with the admin origin.

Test result: 257 passed, 0 failed, 0 skipped; public and admin builds passed.

## Item 2 — Feedback state (DONE)

Evaluation and score-history rows now carry `studentFeedbackState`: `NOT_WRITTEN`, `DRAFT_NOT_PUBLISHED` or
`PUBLISHED` (with `studentFeedbackPublishedAt`). `studentFeedback` stays `null` unless published, so a draft is never
returned. The investigation view reports `INCOMPLETE_RECORD` / `DRAFT_NOT_PUBLISHED` for written, unpublished feedback,
with the evaluation as its record and its save time as the timestamp.

- INTERPRETATION: the finding's type is `INCOMPLETE_RECORD`, since §3G lists incomplete records and feedback that
  was never sent is the record that is not finished.
- Note for the screens: written-but-unpublished feedback is also the normal state while an evaluator is working,
  so this finding appears on every such request; it is the answer to "where is my feedback", not necessarily a fault.

Test result: 257 passed, 0 failed, 0 skipped; public and admin builds passed.

## Port change — support panel on 4001 (DONE)

Product owner's instruction during this loop: the contact panel does not use 4500. 6000 was tried first, but Chrome, Edge
and Firefox refuse port 6000 (their unsafe-port list), so the panel uses **4001**. The default `SUPPORT_APP_ORIGIN` is
`http://localhost:4001` (`server/sessions.js`, `.env.example`, the origin test). The panel's dev server reads its port
from that variable, so it can be changed in `.env` alone. Earlier entries in this log that say 4500 are superseded.

## Item 3 — Audit-log export cap (DONE)

`GET /admin/audit-logs/export.csv` now follows the other two exports: one row over the limit is fetched to detect
truncation, the file holds at most 5000 rows, `X-Export-Truncated` and `X-Export-Row-Limit` are set, the file is named
`audit-log-truncated.csv` when cut, and one `export.admin` audit entry is written (actor from the session only).
`EXPORT_LIMIT` now lives in `server/analytics.js` beside `csvCell`; the two earlier exports import it instead of each
holding their own copy of 5000.

Test result: 258 passed, 0 failed, 0 skipped; public and admin builds passed.

## Item 4 — `support/` workspace and shell (DONE)

New workspace `@osf/support`, copied from `admin/`: own `package.json` and `vite.config.js`, `envDir` at the
repository root, output `dist-support/` (ignored), dev and preview on the port of `SUPPORT_APP_ORIGIN` (default 4001).
Added to the root `workspaces`, `build` (all three bundles), `dev` (`npm run dev` now starts it too), `support` and
`preview:support`. Its dev server answers only `/api/support/*` and `/api/health`.

Built: the sign-in screen (email and password, then the one-time code), session from `GET /support/auth/session`,
sign-out through `POST /support/auth/logout`, and a shell with a sidebar of the sections, a top bar with the signed-in
account and a sign-out button. These three writes are the only non-GET calls the panel makes.

Reuse: the shell, page header, card, table, empty and error states and `Icon`/`Avatar`/`Drawer` come from the admin
workspace's UI kit (`@osf/admin`), its stylesheet, and the shared client state, form, password and request layers. No
button or table primitive was written.

Shared client change (additive, support-only): `http.js`, `StatesProvider.jsx` and `workspace/api.js` now recognise the
`support` role (login redirect `/support/login`, session and logout handling, no in-page sign-in dialog, and a sign-in
that stops at the one-time code is not mistaken for a finished one). Public, student, company and admin behaviour is
unchanged.

- INTERPRETATION: the menu lists Overview, Contact requests and Search. Student, company, challenge, submission and
  investigation screens need an ID, so they are opened from a request or from search, not from a menu entry.
- INTERPRETATION: sign-in redirects to `/support/login` and the panel's paths are all under `/support`, as the admin
  panel's are under `/admin`.

Needs a human to look at in a browser: the shell on a narrow screen (drawer), and the one-time-code step.
(Separately, the shared sign-in code verifies the cookie right after the first admin login step; for an admin account
with two-factor on, that looks as if it would stop the admin panel before the code prompt. Not changed here.)

Test result: 258 passed, 0 failed, 0 skipped; public, admin and support builds passed.

## Item 5 — Overview and Contact requests (DONE)

`support/src/pages/Overview.jsx` (doc §3A) on `GET /support/overview`: total, student and company counts, the newest
requests with submitted dates, and a quick-search box that opens Search.
`support/src/pages/Requests.jsx` (doc §3B) on `GET /support/contact-requests` and `/:id`: the list (request ID,
requester type and name, registered email, subject, submitted date, related records when provided), filters for
requester type, date range, challenge and Submission ID, paging, and the detail with description, related records and
attachments (download through the attachment route). Shared helpers in `support/src/common.jsx`.

- Each linked ID shows its own message: resolved (name, opens the record), none provided, no longer exists, exists but
  not visible to this role.
- No status, edit or delete control, and no write call; the panel's only non-GET calls remain sign-in, the code step
  and sign-out.
- Empty, loading, success and error states on both screens (shared `Region`, empty and no-results states).
- INTERPRETATION: the list shows only the related records the requester provided; the detail shows all four with their
  message. The requester's own record is shown on the detail only, as "no record was found" when there is none.

Needs a human to look at in a browser: layout of the list table on a narrow screen.
Test result: 258 passed, 0 failed, 0 skipped; public, admin and support builds passed.

## Item 6 — Search (DONE)

`support/src/pages/Search.jsx` (doc §4) on `GET /support/search`: one box, results grouped into students, companies,
challenges, submissions and contact requests, each hit opening its record (students, companies, challenges and
submissions open the record screens of items 7 and 8; a request opens its detail). A restricted record is named as
restricted and has no address. The per-type cap is shown: a group the backend marks truncated is headed with a `+`
and says that only the first 10 are shown. Prompt, loading, error, no-results (with the search term and a clear
button) and results states. The quick search on the Overview opens this page with its text.

Test result: 258 passed, 0 failed, 0 skipped; public, admin and support builds passed; no write call in the panel.

## Item 7 — Student and Company records (DONE)

`support/src/pages/Students.jsx` (doc §3C) on `GET /support/students/:id`: profile, registered email and account
status, skills, portfolio links and previous work, and per application the status the student sees, dates, submission
and its versions, the cross-questions with the student's answers, and the company-evaluation outcome. Notifications and
the account's status history are listed.
`support/src/pages/Companies.jsx` (doc §3D) on `GET /support/companies/:id`: registration and representative details,
approval status with its history (who, when, why), published challenges, applicants with whether each was forwarded,
the company-stage progress and any submitted feedback, student information-access requests with their decision and
history, and notifications. Shared `HistoryList` and `Notifications` are in `common.jsx`.

- Read only: the only button on either screen is Back; no approve, reject, suspend or edit control exists.
- INTERPRETATION: nothing is shown for assessment eligibility, because the backend returns none (no such field is
  stored).
- INTERPRETATION: PAN and MSME appear as part of the registration details, as the backend returns them.
- INTERPRETATION: Back returns to the previous page, so a record reached from a request or from search returns there.

Needs a human to look at in a browser: the long application cards on the student record.
Test result: 258 passed, 0 failed, 0 skipped; public, admin and support builds passed.

## Item 8 — Challenge, Submission, Evaluation and History (DONE)

`support/src/pages/Challenges.jsx` (doc §3E) on `GET /support/challenges/:id`: title, domain, problem statement,
requirements, deliverables, deadline, status, the students on the challenge (each linking to their record and
submission) and the challenge's status changes.
`support/src/pages/Submissions.jsx` (doc §3E, §3F) on `GET /support/submissions/:id`, `…/evaluation`, `…/history` and
`…/file`: one screen with the Submission ID and the linked student, challenge and company; the submitted project,
links, individual contribution and file (download through the file route); earlier versions; the evaluation (status,
score, outcome, assigned evaluator, timestamps, the Top 10 outcome and rank, the company-evaluation status, the state
of the student's feedback), the score history, the cross-questions with the student's responses, and the status and
audit history with each change's time and acting role. Each of the three sections loads on its own, so one failing
does not hide the others.

- Evaluator-only text is not requested, displayed or named anywhere in `support/src` (checked by search); there is no
  field, placeholder or empty section for it.
- INTERPRETATION: "requirements" is the challenge's required skills, shown beside the problem statement and objective.
- INTERPRETATION: marks are named with the rubric the score was given under (as the server returns it).

Needs a human to look at in a browser: the submission screen's length with all three sections open.
Test result: 258 passed, 0 failed, 0 skipped; public, admin and support builds passed.

## Item 9 — Issue investigation view (DONE)

`support/src/pages/Investigation.jsx` (doc §3G) on `GET /support/investigations/:requestId`, opened from the
**Investigate** button on a request. It shows the findings first, exactly as the backend classified and worded them
(type, code, explanation, the record concerned and its time); then the likely follow-up (stage, who handles it, the
admin roles that can act, and what it is based on), shown as information; then the requester and request, student,
company, challenge, application, submission and evaluation side by side; then the merged timeline. Every record card
and every timeline entry ends with its source: record type, record ID and time.

- The screen does not derive, add or reword a finding, and has no fix, assign or write control; its only buttons are
  Investigate (on the request) and Back.
- INTERPRETATION: with no finding the screen says "No findings were reported for this request", not that the records
  are correct, because the backend reports only what stored data can prove.
- INTERPRETATION: the follow-up owner is shown as text; "Admin roles that can act in the Admin Panel" is the backend's
  list, not an assignment.

Test result: 258 passed, 0 failed, 0 skipped; public, admin and support builds passed.

## Item 10 — States pass and final verification (DONE)

Checked in the code (no browser):

- **Writes.** A search of `support/` for every way of calling the API finds exactly three non-GET calls: sign-in
  (`/support/auth/login`), the one-time-code step (`/support/auth/login/verify-2fa`) and sign-out
  (`/support/auth/logout`). The only forms are the sign-in form and two search boxes, which navigate and send nothing.
- **Controls.** No approve, reject, suspend, edit, save, assign, publish or delete control exists, disabled or not.
  The only buttons beyond navigation are Search, Investigate (opens the read-only investigation), Back, Download and
  Sign out.
- **Evaluator-only text.** No file in `support/src` names or requests it (searched for notes and rationale fields: none).
- **States.** Every screen has loading, error and success through the shared data region, an empty state, and the
  no-results state where a filter or search applies; the four linked-record messages show on the request list, the
  request detail and the investigation view, and restricted challenge links show their message wherever one is named.
- Doc §3A–§3G, §4, §6 and §7 were re-read against each screen as it was built (see the item entries).

All commits this loop, one per item: `995e988` (1), `e36ec55` (2), `9fac77e` (port), `9fa9dd9` (3), `977b327` (4),
`199704e` (5), `94bb6b4` (6), `02a411b` (7), `16c793e` (8), `f5306a0` (9).

Final run on the finished code: full server suite 258 passed, 0 failed, 0 skipped; public, admin and support
production builds passed.

### Needs a human to look at in a browser

1. Sign-in and the one-time-code step (the code step has only been run through the server tests).
2. The shell on a narrow screen (menu drawer), and the request list table as stacked cards.
3. A downloaded request attachment and a downloaded submission file (plain links to the API; cookies are same-origin).
4. The long screens: a student with several applications, and the submission screen with all three sections.
5. The sign-out redirect and an expired session: both go to `/support/login`.
6. The Back button, which returns to the previous page.
7. Outside the panel: the two admin screen fixes from contact loop 2, and the admin two-factor step (the shared
   sign-in code may stop it before the code prompt; see item 4).

---

# Bug-fix loop (closing entry)

## Fixed, one commit each

| Commit | Fix |
| --- | --- |
| `b0a0e76` item 1 | An admin could switch two-factor on while email was not configured and then never sign in. Switching it on is now refused until email delivery is configured (`mailConfigured()` in `server/mail.js`, the same condition the sender fails on). A Super Admin can switch another admin's two-factor off with `POST /admin/users/:id/two-factor/reset`: off only, never their own account, one transaction, audited as `admin.two_factor.reset` with previous and new value. Sign-in is unchanged and still fails closed. |
| `9c8b872` item 2a | The shared sign-in code checked the session cookie right after the first admin login step, so an admin with two-factor on never reached the code prompt. Skipped when the server says a code is required, for admin and support. New test runs the real fetch layer against a scripted server; it fails without the fix. |
| `ab2bb2f` item 2b | The support menu highlighted Overview on every page. It now matches only the overview; an investigation belongs to Contact requests; record pages belong to none. Plain function with a test. |
| `777f721` item 2c | Back did nothing on a record opened as the first page of a tab; it now falls back to the overview. Not covered by an automated test (no browser harness). |
| `2cca2ee` item 2d | The log's frontend contract still gave 4500 as the support port; it is 4001. |
| `30bd7e5` item 2e | Test only: an ended session sends the support, admin, student and company panels to their own sign-in page. This closed a "needs a browser" point from the support loop. |

## Found, not fixed

- The student, company and challenge record screens read all of their rows with no cap (a student's applications, a
  company's applicants and challenges, a challenge's students, history entries), and read each applicant's evaluation
  one query at a time. Capping would change the response shape, which this loop forbids. Fine at today's volumes;
  worth capping or paging before a large company or challenge exists.
- Switching two-factor *off* for yourself still needs email (the confirmation code is mailed). With mail down, a stuck
  account is recovered only through the Super Admin reset above.
- The reset route has no screen; it is API only, because this loop makes no UI changes.
- A support account cannot change its own two-factor (no route under `/support`, by design); the Super Admin reset
  covers it.
- If email stops working after two-factor was switched on, that account still cannot sign in until a Super Admin
  resets it. The check is at switch-on time only.
- A layout change (`728fc3d`, unify tokens and full-width shells) landed from separate work during this loop. It is
  not part of this loop and its completeness cannot be judged from code.

## Final result

Server suite 267 passed, 0 failed, 0 skipped; public, admin and support production builds pass. Not run, by
instruction: the layout repair and the end-to-end portal test.
