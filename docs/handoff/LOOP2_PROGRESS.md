# Loop 2 progress — Admin Panel MVP modules 1–4

| Item | Status |
|---|---|
| 1 — Submissions queue: columns, filters, search, sort, export | DONE |
| 2 — Submission review screen: tabs | DONE |
| 3 — Server: student-visible feedback with Publish | DONE |
| 4 — Cross-questions: edit, extend deadline, mark reviewed, overdue flag | DONE |
| 5 — Top 10 board: rank, override with reason, confirm-and-forward | DONE (see note) |
| 6 — Final review pass across items 1–5 | DONE (static review only; tests/builds not run per user instruction) |

## Item 1 — Submissions queue: columns, filters, search, sort, export

Server (`server/osfEvaluation.js`):
- `GET /admin/evaluations`: search now matches student name OR a Submission ID prefix
  (case-insensitive). INTERPRETATION: "search by name or ID" matched by prefix on
  `submission_code`, same spirit as the existing name regex.
- Added `from`/`to` query params filtering on `submissions.submitted_at` (not `applied_at` —
  the queue is about submissions). Invalid/unparsable dates and `from > to` are rejected with
  400, not silently ignored.
- Added `sort` (`updatedAt` default | `submittedAt`) and `dir` (`desc` default | `asc`) query
  params, validated, 400 on anything else. Default behaviour unchanged.
- New `GET /admin/evaluations/export.csv`, `SUPER_ADMIN`-only, accepting the exact same filter
  set via a shared `buildQueueStages()` builder (list and export are never a separate query
  shape). Columns: Submission ID, Student, Challenge, Company, Submitted at, Status, Evaluator,
  Total score, Outcome. Audited as `export.admin`. `applicationVisibility` is still applied
  (no-op for Super Admin, kept for consistency per the prompt).
- Did not touch `server/adminControls.js`'s `applications()`/`challenges()` or its CSV export.

Client (`client/src/admin/pages/Evaluations.jsx`, `AdminWorkspace.jsx`):
- Evaluator column added to the queue table (already carried by the API, just unrendered).
- New filters: Challenge ID (text), Evaluator (dropdown with names for `SUPER_ADMIN`, who alone
  can call `GET /admin/users`; plain ID text input for every other role — no error, per the
  prompt), Submitted-from/to date inputs.
- Search label updated to say it matches name or Submission ID.
- Sort control: one combined dropdown (field + direction), 4 options.
- Bulk-assign: row checkboxes, selected-count, "Assign evaluator" action calling the existing
  `POST /admin/evaluations/assign`; hidden entirely for `EVALUATOR` role (backend already
  enforces `requireRole('OSF_ADMIN','SUPER_ADMIN')`; hiding is additional, not a substitute).
- Export CSV button, visible only when the session role (from `GET /admin/auth/session`,
  passed down from `AdminWorkspace`) is `SUPER_ADMIN`; downloads the export with the currently
  applied filters.
- Reused existing `Region`/`EmptyState`/`StateNoResults` for all states; no new pattern.

Tests: `server/test/evaluation-queue-filters.test.js`, 4/4. Full suite 219/219, 0 skipped. Both
builds exit 0. Commit `8116d4e`.

Environment note (not code): a stray background test run from this session had left 33 orphaned
`osf_test_*` throwaway databases on the Atlas cluster, hitting its 500-collection cap and
failing an unrelated run. Dropped them before rerunning.

## Item 2 — Submission review screen: tabs

Server (`server/osfEvaluation.js`, `server/index.js`):
- New `GET /admin/evaluations/:id/student`: returns `student.buildStudentProfile(studentId,
  { privateFields: true })` — the OSF-internal full profile, never the company-restricted view
  (a separate function already existed for that; not reused on purpose). Same
  `applicationVisibility` scoping as every other route in this router. `student` repo is now
  passed into `createOsfEvaluationRouter` from `index.js`.

Client (`client/src/admin/pages/Evaluations.jsx`, `admin.css`):
- New `StudentProfileCard`, left panel, below the submission card: name, college, degree,
  location, about, skills, projects, GitHub/LinkedIn/portfolio links; empty state when no
  profile exists yet.
- Right panel rebuilt as 5 tabs (`.ap-tabs`, the same toggle pattern already used on
  `Challenges.jsx`, not a new component): Score, Internal notes, Student feedback,
  Cross-questions, History.
  - Score and Internal notes stay inside the one existing `<form>`/Save action (the doc asks for
    visual/labelled separation, not a second save endpoint) — unchanged save behaviour.
  - Internal notes tab: distinct `.ap-note-box` style (critical-colour left border) with an
    explicit "Internal — never shown to the student or the company" label.
  - Student feedback tab: new, distinct `.ap-feedback-box` style (info-colour left border), its
    own "Save draft" and a separate "Publish" button — two different actions, per the doc.
    INTERPRETATION / KNOWN GAP, deliberate per the prompt's own Item 2 text ("server's score save
    endpoint is extended in Item 3"): the textarea is wired into the existing save body under a
    `studentFeedback` key (silently ignored by today's server, since it validates only its known
    keys) and "Publish" calls `POST /admin/evaluations/:id/feedback/publish`, which does not exist
    until Item 3. This tab is non-functional until Item 3 lands, immediately next. No test was
    written against the not-yet-built publish route; Item 3 covers the server rule and the
    mandatory publish-visibility test from this prompt's Item 6, point 3.
  - Cross-questions tab: `CrossQuestionsCard` moved here from the left column (not duplicated).
  - History tab: read-only list of `d.scoreHistory` (already returned by the detail route) —
    revision, total, outcome, saved by, saved at. No pagination, per the prompt's MVP scope.
- Status card unchanged, stays below the tabs (it's a key action, not one of the 5 named tabs).
- `.ap-grid-2` already collapses to one column at ≤768px (pre-existing rule); tabs wrap via
  flexbox (`.ap-tabs` pre-existing rule) — no new CSS needed for mobile beyond the two colour
  classes above.

Tests: `server/test/evaluation-student-profile.test.js`, 1/1 — profile fields returned, scoped
by evaluator visibility (hidden from an unassigned evaluator, visible once assigned, visible to
OSF_ADMIN/SUPER_ADMIN regardless, 401 anonymous, 404 unknown application). No UI test was
written (no Playwright in this loop, per the prompt); the only new server-testable rule this
item adds is the student-profile route, which is covered.

Full suite after this item: 220/220 passed, 0 failed, 0 skipped. Both production builds exit 0.

## Item 3 — Server: student-visible feedback with Publish

Server:
- `osf_evaluations` gains `student_feedback` (string), `student_feedback_published` (boolean,
  default false), `student_feedback_published_at`. `osfEvaluationView` (`server/osfScores.js`)
  extended to include `studentFeedback`/`studentFeedbackPublished`/`studentFeedbackPublishedAt` —
  no parallel view function created.
- `PUT /admin/evaluations/:id` (existing save) now accepts an optional `studentFeedback` draft,
  same 5000-character ceiling as internal notes, stored but never shown to the student.
- New `POST /admin/evaluations/:id/feedback/publish`: the only way a student ever sees it. Scoped
  by the same `lockVisibleApplication`/evaluator-visibility rule as every other write in this
  router; open only while `EVALUABLE` (same window as scoring); requires a saved evaluation
  (409 otherwise); audited with `previous_value`/`new_value` publish booleans, never the text
  itself. INTERPRETATION: there is no "unpublish" and no separate draft-vs-live text buffer —
  once published, further saves to `studentFeedback` update what the student sees immediately
  (the document only specifies one text field and explicitly says not to build unpublishing).
- `appendScoreRevision`/`scoreRevisionView` (`server/osfScoreHistory.js`) extended to retain the
  feedback text and its publish state as of each save — never a separate, unretained history.
- New `GET /student/applications/:id/feedback`, scoped to the student's own application
  (404 otherwise, same pattern as the existing cross-questions route); returns
  `{published,feedback,publishedAt}` — `published:false` with `feedback:null`, never a 404, so a
  student can tell "nothing published yet" from an error.
- Grepped every company route and the company client: `student_feedback`/`studentFeedback`
  appears nowhere outside the OSF-only files above.

Client:
- `StudentPages.jsx`: new `StudentFeedback` panel next to `CrossQuestions`, rendered only when
  `published` is true (no "pending" placeholder, since none was asked for).
- Admin `Evaluations.jsx`'s Student feedback tab (built in Item 2) is now fully functional —
  Save draft and Publish both call real routes.

Fixed in passing: `server/test/evaluation-status-order.test.js` constructs
`createOsfEvaluationRouter` directly (a metamorphic test, not via `index.js`) and did not pass
the new `studentAuth`/`student` parameters this item adds, which crashed route registration
("argument handler must be a function"). Added the same kind of stub `studentAuth` it already
used for `adminAuth`, and the real `student` repo it already had in scope.

Tests: `server/test/osf-student-feedback.test.js`, 5/5 — the mandatory "a draft is never visible
before publish, then becomes visible" test, length validation, publish's 409 with nothing saved,
visibility scoping + role denial + audited old/new state, revision history retaining text and
publish state per save with no unpublish route, and no leak into company routes.

Full suite after this item: 225/225 passed, 0 failed, 0 skipped. Both production builds exit 0.

## Item 4 — Cross-questions: edit, extend deadline, mark reviewed, overdue flag

Server (`server/crossQuestions.js`):
- `PUT /admin/evaluations/:id/questions/:round`: edits an open round's questions, reusing the
  existing `questionInput()` validator unchanged. Reuses `openFor()` unchanged for the
  open-round check. Refused (409) once the student has submitted any answer for that round, or
  once it is no longer the open latest round — editing after an answer exists would silently
  invalidate retained work, per the prompt.
- `PUT /admin/evaluations/:id/questions/:round/deadline`: forward-only — rejects a deadline not
  strictly later than the current one (409) and one in the past (400). Allowed even after the
  student has answered (extending gives more time, never invalidates anything).
- `POST /admin/evaluations/:id/questions/:round/reviewed`: one-way `reviewed_at` flag; replaying
  it is a harmless no-op (no duplicate audit row).
- Every edit and deadline extension pushes the pre-edit `{questions, response_deadline,
  edited_by, edited_at}` onto a new `edit_history` array on the round — the original text and
  deadline are never lost, same retention principle as scores.
- `roundView()` (shared by the admin and student reads) now also returns `reviewedAt` and a
  computed `overdue` (latest round, unanswered, unreviewed, deadline passed) — never stored.
- All three new routes use the exact same `osfOnly, adminAuth` guard as the existing create
  route — open to all three admin roles, matching the document's role matrix ("send
  cross-questions" is listed under what an Evaluator can do), scoped by
  `lockVisibleApplication`'s evaluator-visibility rule like every other write in this file.

Fixed in passing: `cross-questioning.test.js` asserted the exact set of keys `roundView` returns;
updated to include `overdue` and `reviewedAt`, the two keys this item intentionally adds.

Client (`client/src/admin/pages/Evaluations.jsx`): the Cross-questions tab's per-round block is
now `CrossQuestionRound` — Edit questions (shown only while still open and unanswered), Extend
deadline, and Mark reviewed actions, plus an Overdue / Reviewed badge next to the round heading.
No new component library; same `Card`/`FormField`/`ErrorSummary`/`SeverityBadge` already used
throughout this file.

Tests: `server/test/cross-questions-admin.test.js`, 7/7 — edit retains prior state and is
audited; edit refused once answered; edit refused once the round or application has moved past
open; deadline extension forward-only and works before and after an answer; mark-reviewed is
one-way with no duplicate audit on replay; overdue computed correctly across all four
conditions; all three routes scoped by evaluator visibility and denied to other roles.

Full suite after this item: 232/232 passed, 0 failed, 0 skipped. Both production builds exit 0.

## Item 5 — Top 10 board: rank, override with reason, confirm-and-forward

Server (`server/shortlist.js`): reused the canonical `ranks()` helper, exposed computed and overridden ranks, and sorted by effective rank; added a visibility-locked, transactional evaluator rank override with required reason and old/new audit. Kept the `OSF_ADMIN`+ shortlist decision guard and composed selected and every remaining open candidate into the existing whole-transaction `decideShortlist` call. The existing `changeApplicationStatus` messages notify shortlisted students that their profile was forwarded and notify all others of their outcome.

Client (`client/src/admin/pages/Evaluations.jsx`): rank, outcome flag, internal note preview, override dialog, preselected top N, bounded swap checkboxes, selected/limit count and Confirm and forward confirmation.

INTERPRETATION: §5's undefined flags and notes reuse the evaluator's existing outcome and internal notes, avoiding a new flags model. The board ranks all candidates visible to the current role; Evaluators remain scoped to assigned or unassigned submissions, and final selection remains OSF Admin+.

Added `server/test/shortlist-rank.test.js` for ranking/ties, override validation/visibility, role guard and complete decideShortlist payload. **Not executed** at user direction. Item 5 code and surrounding status/notification path received static review only. Commit `88420f3e8dbc0a1e1f197ead7615c67f11671856`, pushed to `main`.

## Item 6 — Final review pass across Items 1–5

Re-read all Loop 2 requirements against the progress entries and source diff. Static checks confirmed the rank override write calls `lockVisibleApplication`; shortlist reads retain `applicationVisibility`; confirm writes still go through `decideShortlist` and `changeApplicationStatus`; its notifications are the existing `SHORTLISTED` profile-forward and `NOT_SHORTLISTED` outcome messages. The decision route remains `OSF_ADMIN`/`SUPER_ADMIN` only. Student feedback remains behind the explicit publish flag and student-owned application query; company views were not changed by Item 5. Item 5 does not touch either company rubric/evaluations data source.

As requested, **no tests or builds were run** during Items 5–6. Therefore this is a code review, not a verified green final test/build gate. Full-suite history before this user instruction: Item 4 reported 232 passed, zero skipped; the new Item 5 test is unexecuted. Working tree was clean after the Item 5 commit and push; Item 6 report commit is next.

Loop 3 is now unblocked. Its separate progress file has not yet been created. Loop 3 verification must likewise avoid tests/builds per the user's latest instruction.
