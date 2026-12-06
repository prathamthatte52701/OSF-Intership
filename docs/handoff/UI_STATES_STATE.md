# Ten UI states: state

- Starting commit: `71be0e4` (origin/main). Work in git worktree `.worktrees/company-ui` (branch `company-ui`), pushed to `main` with fast-forward only.
- Owner order: "start now, finish everything, do not stop". The prompt wants this phase last; the student portal agent is still rebuilding pages in `client/src/student/`, so student files are not edited here.

| Item | Status |
|---|---|
| T0 state matrix (`UI_STATE_MATRIX.md`) | DONE |
| Core library `client/src/ui/states/` | DONE |
| `api.js`, `useAction` hardening (timeout, code mapping, double submit, 401 event) | DONE |
| Providers at the app roots (offline strip, session dialog, toasts, error boundary) | DONE |
| Admin and company use the shared set | DONE |
| Student pages wiring | DEFERRED (student agent still editing); providers still cover it |
| Remaining company pages | TODO |
| Forced-state tests and screenshots | DONE (19 passed) |
| Report | DONE (`UI_STATES_REPORT.md`) |

## Decisions
- Server already sends `code`, `next`, `fields`, `retryAfterSeconds`, `requestId` on errors (`server/errors.js`), and `SESSION_EXPIRED` vs `UNAUTHENTICATED` by cookie presence. No fallback to HTTP status is needed except for network failures.
- Theming: state components read `--st-accent`, `--st-border`, `--st-text`, `--st-muted`, `--st-surface` with fallbacks to each portal's own variables, so no colour is hardcoded.
- No offline write queue (out of scope, risky). No fake undo.

## Next step
Move student pages, auth form markup and the remaining company pages to the shared set once the student agent has finished.
