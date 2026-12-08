# FRD final report: Student Challenge Module and three backend bugs

Branch `main`. Starting SHA `aa70190253d5353407050059e92532036e0583be`. Final tested SHA `f3bd121959b08b5ddb3f6d2424228cfa78727f55`.
Detailed per-step evidence for every item is kept in `docs/handoff/FRD_LOOP_STATE.md`. Logs referred to below live in the ignored `artifacts/` folder.

## Amendments received during the loop

1. **Browser testing dropped.** From item 5 on, the Playwright suite was not run after any item or at this final gate. The responsive and accessibility pass is out of scope too: the owner checks the UI. Items 1–4 did run the full browser suite (5/5 each). `client/test/platform.spec.js` was updated for decisions D1 and D2 in items 4–5. The item 4 edits ran (5/5); the item 5 edits have **not** been run.
2. **Item 5.** Eligibility has four conditions; the assessment gate was removed. Only "Objective" was added to the challenge. The company accept/reject code was deleted, not left behind a 403.
3. **Item 6.** GitHub, live demo and video are plain optional fields. `allows_team` drives Individual Contribution.
4. **Item 7.** OSF scores three criteria (solution quality, relevance, student contribution), plus notes and an outcome.
5. **Item 11.** The status flow is a horizontal stepper on the application detail page.
6. **Acceptance lines.** Behaviour and security rules got automated tests. Purely visual lines are recorded below as not verified, because no browser was run.

## Item 1: upload transport (bug)

- **Spec:** uploads used a raw XHR with no timeout, offline guard, session handling, abort or double-submit guard.
- **Found and reproduced:** the prepared contract tests could not run because the shared module did not exist. In a real Edge run, an upload fired while offline and an expired session never opened the recovery dialog.
- **Change:** new `client/src/ui/states/upload.js` provides `uploadRequest`, `useUpload` and a 120 s timeout, with `UploadStatus` added to `components.jsx`. All three callers now use it: the company logo, the registration logo and the student submission file.
- **Tests:** `docs/handoff/nine-bugs/upload.test.mjs` 7/7. The real-browser `browser.mjs --issue=08` scenario passed.
- **Gates:** build exit 0; backend 98/98 with 0 skipped; browser 5/5.
- **Commit:** `934381a`. Outcome: DONE.

## Item 2: repeated challenge edits swallowed notifications (bug)

- **Root cause:** the notification dedup key used a revision number that edits never incremented. Three edits produced one notification, and two concurrent edits produced one.
- **Change:** `edit()` now uses `findOneAndUpdate` with `$inc operation_revision` and notifies from the updated document.
- **Tests:** `server/test/challenge-edit-notifications.test.js` 4/4.
- **Gates:** backend 102/102 with 0 skipped; browser 5/5 in 11.9 min.
- **Commit:** `28c816f`. Outcome: DONE.

## Item 3: two status vocabularies (bug)

- **Root cause:** the legacy repository writer and the seed script wrote `APPLIED`, while the live code expects `PENDING`. As a result, `APPLIED` rows could not be decided, withdrawn or notified. The student-side readers of `APPLIED` were dead code.
- **Change:**
  - One list in `server/applicationStatus.js`, with a client mirror checked by a test.
  - Every writer now uses `PENDING`; the admin filter's dual-matching workaround is gone; the dead overview code is deleted; labels are fixed.
  - Idempotent migration `server/scripts/migrate-application-status.js`, documented in the README. It was **not run against any live database**.
- **Tests:** `server/test/application-status.test.js` 4/4. Running the migration twice leaves identical data, and the admin filter returns the correct rows for every status.
- **Gates:** backend 105/105; browser 5/5.
- **Commit:** `56dd0a3`. Outcome: DONE.

## Item 4: the status model

- **Design:**
  - 16 statuses, the `STATUS_TRANSITIONS` map, and one guarded `changeApplicationStatus()`. Each change checks the transition and revision, writes one audit row and one student notification, and keeps `status_history`.
  - `POST /api/admin/applications/:id/status` exists for OSF only.
  - The company `/decision` route returns 403 `PERMISSION_DENIED`, and the company page shows the outcome read-only.
- **Tests:** `server/test/status-model.test.js` 6/6:
  - the full 16×9 transition matrix,
  - one notification and one audit row per change,
  - company, student and anonymous callers denied,
  - concurrent conflicting changes leave one winner.
- **Gates:** backend 112/112; browser 5/5.
- **Commit:** `17f631a`. Outcome: DONE.

## Item 5: Accept Challenge and the eligibility gate (D1)

- **Rule:** `server/eligibility.js` has four conditions, used both by `GET …/eligibility` and inside the transaction of `POST /api/student/challenges/:id/accept`:
  1. The challenge is published, its company is approved, the application window is open and the final deadline is ahead.
  2. The student has no existing application.
  3. The candidate limit is not reached; the seat is reserved atomically.
  4. The student's account is active.
- **Removed:** the old apply route, the company accept/reject routes, their UI, and the unreferenced `ApplicantList`.
- **Added:** "Objective". The details page shows every FRD field. A refused Accept button is disabled and shows the server's reason. Cards label their button by real state (Start / Continue).
- **Tests:** `server/test/accept-challenge.test.js` 9/9. They cover each condition, parallel triple-accept producing one application, a race for the last seat, the removed routes, the Objective field and response privacy.
- **Gates:** backend 121/121. Browser not run (amendment).
- **Commit:** `c0b06f3`. Outcome: DONE.

## Item 6: workspace and Submit Your Work

- **Submission:**
  - The nine FRD fields, validated server-side with per-field errors and mirrored client-side using FormField and ErrorSummary.
  - The deadline is enforced on the server.
  - A stable, unique Submission ID (`OSF-XXXXXXXX`, partial unique index).
  - `submission_versions` keeps every changed version, readable through a versions endpoint.
  - `IN_PROGRESS→SUBMITTED` goes through the helper, and admins are notified. Work locks once OSF review starts.
- **Bug found and fixed:** expiry used to turn any non-SUBMITTED status, including `SHORTLISTED`, into `EXPIRED`. Only `IN_PROGRESS` can expire now, and it notifies once.
- **Tests:** `server/test/submit-work.test.js` 9/9.
- **Gates:** backend 130/130.
- **Commit:** `84036dd`. Outcome: DONE.

## Item 7: OSF evaluation (D2/D3)

- **Storage decision:** a new `osf_evaluations` collection, rather than reusing the company `evaluations`, so neither side's notes can leak through the other's record.
- **Admin endpoints** (list, detail, document download, save):
  - The list fills automatically, with server pagination and filters.
  - Scores are integers from 0 to 10, plus an outcome and notes.
  - Saving is allowed only from SUBMITTED to CROSS_QUESTIONING.
  - Each save writes one audit row that does not copy the notes.
  - A signed-in company or student gets `PERMISSION_DENIED`.
- **Admin UI:** an "OSF evaluation" sidebar entry, a list page and a detail page. This code is in the admin bundle only.
- **Tests:** `server/test/osf-evaluation.test.js` 8/8.
- **Gates:** backend 138/138.
- **Commit:** `710f65d`. Outcome: DONE.

## Item 8: cross-questioning

- **Storage:** `cross_questions` holds one record per round and keeps every round.
- **Admin side:** an admin sends 1 to 10 questions with a deadline. This is allowed only while the submission is UNDER_REVIEW. The application moves to CROSS_QUESTIONING with one linked notification.
- **Student side:**
  - The student answers their own questions and can edit them until the deadline, after which they lock and the recorded answers stand.
  - A read-only view appears after submitting.
  - Typed answers survive a session expiry (kept in sessionStorage).
  - The section is hidden when OSF asked nothing.
- **Tests:** `server/test/cross-questioning.test.js` 5/5.
- **Gates:** backend 143/143.
- **Commit:** `0e623d8`. Outcome: DONE.

## Item 9: top-N shortlisting

- **Setting:** `shortlist_size`, default 10, editable in the company form.
- **Decision:** a single explicit transactional decision through the helper.
  - The limit is enforced here and on the single-status path.
  - A replay sends nothing new.
  - An injected failure rolls everything back.
  - An admin page lets OSF make the decision.
- **No automatic shortlisting:** the only writers of `SHORTLISTED` are these two explicit admin actions, and a test confirms that submissions, scores and assessment marks change nothing.
- **Removed:** the dead company shortlist pages and the `candidateDecision` function.
- **Tests:** `server/test/shortlisting.test.js` 6/6. The status-model matrix test was given a large shortlist size so it isolates transition rules from the limit.
- **Gates:** backend 148/149. The one failure was the matrix test hitting the new limit; it was fixed and passed in its focused rerun, and in every full run after that.
- **Commit:** `26a2dea`. Outcome: DONE.

## Item 10: company evaluation stage

- **Entry:** only `SHORTLISTED` enters this stage.
- **Admin control:** `POST /api/admin/applications/:id/company-stage` sets:
  - the company-name disclosure flag (default hidden),
  - interview or discussion details,
  - opportunity details.
- **Student view:** a "Company evaluation" section. The company name appears only after disclosure.
- **Company side:** the scoring endpoints return `PERMISSION_DENIED`, and the company page is read-only with plain wording.
- **Tests:** `server/test/company-stage.test.js` 6/6. Older tests now expect 403 for company scoring and seed earlier company records through `testSupport/companyEvaluation.js`.
- **Gates:** backend 155/155.
- **Commit:** `81a75f0`. Outcome: DONE.

## Item 11: status tracking and notifications

- **Stepper:** a horizontal stepper on the application page. Each step uses colour, a mark and text, and the stepper stacks vertically at 768 px.
- **Bug found and fixed:** the student's own submission was hidden once OSF review began.
- **Tests:** `server/test/frd-journey.test.js` 3/3:
  - the full journey, with the status and exactly one notification at each of 13 changes,
  - the notification list, unread count and pagination,
  - student probes on admin routes and on self-change routes,
  - a static check that every route-reachable status write goes through the helper.
- **Gates:** backend 158/158.
- **Commit:** `80a4de0`. Outcome: DONE.

## Item 12: final gate (on `f3bd121`)

| Check | Result |
|---|---|
| Public build `vite build` | exit 0 |
| Admin build `vite build --mode admin` | exit 0 |
| Backend `node --test --test-concurrency=3 --test-timeout=180000 server/test/*.test.js` on real isolated `osf_test_*` databases | **159 passed, 0 failed, 0 skipped**, 12 min 27 s, exit 0 |
| Browser suite | **not run**: the amendment removed it from items 5–12 and from this gate |
| Focused checks outside the backend suite: `node --test docs/handoff/nine-bugs/upload.test.mjs` | 7 passed, 0 failed, 0 skipped |
| `npm audit` (read-only) | found 0 vulnerabilities |
| Starting SHA | `aa70190253d5353407050059e92532036e0583be` |
| Final tested SHA | `f3bd121959b08b5ddb3f6d2424228cfa78727f55` |
| Report commit, push status, remote HEAD | recorded in `FRD_LOOP_STATE.md` row 12 after this report is pushed |

### Diff review against `aa70190`

- **Size:** 71 files changed. All 22 commits in the range were made by this loop; no other contributor's commits arrived.
- **No new dependency:** neither `package.json` nor the lockfile changed.
- **No restricted files:** no deployment, environment or SMTP file changed.
- **No live data touched:**
  - `server/scripts/seed-demo.js` changed only in source (`APPLIED→PENDING`) and was never run.
  - The migration script was never run against a live database.
  - Every test used throwaway `osf_test_*` databases.

### Privacy audit

`server/test/privacy-audit.test.js` inspects real response bodies and writes `artifacts/privacy-audit.json`. The test student has private fields on record, company notes and OSF notes, and has reached SELECTED with no consent granted.

**Company responses.** No private field (email, phone, college, degree, graduation year, location, LinkedIn, GitHub, portfolio, about, resume) and no OSF note appears in any of 12 endpoints. Fields returned on student objects:

| Endpoint | Student fields returned |
|---|---|
| `/company/applications/:id` | `fullName, id, projects, skills` |
| `/company/applications/:id/student` | `fullName, id, projects, skills` |
| `/company/talent/:id` | `fullName, id, projects, skills` |
| `/company/talent` | `fullName, id, matchCount, matchedSkills, projects, skills` |
| `/company/saved-students` | `fullName, id, note, projects, savedAt, skills` |
| `/company/challenges/:id/applications` | `fullName, skills` and application fields: `appliedAt, evaluationStatus, id, individualDeadline, internalNotes, isShortlisted, outcome, status, studentId, submittedAt, weightedTotal` |

In the applicants list, `internalNotes` is the company's own candidate note, shown back to the same company.

The submission, evaluation, dashboard, rankings, CSV and notification endpoints carry no student object.

**Student responses** (6 endpoints): no company note, company evaluation note, company saved note or OSF note appears. The company name in `companyEvaluation` is `null` before disclosure and `"Workflow Company"` after it.

**Admin responses** (5 endpoints): no company note appears. Student objects carry only `fullName` and `id`.

### Displayed versus returned

Displayed fields match the returned fields listed above. The company pages show name, skills and projects. The student pages show their own data, the status flow, the company section and the questions. Visual confirmation needs a browser and was not done (amendment).

## Checks that did not run

- The Playwright browser suite for items 5–12 and this final gate (amendment).
- The responsive and accessibility pass at 1680/1440/1024/768/390, including `prefers-reduced-motion` (amendment).
- The real-browser session-expiry run for item 8's typed answers. The implementation is there (sessionStorage), but it is untested in a browser.

## Remaining risks

1. `client/test/platform.spec.js` was updated for self-accept (item 5) but has not run since. Later UI changes (items 6–11) will also need its selectors refreshed before anyone runs it.
2. **Company name disclosure scope.** Challenge listings and the top-level `companyName` on student applications are public today, and existing tests assert that. The disclosure flag governs the company-evaluation section only. Hiding company identity everywhere is a product decision for the owner.
3. Two legacy repository writers in `server/repositories/mongo/applications.js` still set status directly. No route reaches them; only an existing repository test calls them:
   - `apply`, which inserts `PENDING`,
   - `markInProgress`.
4. Legacy `PENDING` applications created before decision D1 can only be accepted by their own student; no company step remains for them.
5. The static check in item 11 matches single-line writes. A future multi-line status write outside the helper would not be caught by that check, but the journey test would still catch a missing notification on the routes it exercises.
6. `allows_team` is not material-locked after publication, so older challenges stay editable. Changing it mid-challenge changes which fields are required for later submissions.

## Blockers

None.
