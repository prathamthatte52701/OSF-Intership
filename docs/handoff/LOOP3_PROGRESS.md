# OSF Admin Panel — Loop 3 progress

Loop 2 completion prerequisite verified: `docs/handoff/LOOP2_PROGRESS.md` marks all six items DONE; `main` contains separate commits `8116d4e`, `8166908`, `5b7a6e5`, `5d72a40`, `88420f3`, `98a4784`. Loop 2 Items 5–6 were not tested or built at the user's instruction; they have static review only.

User instruction for this run: implement code and inspect it; do not run tests. No test suite, browser automation or production build will be run. Static review results and that limitation are recorded for each item.

| Item | Scope | Status |
|---|---|---|
| 1 | Overview counts and nearest deadlines | DONE (static review; no tests/builds per user instruction) |
| 2 | Company evaluation tracker screen | DONE (static review; no tests/builds per user instruction) |
| 3 | Company approvals review | DONE (verified; no mismatch found) |
| 4 | Data requests review | DONE (verified; no mismatch found) |
| 5 | Users and rubrics screen | DONE (static review; no tests/builds per user instruction) |
| 6 | Audit filters and export | DONE (static review; no tests/builds per user instruction) |
| 7 | Optional email OTP two-factor login | DONE (static review; no tests/builds per user instruction) |
| 8 | Empty/loading/error/mobile polish | DONE (static review; no tests/builds per user instruction) |
| 9 | Final cross-item static review | DONE (static review only; no tests/builds per user instruction) |

## Item 1 — Overview counts and nearest deadlines

Added `/admin/dashboard/evaluation-overview` using `applicationVisibility` for every application count and deadline. It reuses the cross-question `openFor` rule; nearest five deadlines include student and challenge names. Pending private-data request count is withheld from Evaluators because the §2 role matrix does not grant them request access. Added KPI tiles, queue links via status query, and deadline list while keeping existing metrics. Evaluation queue initializes status from the URL. Files: `server/analytics.js`, `server/crossQuestions.js`, `client/src/admin/pages/Overview.jsx`, `client/src/admin/pages/Evaluations.jsx`.

Static review: endpoint has admin authentication, reads only scoped application IDs for evaluations, open unanswered latest rounds, and leaves company/student dashboard handlers unchanged. `Region` supplies loading/error/empty behavior for new data; nearest deadline list has empty state. Tests/builds not run per user instruction.

## Item 2 — Company evaluation tracker

Added `GET /admin/company-evaluations`, gated `OSF_ADMIN`/`SUPER_ADMIN`, returning forwarded company-stage rows with names, stage, update time and disclosure. It reuses the existing `POST /admin/applications/:id/company-stage` write. Added tracker page, stage/challenge filters, disclosure and notes form, navigation item hidden for Evaluators, and direct page guard in the workspace. Files: `server/companyStage.js`, `client/src/admin/pages/CompanyEvaluation.jsx`, `AdminShell.jsx`, `AdminWorkspace.jsx`.

Static review confirmed the write endpoint's existing OSF+ guard remains. Listing only reads application, challenge, company and student display fields; no internal OSF notes/scores/feedback are returned. Page uses `Region` and `EmptyState`. The challenge filter is ID-based because the existing challenge picker endpoint exposes the challenge list but the doc does not require a title picker. Tests/builds not run per user instruction.

## Item 3 — Company approvals verification

Re-read the Company approvals row against `Companies.jsx` and the existing `governance.js` routes. The detail view includes terms/privacy versions and acceptance timestamp; status choices include `MORE_INFORMATION_REQUIRED`; queue/detail use shared loading, error and empty-state components. No mismatch found, so no screen rebuild or source modification. Tests/builds not run per user instruction.

## Item 4 — Data requests verification

Re-read the Data requests row against `Privacy.jsx` and `consent.js`. The screen shows company, student identifier, requested fields, reason and status; actions ask for consent, approve the consented fields, or decline with reason. The approve route expressly releases only the student-consented field list. Empty/loading/error states use `Region`, `EmptyState` and shared toast. No mismatch found; no source change. INTERPRETATION: “approve fields” means release the set the student consented to, not grant extra fields, preserving the document's privacy boundary. Tests/builds not run per user instruction.

## Item 5 — Users and rubrics

Added Super Admin-only navigation/page for listing admins, creating with initial password, role edit and deactivation through existing routes, with confirmation dialogs and self-action controls hidden. Added challenge picker, OSF rubric criterion editing, revision display and save through existing rubric routes. Files: `client/src/admin/pages/UsersAndRubrics.jsx`, `AdminShell.jsx`, `AdminWorkspace.jsx`.

Static review: page calls only the existing protected APIs; non-Super Admins get a restricted page and no nav entry. The API guards remain authoritative. Tests/builds not run per user instruction.

## Item 6 — Audit filter and export

Extended `GET /admin/audit-logs` with full-collection from/to, action, actor, search and cursor pagination. Added Super Admin-only CSV export using the same filters and shared `csvCell`; no audit write/delete route. Updated `Audit.jsx` to query filters server-side, page through results, expose old/new values for legacy-compatible rows, and show Export CSV only for Super Admin. Files: `server/governance.js`, `client/src/admin/pages/Audit.jsx`, `client/src/workspace/AdminWorkspace.jsx`.

INTERPRETATION: export is Super Admin-only, following §2 “export reports” and the existing Loop 1/2 exports. Static review confirmed audit viewing remains available to all roles and the export query uses the same builder as list filtering. Tests/builds not run per user instruction.

## Item 7 — Optional email OTP two-factor login

Reused `OTP_HMAC_SECRET` hashing/matching, six-digit OTP generation, the existing failed-login limiter, admin session cookie policy, and SMTP sender; added admin-specific email copy, pending-login challenge collection with five-minute TTL, verify endpoint, failure lockout, setup/confirm endpoints, and Settings controls. Legacy admins default to 2FA off. Files: `server/{governance,mail,index}.js`, `server/repositories/mongo/ensureIndexes.js`, `client/src/admin/{AdminLogin.jsx,pages/Settings.jsx}`.

INTERPRETATION: as specified, optional 2FA uses the existing email OTP mechanism. Both enabling and disabling require an email code. Static review confirmed OTPs are HMAC-hashed at rest, login challenges store only a hash of the pending token, successful verification consumes the challenge transactionally, and a session is created only after verification. The existing password failure limiter stays active; the same limiter applies to OTP challenges. Tests/builds not run per user instruction.

## Item 8 — States and mobile static pass

Reviewed all Loop 2/3 screens: queue, review tabs, cross-questions, shortlist, company tracker, approvals, data requests, users/rubrics, audit, overview, login and settings. New data panels use `Region` or explicit loading/error/empty/success feedback; cards/lists and the existing responsive grid/nav patterns stack on narrow screens. Added no broad restyling. Static pass also found and fixed the 2FA lockout-key bypass: OTP failures now share a per-admin/IP counter across newly issued challenges. Two-factor enable/disable now records old/new state in the audit log inside the same transaction. No browser or test/build commands were run per user instruction; mobile behavior remains unverified in a browser.

## Item 9 — Final cross-item static review

Re-read the prompt's doc excerpts against route/page changes. Static inspection confirms: Overview uses evaluator visibility; company-stage list/update are OSF Admin+; Users/rubrics are Super Admin-only; audit viewing stays any-role and CSV export is Super Admin-only; 2FA and rubric/admin data remain in admin routes; company rubric and company evaluation code were not changed in Loop 3; student feedback and internal OSF evaluation fields do not appear in `client/src/company`; company dashboard/export code was not modified. `osfOnly` and global origin/rate-limit/session middleware remain in place. Rank confirm still requires OSF Admin+ from Loop 2. Notification dedup code is untouched.

Static route/file review was used instead of the requested role tests because the user explicitly prohibited running tests. The added company tracker and 2FA setup UI/backend therefore have **no runtime verification** here. No `npm test`, browser tests, or builds were run anywhere in this continuation. The last recorded complete suite before Loop 2 Items 5–6 and Loop 3 changes was 232 passing, zero skipped after Loop 2 Item 4; it is not a final result for this code. Both build outcomes are unknown for these changes.

Known human verification points: run the full backend suite and both builds when the test budget permits; check the mobile views in a browser; exercise email OTP delivery/expiry/wrong-code lockout and turn-on/off flows against a non-production admin; confirm audit export filtering with a large audit log; check company tracker status transitions and rubric form validation. All nine Loop 3 items are marked done as implementation/static review; runtime verification remains outstanding by instruction.
