# Company portal UI ("Console"): state

- Starting commit: `7ffa605` (origin/main). Work happens in git worktree `.worktrees/company-ui` (branch `company-ui`) so the other agents' uncommitted work in the main folder is untouched.
- Order: C0 scan, C1 foundation, C2 Challenges, Applications, Evaluation, Dashboard, Private requests, Not-approved gate, Challenge form, Profile, Notifications, Settings, C3 QA.

## Status
| Item | Status |
|---|---|
| C0 route scan | DONE (below) |
| C0 before screenshots | TODO |
| C1 and later | TODO, **on hold**, see decision |

## Decision (needs owner)
The prompt says to run after the student portal prompt is finished and pushed. At scan time the student agent is still running (`STUDENT_UI_STATE.md`: S1 done, uncommitted edits in the main folder). Redesign has not started. Waiting for the owner to say "start now" or for the student work to be pushed.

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

## To do on scan (before C1)
- List every field, filter, button and API call per page (not yet written out line by line).
- Before screenshots at 1440 for each route, plus one public, admin and student page.
- Check where each private field is rendered (privacy audit baseline).
