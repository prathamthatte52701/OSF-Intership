# Company portal UI ("Console"): state

- Starting commit: `7ffa605` (origin/main). Work happens in git worktree `.worktrees/company-ui` (branch `company-ui`) so the other agents' uncommitted work in the main folder is untouched.
- Order: C0 scan, C1 foundation, C2 Challenges, Applications, Evaluation, Dashboard, Private requests, Not-approved gate, Challenge form, Profile, Notifications, Settings, C3 QA.

## Status
| Item | Status |
|---|---|
| C0 route scan | DONE |
| C1 foundation (tokens, shell, primitives) | DONE |
| C2 Challenges (lifecycle actions, drawer, close visible) | DONE |
| C2 Not-approved gate | DONE |
| C2 Applications, Evaluation, Dashboard, Private requests, Challenge form, Profile, Notifications, Settings | TODO. They already render inside the new shell with Console colours (CSS over the old markup) but are not rebuilt |
| C3 QA: widths, privacy audit, report | DONE (gaps listed in COMPANY_UI_REPORT.md) |

## Decisions
- Owner said "start now" while the student UI agent was still running. Work is in worktree `.worktrees/company-ui`; only company files are touched.
- New files: `company/CompanyShell.jsx`, `company/console.css`, `company/ui/*`, `company/pages/*`. Severity colours are copied into `company/ui/severity.js` (admin code is blocked from the public build).
- Actions menu is a native `details/summary` with plain buttons, because the existing browser tests click `summary` then a button named exactly "Announcement" and a dialog button "Confirm".
- The existing text "Closed by OSF administration: <reason>" is kept as one text node (a test asserts it).
- Company close has no reason field in the backend, so the dialog has none; it states the effect and that students who applied are notified.
- Test "public policies" fails on current main (policy table of contents count). It is unrelated to this work (Codex policy commit e83b809); the other 4 browser tests pass.

## Lifecycle state to action (real run, `docs/handoff/company-ui/shots.mjs`)
| State | Enabled actions (besides Preview and Announcement) |
|---|---|
| Published | Edit / extend deadline, Pause, Close, Archive |
| Not published | Edit / extend deadline, Publish, Archive |
| Paused | Edit / extend deadline, Resume, Close, Archive |
| Closed | Archive |
| Archived | none (disabled with reason) |
| Suspended | none (disabled with reason) |

Close is a visible button on every row; when not allowed it is disabled with the reason as tooltip.

## Live company stack (what `/dashboard/*` really renders)
`client/src/main.jsx` renders `workspace/CompanyWorkspace.jsx` for `/dashboard*`. The older `company/CompanyPortal.jsx` is imported by `main.jsx` but is not the dashboard path any more. Shared with the student portal (must not be edited): `workspace/Shell.jsx`, `workspace/UI.jsx`, `workspace/SharedPages.jsx`, `workspace/api.js`, `ui/*`, `ui/portal.css`.

## Routes (from `CompanyWorkspace.jsx`)
| Route | Component | Notes |
|---|---|---|
| `/dashboard`, `/overview`, `/activity` | `Dashboard role=company` (SharedPages) | shared with admin/student; needs a company-only copy |
| `/dashboard/challenges` | `ChallengeList` (CompanyChallenges.jsx) | lifecycle actions live here |
| `/dashboard/challenges/new`, `/:id/edit`, `/:id/preview` | `ChallengeEditor` | |
| `/dashboard/challenges/:id/applicants` | `ApplicantList` | |
| `/dashboard/applications/:id` | `ApplicationReview` | evaluation, decision, privacy boundary |
| `/dashboard/privacy[/requests/:id|/:studentId]` | `PrivacyCenter role=company` (SharedPages) | shared; needs a company-only copy |
| `/dashboard/talent`, `/students/:id` | `TalentPage`, `TalentProfile` | public profile only |
| `/dashboard/skills`, `/new`, `/:id/edit`, `/:id/attempts[/:attemptId]` | company/Skill*, Assessment* | |
| `/dashboard/company` | `CompanyProfileEditor` | |
| `/dashboard/settings`, `/account` | `AccountSettings role=company` (SharedPages) | shared |
| `/dashboard/notifications` | `Notifications role=company` (SharedPages) | shared |
| `/dashboard/approval` and every guarded route when not approved | `ApprovalStatus` | the not-approved gate |

Backend lifecycle routes (ENDPOINTS.md): create, edit, publish, close, extend-deadline, assessments publish/close, evaluation save/publish, decision.

## Next step
Rebuild Applications list + candidate view, Evaluation (private notes vs published feedback labelling), company Dashboard, then the remaining pages; then QA at 1760/1440/1024/768/390, axe, privacy audit, report.
