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
| 5 | Verification pass | TODO |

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
