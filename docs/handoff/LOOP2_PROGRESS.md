# Loop 2 progress — Admin Panel MVP modules 1–4

| Item | Status |
|---|---|
| 1 — Submissions queue: columns, filters, search, sort, export | DONE |
| 2 — Submission review screen: tabs | DONE |
| 3 — Server: student-visible feedback with Publish | DONE |
| 4 — Cross-questions: edit, extend deadline, mark reviewed, overdue flag | PENDING |
| 5 — Top 10 board: rank, override with reason, confirm-and-forward | PENDING |
| 6 — Final review pass across items 1–5 | PENDING |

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
