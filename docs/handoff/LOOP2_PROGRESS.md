# Loop 2 progress — Admin Panel MVP modules 1–4

| Item | Status |
|---|---|
| 1 — Submissions queue: columns, filters, search, sort, export | DONE |
| 2 — Submission review screen: tabs | PENDING |
| 3 — Server: student-visible feedback with Publish | PENDING |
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

Tests: `server/test/evaluation-queue-filters.test.js`, 4/4 — Submission ID prefix search, date
range incl. rejection of bad/inverted ranges, sort+dir incl. 400 on invalid values, and the
export's Super-Admin-only gate plus row/column-for-column match against the list route under
the same filters.

Full suite after this item: 219/219 passed, 0 failed, 0 skipped. Both production builds
(`npm run build`) exit 0.

Also fixed in passing (environment, not code): an earlier stray background test run had left 33
orphaned `osf_test_*` throwaway databases on the Atlas cluster, hitting its 500-collection cap
and failing an unrelated run. Dropped them; not a code change, noted here only so a future
restart understands why an intermediate run in this session failed.
