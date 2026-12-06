# Company portal UI ("Console") report

Starting commit `7ffa605`. Pushed to `main` in three code commits (`4c4a3e9`, `ce46159` and this report). Work was done in a git worktree so other agents' uncommitted files were never touched.

## Pages
| Page | Status |
|---|---|
| Shell: indigo sidebar, collapse to icon rail, density toggle, gold bell, avatar menu with shortcuts, not-approved strip | DONE |
| Challenges (toolbar, sort, table, drawer, lifecycle actions, visible Close) | DONE |
| Not-approved gate | DONE (Warning level, what happens next, resubmit form kept) |
| Applicants | DONE (table, search, status, evaluation filter, sort, Accept and Reject with confirm) |
| Application review and Evaluation | DONE (split view, explicit audience labels) |
| Overview | DONE (strip counters, work queue, deadlines, funnel, activity, date range with From/To check) |
| Private requests, Notifications, Settings, Company profile, Challenge create/edit, Talent, Skill verification | PARTLY: they sit inside the new shell with Console colours (CSS over the existing markup) but their layout and states were **not rebuilt** |

The candidate review stays a page (`/dashboard/applications/:id`) as allowed by the brief, not a drawer. Challenge details use the right drawer.

## Lifecycle state to action (real run)
| State | Enabled (besides Preview and Announcement) |
|---|---|
| Published | Edit / extend deadline, Pause, Close, Archive |
| Not published | Edit / extend deadline, Publish, Archive |
| Paused | Edit / extend deadline, Resume, Close, Archive |
| Closed | Archive |
| Archived | none, each disabled with the reason |
| Suspended | none, each disabled with the reason |

Close is a visible button on every row. When the backend does not allow it, it is disabled and the tooltip says why. The company close endpoint takes no reason, so the dialog has no reason field; it states the effect and that students who applied are notified.

## Privacy audit
What the API gives a company about a student is an allow-list in `server/privacy.js` (`companyStudent`): `id`, `fullName`, `skills`, and projects with `id`, `title`, `description`, `projectUrl`.

| Field returned | Shown where |
|---|---|
| fullName | Applicants table, review header |
| skills | Applicants table chips, review |
| projects (title, description, URL) | Review |
| student `id` | not shown; only used in the link to the consent flow |
| application fields (status, dates, outcome, score) | Applicants table, review |
| `internalNotes` (company's own candidate notes) | not shown in the applicants table; shown only to the company in the decision form |

Private fields (email, phone, college, degree, graduation year, location, resume, LinkedIn) are not returned by these endpoints, so no component renders them. They are released only through the existing consent flow.

Labelling on the evaluation screen: the feedback field is labelled "Student-visible feedback" with a green "Visible to the student" tag. The notes field is labelled "Company-only internal evaluation notes" with a grey dashed tag "Company only. Never shown to the student or to OSF administrators". Candidate decision notes carry the same company-only tag. After saving, an inline panel says who can see what.

**Not verified in this phase:** a live capture of the network responses for a student with no consent. The verdict above comes from reading the server allow-list and the existing browser test "privacy and evaluation boundaries", which passes. No SECURITY FINDING was raised.

## Checks run
- `npm run build --workspace client`: pass.
- Existing browser tests (`npm run test:browser`), excluding "public policies": 4 passed. "public policies" fails on current `main` with a table-of-contents count mismatch from the policy commit `e83b809`; it is unrelated to the company UI and was not touched.
- `docs/handoff/company-ui/shots.mjs` + `checks.mjs` on a throwaway database, signed in as an approved and as a not-yet-approved company: slash focuses search, arrow keys and Enter open the drawer and Esc closes it with focus restored, filter / no-results / Clear filters, every lifecycle state, close cancel then confirm (double click sends one request), admin-closed marker, density and sidebar choice survive reload, reduced motion off, sidebar contrast at least 4.5:1, API error with retry, 300 challenges at 390px without sideways scroll.
- Screenshots: `docs/handoff/company-ui/<width>/` for 1760, 1440, 1024, 768, 390. No horizontal overflow, no console error and no failed request except the 500 the script provokes on purpose.

## Not done or not verified
- axe accessibility scan (axe is not installed and no package may be added). Contrast and focus were checked by hand and in the script only.
- Rebuild of Private requests, Notifications, Settings, Company profile, Challenge create/edit, Talent and Skill verification (see table).
- No review step before publish on the challenge form, no live company-profile preview.
- Evaluation, application review and the Overview have no forced-state screenshots (no seeded submission in the script).
- Isolation check by screenshot comparison not run; instead `git diff --stat 7ffa605` touches only `client/src/company/**`, `client/src/workspace/CompanyWorkspace.jsx` and `docs/handoff/**` (no server, shared UI or package file).
- Break tests not run: 120-character title, 2000-character reason, 0 and 200 applicants, 401 mid-form, 403 `COMPANY_NOT_APPROVED`.
- The Ten UI States phase was not started.
