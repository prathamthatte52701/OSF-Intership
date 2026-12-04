# OSF Platform

A working student, company and admin platform for **Our Startup Freelancer**. Companies publish practical challenges, accept participants, review work against transparent criteria, and make manual hiring decisions. Students keep control over their private information.

The stack is React, Vite, JavaScript, Node.js, Express and MongoDB. MongoDB is the only database. The portals share a light design system: lavender for students/companies and green for admin. The existing landing page is preserved, with policy links added.

## Start locally

The verified development runtime is Node.js **24.13.1**. Install workspace dependencies from the repository root:

```powershell
npm install
Copy-Item .env.example .env
```

Fill in the ignored root `.env` file. Use a development MongoDB replica set or Atlas cluster; critical approval, capacity, consent and reset operations require transactions and fail closed on unsupported standalone servers.

```dotenv
PORT=4000
VITE_AUTH_MODE=api
VITE_UI_PREVIEW=false
MONGODB_URI=<your-private-development-connection-string>
MONGODB_DB=osf_dev_local
APP_ORIGIN=http://localhost:3000
OTP_HMAC_SECRET=<random-secret-at-least-32-characters>
EMAIL_USER=<gmail-sender-if-real-email-is-needed>
EMAIL_APP_PASSWORD=<gmail-app-password>
EMAIL_FROM_NAME=OSF Admin
```

Never put real credentials in tracked files. URL-encode special characters in MongoDB passwords. Set an explicit database name so deployment does not silently use MongoDB's default `test` database. `TRUST_PROXY` is optional and must equal the number of reverse proxies you control; leave it unset locally. Set `NODE_ENV=production` only for a properly configured HTTPS deployment. Production cookies are Secure, HTTP-only and SameSite=Lax.

```powershell
npm run dev
```

- Website and company portal: [localhost:3000](http://localhost:3000)
- Student portal: [localhost:3000/student/login](http://localhost:3000/student/login)
- Admin: [localhost:3000/admin/login](http://localhost:3000/admin/login)
- API health: [localhost:4000/api/health](http://localhost:4000/api/health)

Vite proxies `/api` to port 4000. `OSF_API_ORIGIN` can override the proxy target. `npm run server` starts only the API. `npm run build` builds the client into `dist/`; `npm run preview` previews it. A production host must serve SPA deep links and forward `/api` to Express; this repository is not an automatically deployed hosting configuration.

## Company journey

Registration has four steps: company information, representative, headquarters, review and policy acceptance. Industry, size, description, representative designation and phone are required; Gmail/public email providers are accepted. Optional logo uploads support PNG/JPEG/WebP up to 2 MB with a single-use temporary upload reference. India is currently supported, with centralized country/location validation. PAN and MSME remain optional.

Terms and Privacy are versioned **drafts for OSF legal review**. Both must be actively accepted, and the server records the versions and timestamp. These drafts are not legally verified.

Email OTP verification and a single-use password setup link lead to company sign-in. Email verification does not imply company approval. Pending, under review, more-information-required, rejected and suspended companies can manage permitted account/profile functions, but operational APIs are locked. Admin decisions, corrections, controlled reapplication, identity reapproval, suspension and history are implemented on the server.

Approved companies create draft hiring or skill-development challenges, preview, publish, pause, resume, close, extend deadlines and archive them. Requirements include deliverables, allowed formats, accepted capacity, application window, individual duration, final deadline and weighted criteria. Material requirements lock after applications exist.

Students apply first. Companies accept or reject; acceptance reserves a slot atomically. Students can withdraw before starting. An accepted student explicitly starts their timer, only if the full duration fits before the final deadline. Pausing blocks new applications while existing participants continue. Company suspension preserves work and remaining time; admin resumption never reopens previously closed/archived challenges.

Evaluation starts only after the individual's deadline. Companies can save incomplete drafts, publish complete criterion scores, keep internal notes separate from public feedback, inspect tied rankings and manually shortlist/select/not-select. Published evaluations are immutable. Rankings never select candidates automatically.

## Students, privacy and consent

Students retain account verification/recovery, profiles, searchable skills, projects, challenge discovery, drafts, uploads and skill assessments. They can view their own published scores, feedback, decisions, deadlines and performance history. Submission revisions are allowed until the individual deadline.

Companies normally see only the student's name, skills and previous work, plus authorized challenge participation/submission data. Contact details, education, location and resumes are not exposed through talent discovery, saved profiles, applicant lists, analytics or CSV. College filtering is rejected. Students should avoid putting sensitive contact information in voluntarily shared project descriptions, external links or submitted work.

Private information requires a selected hiring candidate, specific requested fields and reason, admin review, explicit student consent, then admin approval of that exact scope. Grants are company/student/scope-specific. Withdrawal blocks future platform access. Previously obtained external copies cannot automatically be recalled.

## Admin and session security

There is one admin role and no public signup. Create the first account using process-only environment variables, not command-line passwords:

```powershell
# Set OSF_ADMIN_EMAIL and OSF_ADMIN_PASSWORD privately in this process first.
node server/scripts/bootstrap-admin.js
# Clear those environment variables afterwards.
```

Bootstrap is single-use. For local-operator password recovery, set `OSF_ADMIN_RESET_CONFIRM` to exactly the admin email and run `node server/scripts/bootstrap-admin.js --reset-password`; all admin sessions are revoked. Never commit or paste the password into logs.

Admin provides company review/approval, student suspension/reinstatement, challenge monitoring, consent review, audit logs, real analytics and session controls. There is no standalone admin suspension of individual challenges.

| Account | Normal session | Remember Me |
| --- | --- | --- |
| Student | Session cookie, up to 12h | Persistent cookie, up to 30d |
| Company | Session cookie, up to 12h | Persistent cookie, up to 30d |
| Admin | Session cookie, up to 4h | Unavailable |

All roles have logout, sign out all devices and credential-change/reset revocation. Company/student password changes rotate the current cookie and invalidate every old token; admin password changes require a new sign-in. Admins alone can inspect/revoke individual own sessions. Raw session tokens are never returned by session APIs or stored in MongoDB; secure hashes are used. Request-origin checks, authorization, rate limits, Argon2id, OTP HMAC and expiration checks remain server-side.

## Notifications and analytics

Database-backed in-app notifications cover applications, submissions, decisions, approval, consent and suspension. Each role has unread counts and read-one/read-all controls. Companies can announce updates to their own participants. A startup/60-second durable scan delivers idempotent 24h and 1h deadline reminders. These events do not send email; authentication-related emails remain unchanged.

Role dashboards use actual scoped data. Company includes KPIs, deadlines, activity and a challenge funnel; student includes participation and published results; admin includes review queues, account totals and trends. Date-only end filters include the full selected UTC day. CSV exports exclude private student fields and escape spreadsheet formulas.

## Test and review

```powershell
# Existing and new backend unit/integration/break tests; each database is isolated.
npm test --workspace @osf/server
# Real Edge browser: registration through consent withdrawal + responsive/a11y checks.
npm run test:browser --workspace @osf/client
npm run build
```

The browser harness uses Playwright and installed Microsoft Edge (`msedge` channel), starts its own loopback API/Vite on port 3010, stubs SMTP, creates an `osf_test_<random>` database, and drops it afterwards. Close another test harness using port 3010 before running. Install Edge if the channel is unavailable; no production browser mocks are substituted.

Backend DB tests require `MONGODB_URI` and are explicitly skipped when absent. Skips are never counted as passes. Browser integration fails clearly without MongoDB. Authentication mail stubs prove application flow, not actual SMTP inbox delivery. No lint script is configured.

Browser coverage includes the company/student/admin chain, direct-role and expired-session handling, native registration validation, consent boundaries, and 320/390/768/1024/1440px overflow/mobile keyboard checks. Final full regression: **58 backend tests and 4 Edge integration tests passed**, with zero backend skips; the production build passed. The final development dataset also passed all 7 account logins and 15 dashboard viewport checks, 3 loaded mobile detail screens and keyboard table scrolling. Screenshots and traces are ignored under `artifacts/`; see the final report for additional final-fixture checks and verification limits.

## Development data and backup

Do not use production data for tests. The legacy `seed:demo` script remains guarded and destructive; it is not the final 3/3/1 fixture workflow.

The final development workflow backs up BSON Extended JSON documents and index definitions, verifies readback, then transactionally replaces only known OSF development collections. It installs **3 company accounts, 3 student accounts and 1 admin** with individually generated passwords and synthetic participation. It does not send emails. It preserves indexes/collection structure and refuses production/unidentified targets or unrelated nonempty collections.

```powershell
# Dry run: no database changes.
node server/scripts/development-data.js
# Run only against a positively identified development target you intend to replace.
node server/scripts/development-data.js --database=osf_dev_local --execute
```

A named `osf_dev_*`, `osf_demo_*` or `osf_test_*` target is explicit development context. The default database named `test` is accepted only with the exact known legacy OSF demo fingerprint or its OSF development marker. An arbitrary database marker does not authorize production cleanup. Backups are kept under ignored `server/data/backups/`; credentials only in ignored `server/data/development-credentials.json`, never terminal output or Git. Verify the manifest/database name before any manual restore and restore only to an isolated development database.

## Code and handoff

- `client/src/workspace/`: shared shell, design system, registration/account flows, company/admin workflows, dashboards, notifications and consent.
- `client/src/student/`: preserved student profile/projects, participation/submissions, assessments and settings.
- `server/index.js`, `platform.js`: existing authentication/platform integration.
- `server/governance.js`, `workflow.js`, `consent.js`, `notifications.js`, `analytics.js`: role-scoped backend APIs.
- `server/repositories/mongo/`: MongoDB repositories and idempotent index definitions.
- `server/test/`, `client/test/`: backend and real-browser verification.
- [API contract](docs/handoff/API_CONTRACT.md), [state](docs/handoff/STATE.md), [feature decisions](docs/handoff/FEATURE_DECISIONS.md), [final report](docs/handoff/FINAL_REPORT.md), [endpoint inventory](docs/handoff/ENDPOINTS.md), [database](docs/handoff/DATABASE.md), [backend report](docs/handoff/BACKEND_PHASE_REPORT.md), [pending study](docs/handoff/STUDY_PENDING.md).

Before a public production release: complete OSF legal review of policies, verify actual SMTP delivery, configure HTTPS/hosting/backup operations, and review monitoring/retention. Rate limiting uses a single-process memory store; multiple API instances need a shared limiter store. No interview scheduling, direct chat, AI evaluation or payment processing is implemented. Landing-page promotional sections do not imply those backend modules exist. No project licence has been specified.
