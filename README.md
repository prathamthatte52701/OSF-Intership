# OSF Platform

A working student, company and admin platform for **Our Startup Freelancer**. Companies publish practical challenges, students accept eligible work, and OSF evaluates submissions and records shortlists and company-stage outcomes. Students keep control over their private information.

The stack is React, Vite, JavaScript, Node.js, Express and MongoDB. MongoDB is the only database. The portals share a light design system: lavender for students/companies and green for admin. The existing landing page is preserved, with policy links added.

## Start locally

The verified development runtime is Node.js **24.13.1**. Install workspace dependencies from the repository root:

```powershell
npm install
Copy-Item .env.example .env
```

Fill in the ignored root `.env` file. Use a development MongoDB replica set or Atlas cluster; critical approval, capacity, consent and reset operations require transactions and fail closed on unsupported standalone servers.

```dotenv
PORT=5000
VITE_AUTH_MODE=api
VITE_UI_PREVIEW=false
MONGODB_URI=<your-private-development-connection-string>
MONGODB_DB=osf_dev_local
APP_ORIGIN=http://localhost:3000
ADMIN_APP_ORIGIN=http://localhost:4000
OSF_API_ORIGIN=http://127.0.0.1:5000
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
- Independent admin portal: [localhost:4000](http://localhost:4000) (opens `/admin/login`)
- API health: [localhost:5000/api/health](http://localhost:5000/api/health)

`npm run dev` starts public UI on **3000**, independent admin UI on **4000**, and the API on **5000**. Both UI servers proxy their allowed API routes to port 5000. `OSF_API_ORIGIN` overrides that target. `npm run server` starts only the API; `npm run admin` starts only admin.

Admin has its own HTML/React entry, login component and build. The public app has no admin entry, login or route. Its dev/preview server returns 404 for admin pages, entry sources and API routes; the admin server returns 404 for public/company/student API routes. Backend mutations additionally enforce separate `APP_ORIGIN` and `ADMIN_APP_ORIGIN` values and role authorization.

`npm run build` produces **`dist/`** (public) and **`dist-admin/`** (admin). `npm run preview` previews public; `npm run preview:admin --workspace @osf/client` previews admin. Production hosting must serve the two artifacts on separate origins with their respective HTML fallbacks and route/proxy restrictions. This repository is not an automatically deployed hosting configuration.

## Company journey

### MongoDB replica-set requirement

Accepting challenges, OSF evaluation, cross-questioning, shortlisting and the company stage require multi-document transactions. A standalone `mongod` cannot perform those transactional mutations: startup warns about the affected features and returns503 with setup guidance. Seat expiry/release is also transactional. The older `atomic()` helper retains its original conditional fallback; this does not provide a fallback for FRD transactions.

For local application development, start MongoDB with `mongod --replSet rs0 --bind_ip 127.0.0.1 --dbpath <existing-local-data-directory>`, then run `rs.initiate()` once in `mongosh`. Use the replica-set URI `mongodb://127.0.0.1:27017/?replicaSet=rs0` and an explicit development database name. MongoDB Atlas also supports transactions. For automated tests, the npm test command provisions its own real temporary single-node replica set; it does not initialize or modify an application's MongoDB server.

Registration has four steps: company information, representative, headquarters, review and policy acceptance. Industry, size, description, representative designation and phone are required; Gmail/public email providers are accepted. Optional logo uploads support PNG/JPEG/WebP up to 2 MB with a single-use temporary upload reference. India is currently supported, with centralized country/location validation. PAN and MSME remain optional.

Terms and Privacy use the dated release **2026-12-06**. Both must be actively accepted, and the server records the versions and timestamp. Owner/legal review remains separate; publication does not certify legal compliance.

Email OTP verification and a single-use password setup link lead to company sign-in. Email verification does not imply company approval. Pending, under review, more-information-required, rejected and suspended companies can manage permitted account/profile functions, but operational APIs are locked. Admin decisions, corrections, controlled reapplication, identity reapproval, suspension and history are implemented on the server.

Approved companies create draft hiring or skill-development challenges, preview, publish, pause, resume, close, extend deadlines and archive them. Requirements include deliverables, allowed formats, accepted capacity, application window, individual duration, final deadline and weighted criteria. Material requirements lock after applications exist.

Students self-accept after the server checks challenge availability, account activity, existing participation and capacity. Acceptance reserves a slot atomically; the company accept/reject entry path has been removed. Students can withdraw before starting. Entering an accepted workspace starts the timer while the challenge is published/paused and its final deadline is still ahead. A shortened late-start window requires confirmation and is capped by the overall deadline. Closed challenges reject new starts while already-started participants retain their effective submission window. Pausing blocks new acceptance while existing participants continue. Company suspension preserves work and remaining time; admin resumption never reopens previously closed/archived challenges.

Submitted work enters the OSF review flow, with optional cross-questioning, an explicit limited shortlist and the company-evaluation stage. OSF admins score solution quality, relevance and student contribution and record outcomes; company challenge-evaluation and decision writes are denied. Existing company results remain readable. Student work locks once OSF review begins. Rankings and scores never shortlist or select automatically. Concurrent shortlist decisions share a challenge revision, and a company cannot lower the limit below already-held shortlist places.

## Students, privacy and consent

Challenge seats are held from acceptance through all submitted-work evaluation stages and outcomes. Withdrawal before starting, or expiry of accepted/unstarted or in-progress work, releases exactly one seat. Accepted work that is never started expires at the overall deadline. Suspension preserves the existing expiry rules and work. Historical counters can be repaired idempotently on an explicitly identified non-production database with `node server/scripts/repair-accepted-counts.js --database=osf_dev_local --execute`. Take an operator backup first; this command is never part of tests or normal startup, and production names are refused.

Students retain account verification/recovery, profiles, searchable skills, projects, challenge discovery, drafts, uploads and skill assessments. They can view their own work versions, status flow, assigned questions, decisions, deadlines and existing published results. Submission revisions are allowed before the effective deadline while work remains editable; OSF review locks further changes. OSF internal evaluations remain admin-only.

Companies normally see only the student's name, skills and previous work, plus authorized challenge participation/submission data. Contact details, education, location and resumes are not exposed through talent discovery, saved profiles, applicant lists, analytics or CSV. College filtering is rejected. Students should avoid putting sensitive contact information in voluntarily shared project descriptions, external links or submitted work.

Private information requires a selected hiring candidate, specific requested fields and reason, admin review, explicit student consent, then admin approval of that exact scope. Grants are company/student/scope-specific. Withdrawal blocks future platform access. Previously obtained external copies cannot automatically be recalled.

## Admin and session security

Every password field has its own eye button, including confirmation fields in signup, setup, reset and account settings. Passwords start masked. Controls support keyboard activation and Escape to hide, and never submit a form.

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

Database-backed in-app notifications cover applications, submissions, decisions, approval, consent and suspension. Each role initially sees the latest 20 notifications and can Load More using a stable cursor. Global unread counts and read-one/read-all cover all stored notifications. Companies can announce updates to their own participants. A startup/60-second durable scan delivers the currently eligible 24h or 1h reminder once per effective deadline; expired, completed and suspended tasks are excluded. These events do not send email; authentication-related emails remain unchanged.

Role dashboards use actual scoped data. Company includes KPIs, deadlines, activity and a challenge funnel; student includes participation and published results; admin includes review queues, account totals and trends. Date-only end filters include the full selected UTC day. CSV exports exclude private student fields and escape spreadsheet formulas.

## Test and review

```powershell
# Existing and new backend unit/integration/break tests; each database is isolated.
npm test --workspace @osf/server
# Real Edge browser: registration through consent withdrawal + responsive/a11y checks.
npm run test:browser --workspace @osf/client
npm run build
```

The browser harness uses Playwright and installed Microsoft Edge (`msedge` channel), starts an ephemeral loopback API plus independent public/admin Vite servers on ports 3010/3011, stubs SMTP, creates an `osf_test_<random>` database, and drops it afterwards. Close another test harness using ports 3010/3011 before running. Install Edge if the channel is unavailable; no production browser mocks are substituted.

`npm test --workspace @osf/server` starts one real local MongoDB replica set using the server-only devDependency `mongodb-memory-server` when no process `MONGODB_URI` is supplied. All test workers share that server and create separate disposable `osf_test_*` databases. The runner stops the server afterwards. The first run/install downloads a MongoDB binary; subsequent runs use its local cache. It uses WiredTiger and real transactions and indexes, with no database mock. A download/start failure fails the run instead of silently skipping database tests.

An explicitly supplied **test-only** process `MONGODB_URI` takes priority for real-server testing. The npm test runner deliberately does not load the root `.env` before choosing its server, so ordinary test runs cannot accidentally select a development database connection from that file. Direct `node --test` bypasses this setup and can still skip database checks; use the npm command for the full gate and inspect the skipped count (expected zero). Browser integration keeps its own setup and fails clearly without MongoDB. Authentication mail stubs prove application flow, not actual SMTP inbox delivery. No lint script is configured.

The 8 December 2026 bug-fix gate passed **191 backend tests, zero failures/skips**, **21 focused client logic checks**, both public/admin production builds and a read-only dependency audit with **zero vulnerabilities**. On 10 December 2026 the current backend suite passed **236 tests, zero failures/skips**; the complete Playwright browser suite passed **5/5**. A separate persistent-database portal journey passed **1/1**, including real company/student registration, local OTP verification, submission, OSF evaluation, feedback publication, cross-questions, shortlisting, company-stage status and privacy-consent workflow. SMTP delivery was locally intercepted; no real email inbox delivery was tested. A production build was not run during that final local demo preparation. Current implementation, per-fix reproduction, commit and verification details are in [BUGFIX_FINAL_REPORT.md](docs/handoff/BUGFIX_FINAL_REPORT.md); local logs remain ignored under `artifacts/`.

## Development data and backup

Do not use production data for tests. The legacy `seed:demo` script remains guarded and destructive; it was not used to create the current 3/3/5 local demo dataset.

The final local database is `test`, positively identified by its OSF development marker and backed up as BSON Extended JSON with index definitions before cleanup. Its current population is **3 administrators, 3 companies and 5 students**. All use one generated password in the isolated demo environment; all account details are in the ignored `server/data/development-credentials.json`. A complete human-readable inventory of the account profiles, companies, challenges and practical workflow is in the ignored `server/data/DEMO_DATA.md`. The initial company and student were registered through the portals, with OTPs captured by the local test-mail adapter and verified through the normal endpoints. SMTP was not contacted. Two additional companies and four additional students were inserted transactionally as synthetic local records after that journey. The backup is under ignored `server/data/backups/`; indexes and the OSF development marker remain in place. These accounts are for local development only.

```powershell
# Dry run: no database changes.
node server/scripts/development-data.js
# Run only against a positively identified development target you intend to replace.
node server/scripts/development-data.js --database=osf_dev_local --execute
```

Application statuses use one vocabulary (`server/applicationStatus.js`). Older data may still hold the retired `APPLIED` spelling; rewrite it to `PENDING` with the idempotent migration (safe to run twice, touches no other status), against the database named in the process environment:

```powershell
node server/scripts/migrate-application-status.js
```

A named `osf_dev_*`, `osf_demo_*` or `osf_test_*` target is explicit development context. The default database named `test` is accepted only with the exact known legacy OSF demo fingerprint or its OSF development marker. An arbitrary database marker does not authorize production cleanup. Backups are kept under ignored `server/data/backups/`; credentials only in ignored `server/data/development-credentials.json`, never terminal output or Git. Verify the manifest/database name before any manual restore and restore only to an isolated development database.

## Admin panel delivery status — 2026-12-10

The three autonomous admin-panel loops have been implemented and their code commits are on `main`:

- **Loop 1:** administrator roles and permissions, assigned-submission visibility, OSF rubrics and weighted scoring, retained score history, audit values, and the idempotent review-open transition.
- **Loop 2:** filtered/exportable submission queue, five-tab review, private student feedback with explicit publish, cross-question edit/deadline/review actions, and ranked Top 10 confirmation.
- **Loop 3:** evaluation overview counts/deadlines, company evaluation tracker, verified company approvals and consent flows, Super Admin users/rubrics screen, filtered audit log/export, optional email OTP admin two-factor login, and a static polish/review pass.

**Verification limits:** Loop 1's final recorded gate was 215 backend tests passing with zero skips and both builds passing. Loop 2's Item 4 gate recorded 232 passing tests and both builds passing. The later Loop 2 Items 5–6 and all Loop 3 changes were committed after the operator asked not to run tests or builds. Their tests were not executed and no final build was run. Treat the later code as unverified until the full backend suite and both production builds are run. No browser or mobile-width check was run. Email delivery and the new two-factor flows still need verification against a non-production admin account with SMTP configured.

Detailed records: [Loop 1 final report](docs/handoff/LOOP1_FINAL_REPORT.md), [Loop 2 progress](docs/handoff/LOOP2_PROGRESS.md), and [Loop 3 progress](docs/handoff/LOOP3_PROGRESS.md).

For local development, `npm run dev` starts the API on **5000**, public portal on **3000**, and admin portal on **4000**. The two Vite portals use separate dependency-optimizer caches so their startup cleanup does not conflict. Keep these processes running in the terminal session; stop them with Ctrl+C when finished.

## Local demo database preparation — 2026-12-10

The configured `test` database was confirmed by its OSF development marker before cleanup. A BSON Extended JSON and index backup is at `server/data/backups/test-2026-12-09T20-59-22-403Z/`; the 143 existing upload files were copied into that backup before the local uploads directory was cleared. MongoDB indexes, the OSF development marker and bootstrap lock were preserved. The final population is 3 admins, 3 companies and 5 students, verified in MongoDB. See the ignored local inventory `server/data/DEMO_DATA.md` for account/profile and workflow details.

The public portal, admin portal and API returned HTTP 200 on ports **3000**, **4000** and **5000** and remain running. The portal registration journey used the existing local test-mail adapter: OTPs were delivered to the in-process capture and entered into the ordinary verification flow. No SMTP configuration was changed, and no third-party email was sent.

## Code and handoff

- `client/src/main.jsx`: public student/company entry.
- `client/admin.html`, `client/src/admin-main.jsx`, `client/src/admin/`: independent admin entry and login.
- `client/src/workspace/`: shared shell, design system and workflow screens.
- `client/src/ui/PasswordInput.jsx`: independent accessible password visibility controls.
- `client/src/student/`: preserved student profile/projects, participation/submissions, assessments and settings.
- `server/index.js`, `platform.js`: existing authentication/platform integration.
- `server/governance.js`, `workflow.js`, `consent.js`, `notifications.js`, `analytics.js`: role-scoped backend APIs.
- `server/repositories/mongo/`: MongoDB repositories and idempotent index definitions.
- `server/test/`, `client/test/`: backend and real-browser verification.
- [API contract](docs/handoff/API_CONTRACT.md), [state](docs/handoff/STATE.md), [feature decisions](docs/handoff/FEATURE_DECISIONS.md), [final report](docs/handoff/FINAL_REPORT.md), [endpoint inventory](docs/handoff/ENDPOINTS.md), [database](docs/handoff/DATABASE.md), [backend report](docs/handoff/BACKEND_PHASE_REPORT.md), [pending study](docs/handoff/STUDY_PENDING.md).

Before a public production release: complete OSF legal review of policies, verify actual SMTP delivery, configure HTTPS/hosting/backup operations, and review monitoring/retention. Rate limiting uses a single-process memory store; multiple API instances need a shared limiter store. No interview scheduling, direct chat, AI evaluation or payment processing is implemented. Landing-page promotional sections do not imply those backend modules exist. No project licence has been specified.

Terms of Use and Privacy Policy: dated release 2026-12-06, full text in [docs/POLICIES.md](docs/POLICIES.md), public pages /terms and /privacy. Each page has numbered sections, an anchored table of contents and print styling. Company registration records both accepted versions with server time. Administrative closure, privacy-safe application oversight and capped audited CSV exports are documented in docs/handoff/API_CONTRACT.md.
