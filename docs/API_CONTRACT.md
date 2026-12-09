# OSF API contract

Local origins: public UI `http://localhost:3000`, independent admin UI `http://localhost:4000`, API `http://localhost:5000`. Admin mutations require `ADMIN_APP_ORIGIN`; all other role mutations require `APP_ORIGIN`. Non-browser clients without Origin keep the documented behavior, and every protected API still checks its role/session. Public dev/preview rejects admin pages, entry sources and `/api/admin/*`; admin dev/preview rejects company/student/public API routes. Production hosting must use separate UI artifacts/origins and equivalent routing rules. Authentication payloads are unchanged by the password-eye controls.

Base `/api`; JSON errors `{ "error": "..." }`. Session cookies are HTTP-only, SameSite=Lax, Secure in production. Never return raw session tokens. 400 validation, 401 unauthenticated, 403 forbidden, 404 absent/not owned, 409 transition/conflict, 413 size, 429 throttled.

Existing routes: `server/index.js` (company auth/profile) and `server/platform.js` (student auth/profile/projects, challenges, applications/submissions, assessments, talent/saved students).

Authentication is role-specific: company `osf_session`, student `osf_student_session`, admin `osf_admin_session`. Normal cookies are session cookies with server limits of 12h (company/student), 4h (admin). Boolean `rememberMe: true` extends company/student only to 30d with matching cookie Max-Age. Origin and Sec-Fetch-Site protection rejects cross-origin mutations. All company operational routes below require current APPROVED status. Profile, approval, authentication and notifications remain available while locked.

## Registration V2

`GET /registration-options`: standardized industries, company sizes, current policy versions and India country/calling-code metadata. `GET /policies`: dated release versions and full policy content from docs/POLICIES.md.

`POST /registrations` keeps existing India company/address/contact/email/PAN/MSME fields and additionally requires `industry`, `companySize`, `description` (20–2000), `designation` (2–100), `phone`, `termsAccepted: true`, `privacyAccepted: true`, and matching `termsVersion`/`privacyVersion`. `industryOther` required for Other. `website`/`linkedin` optional HTTP(S), no embedded credentials; LinkedIn restricted to company URLs. Address lines max 200. Acceptance timestamp comes from the server. Email remains case-insensitively unique; normalized company name is indexed for admin duplicate review, not rejected for similarity.

`PUT /company/logo` (company session, approval not required): raw PNG/JPEG/WebP, matching MIME/signature, max 2MB. `GET /company/logo`: authenticated own image; private/no-store. Stored in `company_logos`, no publicly guessed file path. Existing OTP/setup/login endpoints unchanged. Prompt 02 must replace old registration inputs with this contract; no legacy registration bypass.

`POST /registration-logo`: raw image before registration, 2MB max, returns one-use `logoReference` (30-minute expiry). Include it in registration. Backend atomically claims it and stores the company logo; no public image retrieval. Invalid/expired/replayed references return 409, registration is rolled back.

## Approval and profile

| Method | Path | Request / response |
| --- | --- | --- |
| GET | `/company/approval` | `{approvalStatus,reason,history}`; history has actor, previous/new status and time |
| PUT | `/company/registration` | Partial allowed registration/profile fields, immutable email and policy acceptance; validates merged full record; `{updated,requiresReapproval}` |
| POST | `/company/approval/resubmit` | `{reason,reapply?:boolean}`; MORE_INFORMATION_REQUIRED → PENDING_APPROVAL. Rejected reapplication explicitly sets reapply, waits 24h, max 3 |
| GET / POST | `/company/profile` | Existing camelCase profile / validated legacy location/contact update; identity changes reset APPROVED to pending |

Approval: PENDING_APPROVAL → UNDER_REVIEW → MORE_INFORMATION_REQUIRED / APPROVED / REJECTED. Approved → SUSPENDED; suspended → APPROVED. Reinstatement alone never resumes challenges. Email verification remains separate. Missing approval is pending; no grandfathering.

Major identity: name, representative name/designation, headquarters country/state/city/PIN/address. Minor: industry, size, description, website, LinkedIn, logo, phone, PAN/MSME. Major approved changes require reapproval; metadata corrections use PUT /company/registration. Suspended corrections require admin review.

## Admin

No public registration. `node server/scripts/bootstrap-admin.js` reads OSF_ADMIN_EMAIL/OSF_ADMIN_PASSWORD from process environment. First-admin lock prevents another bootstrap. CLI reset: add `--reset-password` and OSF_ADMIN_RESET_CONFIRM equal to OSF_ADMIN_EMAIL. Reset revokes sessions; no raw password/token logged.

| Method | Path | Contract |
| --- | --- | --- |
| POST | `/admin/auth/login` | `{email,password}`; rejects rememberMe; returns authenticated and expiresAt |
| GET | `/admin/auth/session` | authenticated, email, name (display name; fallback OSF Admin) |
| POST | `/admin/auth/logout`, `/admin/auth/logout-all` | Revoke current/all own sessions |
| GET | `/admin/auth/sessions` | `{sessions:[{id,current,userAgent,createdAt,expiresAt}]}`; no hashes/tokens |
| DELETE | `/admin/auth/sessions/:id` | Revoke only own session |
| POST | `/admin/auth/change-password` | `{currentPassword,newPassword}`; revoke all sessions |
| GET | `/admin/settings` | Own email |
| GET | `/admin/companies?status=&search=` | Up to 100 companies, escaped search |
| GET | `/admin/companies/:id` | Company, possible normalized-name duplicates and approval history |
| POST | `/admin/companies/:id/approval` | `{status,reason?}`; rejection/more-info/suspension require reason; approve only after verified email + completed password setup |
| POST | `/admin/companies/:id/challenges/:challengeId/resume` | `{reason}`; approved owner, company-suspended challenge only; restore previous PUBLISHED/PAUSED, compensate active deadlines |
| GET | `/admin/students` | Account ID/email/status/time, no password fields |
| POST | `/admin/students/:id/status` | `{status:ACTIVE|SUSPENDED,reason}`; revoke sessions; preserve work |
| GET | `/admin/challenges` | Monitoring, no standalone suspend action |
| GET | `/admin/audit-logs` | Latest 100 audit events |

## Account recovery

Company `/auth/forgot-password` accepts `{email}` and returns generic eligibility message. `/auth/reset-password` accepts `{email,otp,newPassword}`. Five-minute OTP, five wrong attempts, cooldown and IP limits; one-use atomic consume + credential update + all-session revocation. `/auth/logout-all` requires company session. Company/student change-password rotates the current cookie and revokes every old token atomically; admins revoke all sessions and sign in again. Login checks the verified password hash transactionally to prevent a stale credential race. Student equivalents remain `/student/auth/*` with the same session options and existing verification/recovery validations. Password reset revokes every old session.

## Challenges and participation

Company `POST /company/challenges` creates DRAFT. `PUT /company/challenges/:id` updates. `GET /company/challenges/:id` supports preview; existing list route returns all owned records. Public GET `/challenges` and `/challenges/:id` only show published challenges from approved companies; list honors application window and skill/limit/offset filters.

Create/update body: `roleTitle` (2–150), `taskDescription` (20–12000), `requiredSkills` (1–40), `challengeType` HIRING/SKILL_DEVELOPMENT, `domain`, `expectedDeliverables`, `difficulty` BEGINNER/INTERMEDIATE/ADVANCED, `opportunityType`, `allowedSubmissionFormats` from LINK/PDF/TXT/ZIP/PNG/JPG, `isPaid`, `compensationDetails`, `candidateCount` (1–100000), ISO `applicationOpensAt`, `applicationClosesAt`, `overallDeadline`, integer `individualTaskDurationDays` (1–365), `evaluationCriteria:[{name,description?,maximumMarks,weightage}]`. Criteria receive stable positional string IDs; total weight 100. Existing reference/language/extraInformation supported.

POST actions `/company/challenges/:id/{publish,pause,resume,close,archive}`. DRAFT → PUBLISHED/ARCHIVED; PUBLISHED → PAUSED/CLOSED/ARCHIVED; PAUSED → PUBLISHED/CLOSED/ARCHIVED; CLOSED → ARCHIVED; archived terminal. Suspended challenges require admin resume. Pausing blocks new applications, existing work continues. Material requirements lock once any application exists. Published deadlines may only extend. POST `.../extend-deadline` accepts applicationClosesAt and/or overallDeadline; existing individual deadlines stay fixed unless suspension compensation applies. No accidental shortened timers.

| Method | Path | Contract |
| --- | --- | --- |
| GET | `/student/challenges/:id/eligibility` | `{eligible, code, reason, applicationId?}`; codes PROFILE_INCOMPLETE, CHALLENGE_UNAVAILABLE, ALREADY_ACCEPTED, CAPACITY_REACHED, ACCOUNT_INACTIVE |
| POST | `/student/challenges/:id/accept` | Decision D1. Same rule enforced in a transaction: (1) PUBLISHED, approved company, window open, final deadline ahead; (2) no existing application (a legacy PENDING one is moved to ACCEPTED); (3) candidate limit not reached, reserved atomically; (4) active account. 201 `ACCEPTED` with `accepted_at`, audit `application.accept`, one student notification; refusal 409/403 with `code` and the same `reason` text. No timer until explicit start. |

Removed (decision D1): `POST /student/challenges/:id/applications`, `POST /company/applications/:id/accept`, `POST /company/applications/:id/reject` (404). Challenge input gains optional `objective` (≤5000 chars), returned as `objective`.
| POST | `/student/applications/:id/withdraw` | Pending/accepted only; releases accepted slot |
| POST | `/student/applications/:id/start` | ACCEPTED → IN_PROGRESS; backend sets startedAt/deadline; effective deadline = min(start + task duration, overall deadline); late starts get remaining time; CLOSED/ARCHIVED/SUSPENDED/expired starts rejected |
| PUT | `/student/applications/:id/draft` | Any of the nine submission fields, none required; no submission transition |
| PUT | `/student/applications/:id/file` | Existing raw file protocol, 10MB, MIME/extension/signature, allowed challenge format |
| PUT | `/student/applications/:id/submission` | FRD section 5. Required: `projectTitle` (≤200), `solutionDescription`, `approach`, `finalResults` (≤10000); optional URLs `githubUrl`, `deployedUrl` (live demo), `videoUrl`; `individualContribution` (≤5000) required only when the challenge `allowsTeam`, ignored otherwise; optional `supportingInformation`, `fileReference`. 400 lists every bad field in `fields`. Server deadline enforced (409). First submit: stable `submissionCode` `OSF-XXXXXXXX` (partial unique index), IN_PROGRESS→SUBMITTED via the status helper (one notification, one audit), admins notified `SUBMISSION_RECEIVED` → `/admin/evaluations/:id`. Each changed resubmission adds a `submission_versions` snapshot (unique application_id+version); identical repeats add none. Locked (409) once OSF review starts. |
| GET | `/student/applications/:id/submission/versions` | Owner only; every retained version oldest first |
| GET | `/student/applications` | Own participation, safe published evaluation and outcome; no internal notes |
| GET | `/company/challenges/:id/applications` | Own participants, minimal student fields, status/outcome; query status/search/evaluated=true or false |

Existing authorized submission/file downloads remain in platform.js. No public static upload directory. Suspension blocks mutations and expiry while preserving data. Admin resume restores time overlapping suspension. Closed challenges reject new applications but accepted participants can finish. Deadlines use backend time; TTL cleanup never authorizes access.

## Evaluations and outcomes

PUT `/company/applications/:id/evaluation`: `{scores:[{criterionId,marks}],feedback?,internalNotes?}`; incomplete draft allowed. POST same path `/publish` requires all criteria. Only submitted work after individual deadline; published immutable. GET same base path retrieves owning company's draft/published evaluation. Weighted total = sum(marks / max × weight); four-decimal precision. Student response includes only published scores, weightedTotal, feedback, evaluatedAt.

GET `/company/challenges/:id/rankings` returns published totals with competition ranks (1,1,3 ties). POST `/company/applications/:id/decision` now always returns 403 `PERMISSION_DENIED` (decision D2); the company sees `outcome` read-only.

Application status model (`server/applicationStatus.js`, client mirror `client/src/ui/applicationStatus.js`): PENDING, ACCEPTED, REJECTED, IN_PROGRESS, SUBMITTED, WITHDRAWN, EXPIRED, UNDER_REVIEW, CROSS_QUESTIONING, SHORTLISTED, NOT_SHORTLISTED, PENDING_COMPANY_EVALUATION, UNDER_COMPANY_REVIEW, FURTHER_DISCUSSION_REQUIRED, SELECTED, NOT_SELECTED. Transitions in `STATUS_TRANSITIONS`; invalid move 409 `An application cannot move from X to Y.`; stale concurrent move 409. POST `/admin/applications/:id/status` `{status}` (admin session; only statuses after SUBMITTED, else 400 with `fields.status`) returns `{application:{id,status,statusRevision,statusChangedAt}}`. Each change writes one `audit_logs` row (`application.status`, from/to) and one student notification (`APPLICATION_STATUS`, resource `<id>:status:<revision>`, destination `/student/applications/<id>`). SHORTLISTED/SELECTED/NOT_SELECTED also set `candidate_outcome` so the existing consent gate is unchanged.

## Privacy and consent

Default company student DTO: `{id,fullName,skills,projects:[{id,title,description,projectUrl}]}` plus authorized challenge participation/submission data. No email/college/degree/location/resume/profile links. College query filter is rejected (403). Students should avoid sensitive information in voluntarily shared previous-work links/descriptions and submission content; platform cannot sanitize externally hosted pages.

POST `/company/private-data-requests` body `{studentId,fields,reason}` only after SELECTED on owned HIRING challenge. Supported fields: email, phone, college, degree, graduationYear, location, resumeReference, linkedinUrl. One pending request per company/student. GET same collection path lists own requests. Admin GET `/admin/private-data-requests` lists requests.

POST `/admin/private-data-requests/:id/request-consent`: pending → awaiting student. GET `/student/private-data-requests`: only own. POST `.../:id/consent` with explicit `{accept:boolean}`: CONSENTED or DECLINED. Admin POST `.../:id/approve` requires CONSENTED; cannot add fields. Admin `.../:id/deny` requires reason. Approval creates exact-scope grant and audit events. Company GET `/company/private-data-requests/:id/data`: only requesting approved company with active grant; allow-listed fields, no-store. Student POST `.../:id/withdraw` revokes future access and is serialized with reads. Previously obtained external copies cannot automatically be recalled. Neither admin approval nor analytics/CSV bypasses consent.

## Notifications, announcements and analytics

For each role (`company`, `student`, `admin`): GET `/:role/notifications`, GET `.../unread-count`, POST `.../read-all`, POST `.../:id/read`. Own recipient only; GET returns latest 20 plus nextCursor (null when exhausted); pass ?cursor=<nextCursor> for the next page, ordered createdAt descending then ID ascending. Unread-count/read-all remain global across stored pages. Each notification has ID/event/message/destination/readAt/createdAt. Destinations are constructed by server, never arbitrary client URLs. Company notifications remain available while approval-locked. Admin denial notifies company and student with the shared reason; student decline is distinguished. Current-window reminders skip completed/expired/suspended work and deduplicate by effective deadline. Genuine status cycles use a monotonic status revision.

POST `/company/challenges/:id/announcements` with `{message}` (2–2000) notifies only own non-rejected/non-withdrawn participants. Reminders scan MongoDB at startup and every 60s, deduplicated by recipient/application/deadline/threshold; 24h and 1h; no event email. Authentication emails remain SMTP/stubbed in tests.

GET `/company/dashboard`, `/student/dashboard`, `/admin/dashboard` return real scoped counts, trends, deadlines and recent notifications. Active means PUBLISHED with an overall deadline strictly in the future; company/admin listings expose isActive/isExpired without deleting or changing historical status. Company accepts `from`, `to`, `challengeId`, `status`; student/admin support date ranges. GET `/company/challenges/:id/results.csv` exports own results, optional evaluated filter, no private student fields; quotes and spreadsheet formula prefixes escaped.

## Integrity and runtime

Dashboard task counts use the canonical effective deadline (the earlier valid personal/overall deadline), evaluated against one time per request. Ongoing and upcoming submission lists include only actually started, unsubmitted IN_PROGRESS work that is still editable; expired, submitted, suspended and unavailable work is excluded. Historical applied/submitted counts remain intact. Pending evaluations require an actual submitted record, a passed effective deadline and a challenge eligible for evaluation. Dashboard reads do not expire records or extend task time.

Critical V2 multi-document operations require replica set/sharded MongoDB; unsupported standalone returns 503 rather than partial approval/capacity/consent state. Company and challenge revision writes serialize suspension, acceptance, start and submission operations. Unique email/application/attempt/evaluation/saved/pending-consent indexes plus session/temporary-logo TTL indexes are in ensureIndexes.js. Authentication-only admin creation requires local CLI access. Never log passwords, session tokens, connection strings or released private values.


## Final review clarifications

- `GET /admin/companies/:id/logo` returns the reviewed company's private logo to admins only. Company detail includes an authorized `logoUrl` when present.
- Major company identity changes hold active tasks just like company suspension. Reapproval does not automatically resume published/paused challenges; use the explicit admin resume route. Closed challenges preserve status while eligible active deadlines are compensated.
- Date-only analytics `to=YYYY-MM-DD` includes the entire UTC day. Shortlist and selection timestamps represent actual manual actions.
- General limiting uses verified unexpired MongoDB sessions for the per-session bucket; arbitrary cookies fall back to the IP limit. All three session checks and health are exempt.


Backend loop Item 4: the workflow router is the sole owner of application apply/start, challenge create/edit/publish/close and evaluation writes. Unreachable platform duplicates were removed; contracts, authentication and the live company challenge list are unchanged. Cleanup proof: ITEM4_CLEANUP_PROOF.md.

Backend loop Item 5: all three sign-in routes share one startup dummy Argon2id hash with normal credential costs. Unknown, inactive, unverified or password-setup-incomplete accounts still verify once before the existing generic 401; limiter behavior is unchanged. cross-spawn updated within major 7; no dependency added.

## Standard API errors (backend loop Item 2)

Existing `error` strings remain. Every error JSON adds `code` and `next`; success responses are unchanged.

| Status | Default code | Additional fields |
| --- | --- | --- |
| 400 | VALIDATION_FAILED | fields: field-to-message map; _form for legacy cross-field validation |
| 401 | UNAUTHENTICATED; SESSION_EXPIRED when a role cookie is present but invalid | none |
| 403 | PERMISSION_DENIED; COMPANY_NOT_APPROVED; ORIGIN_NOT_ALLOWED | none |
| 404 | NOT_FOUND | none |
| 409 | CONFLICT | none |
| 413 | TOO_LARGE | none |
| 429 | RATE_LIMITED | retryAfterSeconds, matching Retry-After header |
| 500 | SERVER_ERROR | requestId, also logged server-side; unexpected error text stays generic |

Other retained statuses (such as expired setup link 410) use REQUEST_FAILED with existing safe text; upstream/unavailable 5xx use SERVER_ERROR plus requestId. Explicit route codes/next and controlled details are supported by InputError options. No cookie flags, session lifetimes, limiter storage or visual design change. The three fetch helpers and binary upload helper expose metadata on thrown errors while retaining existing messages/status/retryAfter behavior. Non-approved company guidance names PENDING_APPROVAL, UNDER_REVIEW, MORE_INFORMATION_REQUIRED, REJECTED or SUSPENDED as applicable.

## Explicit shortened start (backend loop Item 3)

Frontend session recovery verifies the issued cookie through the existing role-specific session GET. An established session's401 opens a masked recovery dialog while non-sensitive unsaved forms remain mounted; only the same verified account and role can unmask them. Different-account sign-in, intentional logout and current-session revocation load a fresh document to clear prior-account caches. Password-change fields are cleared on expiry. Failed writes/uploads are never automatically replayed; stale401 responses from an earlier cookie do not expire a newly verified session. Existing session lifetimes, Remember Me support and all server authorization checks remain unchanged.

POST `/student/applications/:id/start` accepts `{acceptShortenedWindow:true}` only as a literal boolean acknowledgement. The granted deadline remains min(server now + normal duration, overall deadline), calculated inside the same transaction as the start. A shortened window without true returns 409 `LATE_START_CONFIRMATION_REQUIRED`, with `normalDurationDays`, fractional `grantedHours`, `grantedDeadline`, and `overallDeadline`, plus standard error/next. Nothing is started or revised on refusal. With true, the application starts and the normal application response adds `deadlineShortened:true`, `normalDurationDays`, `grantedHours`, retaining `individualDeadline`. A full-duration start adds only `deadlineShortened:false`. Under one hour returns 409 `START_WINDOW_TOO_SHORT` even with acknowledgement; exactly one hour is allowed. Expired/invalid final deadlines retain their existing conflict. Concurrency, ownership, status and suspension guards remain transactional. Existing application views still return effective deadlines. UI displays the server offer, requires a separate checked acknowledgement, and never automatically retries it.

## Admin oversight (backend loop Item 1)

All routes below require the independent admin session. No admin archive, reopen, warning, content removal or admin-account management route is added.

- POST `/admin/challenges/:id/close` body `{reason}` trimmed2–2000. Only PUBLISHED/PAUSED; other states409 CONFLICT naming the status, missing records404, invalid reason400 VALIDATION_FAILED with fields.reason. One transaction locks challenge/company, writes CLOSED/status_revision/closed_by ADMIN/closed_reason/closed_at/closed_by_admin_id, audit challenge.admin_close with reason and idempotent CHALLENGE_ADMIN_CLOSED company/all applicant notifications. Started deadlines stay intact. Company cannot reopen; normal company archive remains. Company APIs and company/admin challenge views expose closedBy/closedReason/closedAt where present.
- GET `/admin/applications` filters companyId (alias company), challengeId (alias challenge), status, outcome, from/to (UTC date-only to includes end of day), search (literal student-name substring). page>=1, limit1–100/default50; response applications,total,page,limit. GET `/admin/applications/:id` returns application plus submission metadata. Student is exactly id/fullName. Evaluation is null unless published, then only criterionId/marks, weightedTotal, published feedback and evaluatedAt. No private student fields, draft evaluations, company internal/candidate notes, submission body/links, storage keys or file content. Detail file metadata is id/mimeType/sizeBytes/uploadedAt only. Reads do not write audits or synchronise/mutate application state.
- GET `/admin/challenges` preserves legacy challenge rows, adds pagination (default100), company/status/title-search/from/to filters, applicantCount/companyName and closure metadata. ACTIVE/EXPIRED status filters use actual final-deadline boundaries.
- GET `/admin/export/applications.csv` and `/admin/export/challenges.csv` share their respective list filters (pagination does not limit an export). Prescribed columns only; published score only; every cell uses csvCell formula/quote/newline protection. Maximum5000 rows, X-Export-Row-Limit:5000 and X-Export-Truncated:true/false; truncated filename also says truncated. Every export writes export.admin with kind/filters/row_count/truncated. Export truncation checks both total and fetched extra row, so a stale count cannot hide a cut. Responses use private,no-store.

Application dates include applied/accepted/started/submitted/decided/shortlisted/selected and the effective deadline. Existing student-account moderation APIs are outside the new oversight DTO; their contracts are preserved. The strict new read/export whitelist must never be replaced with raw document spreading.

## Policy release (backend loop Item 6)

GET `/policies` returns `{versions:{terms:"2026-12-06",privacy:"2026-12-06"},content}` with full text from docs/POLICIES.md; the old pre-release flag is removed. GET `/registration-options` exposes the same versions. Registration requires both literal true acceptance values and both current version strings; obsolete versions are rejected. The server records both versions and its own acceptance timestamp, ignoring a client-supplied time. Historical database acceptance records are not migrated or rewritten. Existing dynamic consumers (company review, fixture generator and test inputs) inherit POLICIES; the fixture installer is tested only within its existing throwaway test database.

Public `/terms` and `/privacy` show the release date from versions, 14/13 numbered sections and matching anchored TOCs. Full texts are2196/2070 words respectively, with scoped reading/print styles. Account-moderation visibility is distinguished from the restricted read-only application oversight DTOs; no new data visibility is introduced. No fixed unenforced retention period, invented office location, named officer or registration number is stated.


## OSF evaluation (FRD section 6, decisions D2/D3; `server/osfEvaluation.js`)

Admin session only. A signed-in company or student gets 403 `PERMISSION_DENIED`; no session gets 401.
OSF scores live in `osf_evaluations` (unique `application_id`), separate from the company `evaluations`, so neither record can reach the other side.

- GET `/admin/evaluations?page&limit(≤100)&search&status&challengeId&evaluated=true|false` — every application with a submitted submission (statuses SUBMITTED onward, not WITHDRAWN/EXPIRED), newest first: `{evaluations:[{id,status,submissionCode,submittedAt,challenge{id,title},company{id,name},student{id,fullName},evaluation{total,maximum,outcome,evaluatedAt}|null}],total,page,limit}`. Unknown status 400.
- GET `/admin/evaluations/:applicationId` — application, challenge, student name, all nine submission fields + file metadata (no storage key) + version count, OSF evaluation, criteria, outcomes, `evaluable`, `allowedStatuses`. Never includes company `internal_notes` or `candidate_notes`.
- GET `/admin/evaluations/:applicationId/file` — the submitted supporting document.
- PUT `/admin/evaluations/:applicationId` `{solutionQuality, relevance, studentContribution: integer 0–10, outcome: RECOMMEND_SHORTLIST|DO_NOT_SHORTLIST|NEEDS_CLARIFICATION, internalNotes?: ≤5000}` — open while SUBMITTED, UNDER_REVIEW or CROSS_QUESTIONING (else 409); upsert, total out of 30, one audit row `osf_evaluation.save` (total + outcome, never notes). Not a status change, so no student notification. Status moves use POST `/admin/applications/:id/status`.

## Cross-questioning (FRD section 7; `server/crossQuestions.js`)

Collection `cross_questions` (unique `application_id+round`): `{round, questions:[{id,text}], response_deadline, answers:{questionId:text}, submitted_at, created_by}`. Every round is retained.

- POST `/admin/evaluations/:id/questions` `{questions: 1–10 strings of 5–2000 chars, responseDeadline: future ISO}` — admin only (signed-in company/student 403 PERMISSION_DENIED, anonymous 401); application must be UNDER_REVIEW (409 otherwise, so one open round at a time); creates the next round, moves UNDER_REVIEW→CROSS_QUESTIONING through the status helper (one student notification linking to `/student/applications/:id`), one audit row `cross_questions.assign`. 201 `{round}`.
- GET `/student/applications/:id/questions` — own application only (404 otherwise); `{rounds:[{id,round,questions,responseDeadline,answers,submittedAt,updatedAt,editable}]}`; empty list when OSF asked nothing (the section is hidden).
- PUT `/student/applications/:id/questions/:roundId` `{answers}` — every question answered, ≤5000 chars each, no unknown keys (400 with per-question `fields`). Editable only for the latest round while CROSS_QUESTIONING and before the deadline; otherwise 409 and the recorded answers stand. Admins are notified once per distinct answer revision (`CROSS_QUESTIONS_ANSWERED`, keyed by round + revision). A canonical identical replay changes no answer, timestamp, revision, audit or notification. Each changed save locks the application in the same transaction so a concurrent OSF status change cannot leave a late answer committed. Answers appear in GET `/admin/evaluations/:id` as `crossQuestions`.

Rules: answers can be edited until the deadline and lock after; a missed deadline leaves the answers as they stand and the evaluator may move the status on; only admins assign questions.

## Shortlisting (FRD section 8; `server/shortlist.js`)

Challenge setting `shortlistSize` (`shortlist_size`, whole number 1–1000, default 10) in the company create/edit form and challenge responses.

- GET `/admin/challenges/:id/shortlist` — `{challenge{id,title,shortlistSize}, shortlistedCount, candidates:[{id,status,student{id,fullName},evaluation{total,maximum,outcome}|null,answeredQuestions}]}`, highest OSF total first.
- POST `/admin/challenges/:id/shortlist` `{shortlisted:[applicationIds], notShortlisted:[applicationIds]}` — admin only (company/student 403 PERMISSION_DENIED, anonymous 401). One transaction: every id must belong to the challenge (409), no duplicates or empty decision (400), each changed student must be UNDER_REVIEW or CROSS_QUESTIONING (409), already-held places + new SHORTLISTED ≤ `shortlistSize` (409 with the numbers). Changes go through the status helper (one notification each: SHORTLISTED tells the student their profile and submission were forwarded to the company), plus one `shortlist.decide` audit row. Students already at the target status are skipped, so a replay sends nothing new. Any failure rolls the whole decision back.
- POST `/admin/applications/:id/status` to SHORTLISTED applies the same limit.

Batch decisions, single-status shortlist moves and reductions of `shortlistSize` serialize on the challenge's internal `shortlist_revision` in the same transaction. The held count is derived from applications, never a separate counter. A company cannot lower the setting below already-held places. An identical replay performs no writes, including no extra audit row; failed decisions roll back the revision, status changes and notifications together.

No code path shortlists automatically: the only writers of SHORTLISTED are these two explicit admin actions (verified by `rg "'SHORTLISTED'" server` and by `server/test/shortlisting.test.js`).

## Company evaluation stage (FRD section 9; `server/companyStage.js`)

Only SHORTLISTED → PENDING_COMPANY_EVALUATION enters the stage (transition map); the five statuses move through POST `/admin/applications/:id/status`, one notification each.

- PUT `/company/applications/:id/evaluation` and POST `.../evaluation/publish` now return 403 `PERMISSION_DENIED` (decision D2: the company view is read-only). GET `/company/applications/:id/evaluation` still shows any earlier company record.
- POST `/admin/applications/:id/company-stage` `{companyDisclosed?: boolean, discussionDetails?: ≤2000, opportunityDetails?: ≤2000}` — admin only (company/student 403, anonymous 401); only while the application is in the company stage (409); unknown keys or empty body 400. Guarded by `company_stage_revision`; one audit row `company_stage.update` per call; the student is notified once per real change: `COMPANY_DISCLOSED` when the name is first shared, `COMPANY_DISCUSSION` when discussion details change.
- `/student/applications` items gain `companyEvaluation` (null outside the stage): `{status, companyDisclosed, companyName (null until disclosed), discussion, opportunity (only when SELECTED)}`.

Disclosure scope (recorded decision): challenge listings and the top-level `companyName` on student applications are public today and asserted by existing tests; the disclosure flag governs the company-evaluation section. Hiding company identity everywhere is an owner decision.

## Submission reference allocation

PUT `/student/applications/:id/submission` retains a stable `submissionCode` across revisions. An actual collision on the unique `submission_code` index retries the entire rolled-back allocation transaction, up to three attempts. A retry rechecks the server deadline; existing allocated codes never change. Versions, status changes, audit and notifications commit once with successful work. Exhausted allocation returns an actionable503; unrelated unique-key errors retain their existing handling. This is internal recovery from an aborted transaction, not an automatic replay of a client request after network or session recovery.
