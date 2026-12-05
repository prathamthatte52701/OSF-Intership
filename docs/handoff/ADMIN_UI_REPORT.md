# Admin portal UI report

Branch `admin-ui`, start commit `6fb362b`. Not merged and not pushed to `main` (owner will decide).

## Pages
| Page | Status |
|---|---|
| Shell (sidebar, top bar, avatar menu, gold bell) | DONE |
| Overview, Company reviews and review page, Audit trail, Challenge monitor, Students, Private requests, Notifications, Settings & sessions | DONE |
| Applications | BLOCKED: no backend endpoint, no sidebar item |

New code is in `client/src/admin/`. `client/src/workspace/AdminWorkspace.jsx` is now only the router. No server, shared UI or package file changed.

Severity mapping table, decisions and "Waiting on backend": see `ADMIN_UI_STATE.md`.
Screenshots: `admin-ui/1440`, `1024`, `768`, `390`; other portals in `admin-ui/other`.

## Checks that were run
- `npm run build:admin` and `npm run build` (client): pass.
- Existing Playwright tests: 5 passed (5.0m).
- `docs/handoff/admin-ui/shots.mjs` on a throwaway database: 16 interaction and break checks passed; no horizontal overflow; the only logged error is the expected 401 after the forced session expiry.

## Not done or not verified
- Screenshots were taken before the last small change (card badge width, mobile menu breakpoint 849px, test hook classes).
- No automated axe scan (not installed, no new packages allowed). Only severity colour contrast and focus rings were checked.
- Public, company and student pages: no shared file changed; before and after screenshots were not compared pixel by pixel.
- Server tests not run (no server file changed on this branch). The server has no build step.
- Not exercised: 0 rows and 1 row on every page, double click on every destructive button.
- Admin sign-in page was not redesigned.
- One code commit for all pages instead of one per page (the shared router changes together).
- A throwaway `osf_test_*` database may remain from one run of the check script that crashed.
