# Ten UI states: report

Starting commit `71be0e4`. Matrix: `UI_STATE_MATRIX.md`. State file: `UI_STATES_STATE.md`.

## What was built
Shared system in `client/src/ui/states/`, themed only through each portal's CSS variables (no colour hardcoded in components; the severity palette is the one shared set):
- `http.js`: the one fetch layer for all four API modules (`api.js`, `workspace/api.js`, `studentApi.js`, `companyApi.js`). 30s hard timeout, writes refused while offline, network monitor (browser offline events plus repeated network failures), session-ended event.
- `errors.js`: one mapper from API error to state (code first, HTTP status as fallback).
- `useRequest.js`: loading, skeleton gate (appears after 150ms, stays at least 300ms, never for a quick reply), "Still loading…" at 2.5s, stalled state with Retry and Cancel at 8s, silent refresh, automatic re-run after reconnect and after sign-in. `useResource` now uses it, so every page inherits it.
- Components: `StateEmpty`, `StateNoResults` (names the active filters, Clear search and Clear filters), `StateError` (copyable request id), `StatePermissionDenied`, `StateSlow`, `Skeleton*`, `Region`, `FormField` (blur validation, counter, aria, server `fields`), `ErrorSummary`, `SuccessPanel`, `SuccessScreen`, `RouteErrorBoundary`, toasts, offline strip, `SessionExpiredDialog`.
- `useAction` (shared): a ref guard makes a double submit send one request; a 429 keeps the action disabled, counts down from `retryAfterSeconds` and frees itself.
- Admin and company kits now re-export the shared Region, Empty, No results and Toast; the old per-portal versions were deleted.

## Error code mapping (implemented)
| code | State |
|---|---|
| VALIDATION_FAILED | form validation (fields onto inputs) |
| UNAUTHENTICATED | redirect when never signed in; sign-in dialog when a session existed |
| SESSION_EXPIRED | sign-in dialog over the page |
| PERMISSION_DENIED, NOT_FOUND | one identical "We could not open this" |
| COMPANY_NOT_APPROVED | Warning-level gate |
| ORIGIN_NOT_ALLOWED | "This page needs a refresh", with Reload |
| CONFLICT | "This changed while you were working" |
| TOO_LARGE | validation on the field |
| RATE_LIMITED | countdown, then the button frees itself |
| SERVER_ERROR | error with copyable request id |
| (network, timeout, offline) | offline strip or error state |

The server already sends `code` on every error (`server/errors.js`), so the HTTP-status fallback is only used for network failures. No endpoint was found without a `code`.

## Wired where
- Admin: all 8 pages (loading, error, empty, no results, toasts, boundary, session dialog, offline strip). Reason fields in student suspend, private-request decline and challenge resume use `FormField` with counter and inline errors.
- Company: Challenges, Applicants, Overview, approval gate, Evaluation and the shell. Shared pages (Private requests, Notifications, Settings) get the new loading, error and session states through `Resource` and `useResource`.
- Student: the provider and fetch layer apply (offline strip, session dialog, timeout, rate-limit countdown, double-submit guard). Student page components were **not** edited, because the student agent is still rebuilding them.
- Auth forms: they go through the new fetch layer (timeout, offline, error metadata) but their markup was not changed, so they do not yet use `FormField` or `ErrorSummary`.

## Forced-state checks (real run, throwaway database)
`docs/handoff/ui-states/run.mjs`: **19 checks, all passed.**
Admin: empty, skeleton (shown at 1.2s delay, not shown for a 60ms reply), 500 with request id and retry, no results naming the filter, 403 and 404 identical, slow 3s and 9s with Retry and Cancel, offline (one strip, typed text kept, reconnect refresh), validation (inline error, focus, aria-invalid, counter, server `fields`), success toast with exactly one request on a double click, rate limit (countdown then re-enable, two requests in total), **session expired mid-submit** (modal, typed text kept, same URL, mutation not retried), render crash caught with the sidebar still visible, reduced motion turns the shimmer off.
Company: empty, no results, COMPANY_NOT_APPROVED, skeleton and slow, 500, offline (one strip), session expired on a read then sign in, close challenge success with one request on a double click.
Screenshots: `docs/handoff/ui-states/admin/<state>/` and `docs/handoff/ui-states/company/<state>/`.
Regression: existing browser tests, 4 passed (excluding "public policies", which fails on `main` for an unrelated policy-page reason).
Both client builds pass. `git diff --stat` shows no `server/` and no `package.json` change.

## Findings
- Permission denied and not found: the API answers 403 and 404 differently, but the UI shows identical words, so the UI never confirms that another account's record exists.
- `COMPANY_NOT_APPROVED` and the session errors come back with `code`; the company approval page used to redirect to `/login` on any 401, which would have thrown the user out of the page. Fixed: it now redirects only when the user was never signed in.
- The 401 sign-in dialog needs the login endpoint of each portal (`/admin/auth/login`, `/auth/login`, `/student/auth/login`); the student variant was not exercised in a browser here.

## Not built or not done
- Offline write queue: deliberately not built (out of scope and risky).
- Undo: not offered anywhere, because no endpoint supports it.
- The dev-only gallery route and an axe scan were not built (axe is not installed and no package may be added).
- Not yet moved to the shared set: student pages, public/auth form markup, Challenge create/edit form, Company profile, Talent, Skill verification, Private requests, Notifications and Settings layouts.
- Double-submit was verified on the buttons above, not on every submit button in the product.
- Tests for the student portal were not run for the new states.
