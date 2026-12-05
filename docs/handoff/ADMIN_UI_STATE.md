# Admin portal UI: state

- Branch: `admin-ui` (owner order: never push to `main`; merge only when the owner says so)
- Starting commit: `6fb362b`
- Order: A0 scan, A1 foundation, A2 Overview, Company reviews, Audit trail, Challenge monitor, Students, Private requests, Notifications, Settings, A3 QA

## Status

| Item | Status | Commit |
|---|---|---|
| A0 scan | DONE | |
| A1 foundation | TODO | |
| A2 pages | TODO | |
| Applications page | BLOCKED (no backend) | |
| A3 QA + report | TODO | |

## Admin files
- `client/src/workspace/AdminWorkspace.jsx` (imported only by `admin-main.jsx`)
- `client/src/admin/**`
- Shared with other portals, not edited: `workspace/Shell.jsx`, `SharedPages.jsx`, `UI.jsx`, `api.js`, `ui/*`, `*.css`

## Existing features to keep
- Overview: heading "A clear view of OSF.", Review companies, From/To dates, 6 KPIs, company registration and student application trends, recent activity, All notifications. API `GET /admin/dashboard?from&to`.
- Company reviews: search, status filter, pages of 20, Review company. `GET /admin/companies?search&status`.
- Company review: logo, 15 identity fields, duplicate warning, next-status select + reason + confirm, history, resume suspended challenges. `GET /admin/companies/:id`, `GET /admin/challenges`, `POST .../approval {status,reason}`, `POST .../challenges/:id/resume {reason}`.
- Students: email search, status, joined, suspend/reinstate with reason. `GET /admin/students`, `POST /admin/students/:id/status {status,reason}`.
- Challenge monitor: title search, status filter (incl. Active, Expired), domain, deadline, requirements. `GET /admin/challenges`.
- Private requests: company, status, reason, fields, history, ask consent, approve release, decline with reason. `/admin/private-data-requests`.
- Audit trail: action, actor, resource, time, pages of 20. `GET /admin/audit-logs`.
- Notifications: list, mark read, mark all, view update, load more. `/admin/notifications`.
- Settings: change password, sign out all, sessions with revoke. `/admin/auth/*`.

## Waiting on backend (not built, no fake UI)
- `POST /api/admin/challenges/:id/close`
- `GET /api/admin/applications[/:id]`
- `GET /api/admin/export/applications.csv`, `challenges.csv` (no Export buttons anywhere)
- Company name and applications count in `GET /admin/challenges` (name is looked up from `GET /admin/companies`)
- Student name/profile in `GET /admin/students` (only email, status, joined)
- Session "last active" (only created and expiry exist)
- Totals beyond 100 rows: admin lists are capped at 100 by the server

## Audit severity mapping (real action names)
| Action | Level |
|---|---|
| `company.approval` to SUSPENDED | Critical |
| `company.approval` to REJECTED | High warning |
| `company.approval` to APPROVED | Success |
| `company.approval` to PENDING_APPROVAL / MORE_INFORMATION_REQUIRED | Partial warning |
| `company.approval` to UNDER_REVIEW | OK |
| `student.status` SUSPENDED | Critical |
| `student.status` ACTIVE | Success |
| `privacy.deny`, `privacy.declined` | High warning |
| `privacy.withdraw` | Warning |
| `privacy.approved`, `privacy.consented`, `challenge.resume` | Success |
| `admin.password.reset` | High warning |
| `company.registration.update` with major change | Partial warning |
| everything else (`privacy.request`, `privacy.access`, `privacy.awaiting_student`, ...) | OK |

No login, failed sign-in or session actions are written to the audit log today.

## Decisions
- Branch name `admin-ui` (a git branch cannot contain a space).
- Private requests have no "Expired" state; real states are mapped instead.
- Notifications carry no severity, so they get no severity badge.
- Challenge status DRAFT is shown as "Not published" (word rule).
- No trend percentages: the API gives no previous period.
- No axe-core in the repo and no new packages allowed: automated axe scan is not run.

## Next step
Take before screenshots with `docs/handoff/admin-ui/shots.mjs`, then build `client/src/admin/ui`.
