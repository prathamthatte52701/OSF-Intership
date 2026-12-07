# Nine approved bug fixes — recovery state

Starting SHA: `3b20258` (main, clean, identical to origin/main after fetch).
Scope: attached 7 December 2026 nine-issue specification. Preserve current UI, contracts and other contributors' changes. Isolated test databases only; no environment or development-data changes.

## Baseline

- `npm run build`: exit 0, both public/admin builds; `artifacts/nine-baseline-build.log`.
- Full backend: 94 passed, zero failed/skipped, 281650ms; `artifacts/nine-baseline-backend.log`.
- Unfiltered browser: 5 passed, zero failed, 4.7min; `artifacts/nine-baseline-browser.log`. The admin dialog patch landed during this run (not a pristine-HEAD UI baseline); a fresh full run is required and running as `nine-01-browser-suite.log`.
- Existing suite: 94 backend / 5 browser expected from historical reports; actual counts pending.
- Read README, API_CONTRACT, ENDPOINTS, STATE, FINAL_BACKEND_REPORT, UI_STATES_REPORT and portal handoff states. Historical handoffs are stale in places: latest admin already includes closure and Applications UI.
- Explore skill applied; semantic code search returned HTTP 402 twice. Local rg/source reads used.

## Issue tracking

| Issue | Status | Evidence / next action |
| --- | --- | --- |
| 01 closure | DONE | Existing flow worked except failure feedback: ConfirmDialog ignored its error prop. Reproduced missing error, minimal fix in admin/ui/kit.jsx. Focused real Edge test passes table/cards, cancel, invalid/maxlength, double click, reload, metadata, active counts, forbidden statuses and 409 feedback. `nine-01-browser-final.log`; builds pass `nine-01-build.log`; full backend 94/94 zero failed/skipped, 255820ms (`nine-01-backend.log`); fresh unfiltered browser 5/5, 4.3min (`nine-01-browser-suite.log`). Existing admin-controls tests cover roles, wrong-type reasons, all-applicant notifications, audit, transactions, retained submission window and concurrent closure. Commit pending below. |
| 02 pagination | DONE | Reproduced 20 local rows vs required 30 from 151-record fixture (`nine-02-before.log`). Challenge monitor now uses page/limit=30/search/status on existing endpoint, server totals and out-of-range clamp. Real Edge table/cards reach all151 unique rows, search150, combined filters, rapid stale search, later-page closure and clamp, empty/single states pass (`nine-02-browser-final.log`). Focused backend9/9 zero skips (`nine-02-focused.log`); both builds pass (`nine-02-build.log`). Full backend95/95 zero failed/skipped,241025ms; fresh full browser5/5,3.8min (`nine-02-browser-suite.log`). |
| 03 deadlines | DONE | Isolated regression reproduced2 ongoing vs expected1 (`nine-03-before.log`). analytics.js now uses effectiveDeadline and one request time, bulk scoped challenge/company/submission reads, excludes expired/submitted/suspended/unstarted work from ongoing/upcoming, requires real submission for evaluable queue. No API shape change or analytics writes. Focused21/21 (`nine-03-focused.log`), both builds pass (`nine-03-build.log`); full backend/browser and focused real UI running. Pure tests cover before/at/after, shortened caps, extension, missing/invalid dates and inactive states. Fixture initially hit unique challenge/student constraint; fixed with distinct challenges before reproducing real2!=1 defect. |
| 04 offline | TODO | Real Edge reproduction prepared: after two network failures, navigator.onLine=true, no online event, unsaved closure reason retained but offline strip never clears after server recovery (`nine-04-before.log`,12s timeout). Shared http.js lacks probes/manual retry; api.js still uses raw fetch despite importing osfFetch. Prepared focused http.test.mjs outside normal suites; do not claim it passes before implementing recovery. |
| 05 inspection/export | TODO | Applications UI exists; exports are plain anchors without failure/truncation handling. Verify safe projections. |
| 06 session | TODO | Session dialog exists; inspect identity isolation and session-read redirects. |
| 07 policies | TODO | Run original unfiltered browser test; inspect parser if failure reproduced. |
| 08 upload | TODO | Inventory XHR and upload callers, coordinate shared handling. |
| 09 notifications | TODO | Reproduce ordinary edit event identities before changes. |

Issue01 full gates passed. Its browser suite also loaded the related pagination patch during the run, so issue02 still requires a fresh final full browser run. Related01/02 checks overlapped because they share Challenge monitor. Test-harness repairs (not product defects): overlength fill is natively capped by maxlength; verify attribute and backend rejection instead. Closed text locator scoped to cards/table to exclude hidden select option. Pagination traversal waits for actual first-row content rather than reading stale30-row content during loading. No existing assertion changed. Next: commit01 separately, complete02 gates and commit, then03 deadlines.

Issue01 code commit/push verified: `5d0eda89e33ac2c20389dab94b6078fb5d818138`, author prathamthatte52701 <prathamthatte527@gmail.com>, remote main exact match at push. Issue02 full backend completed95 passed, zero failed/skipped,241025ms (`nine-02-backend.log`); unfiltered browser5/5 passed,3.8min. Read-only npm audit exit0, zero vulnerabilities (`artifacts/nine-audit.json`); dependencies unchanged.

Issue02 code commit/push verified: `6e73632fbd8ae5f03453d3a2c0d4a6987e5464dd`, same existing author, remote main exact match. Next: finish03 gates and commit, then reproduce04 server-only offline recovery. No development/production DB changes.

Issue03 UI verification uncovered two actual latest-UI regressions required to display expired history: StudentPages passed legacy `(fetcher, deps)` arguments to shared `(path, fetcher)` hook (crashed My Applications; corrected the three same-signature list callers), and student stateOf spread severity after status label (EXPIRED displayed Important; reordered fields). Actual UI03 now passes counts, deadline list, expired history, Explore, Skills, company evaluation queue with no page errors (`nine-03-browser-final.log`). Existing student logic tests strengthened with exact mapped status labels:7/7 pass (`nine-03-student-logic.log`). First UI run needed >5s for initial DB reads; harness now allows25s (no assertion removed). Prior analytics-only full97/97 and browser5/5 passed but were superseded by these necessary UI fixes. Latest both builds pass (`nine-03-gate-build.log`); final full backend `nine-03-gate-backend.log` session16854 and full browser `nine-03-final-browser-suite.log` session40987 still running. Older backend rerun79920 is also running; record actual outcomes and do not confuse revisions. Review final diff and commit03 only after gates.

Issue03 final gates:97/97 backend,0 failed/skipped,262030ms (nine-03-gate-backend.log); both production builds pass (nine-03-gate-build.log); full browser5/5,4.6min (nine-03-final-browser-suite.log); focused actual UI03 and7 logic checks pass after final label fix. Browser suite saw early HMR of the label fix; focused affected flow ran afterward. Final integrated fresh suite remains required. No existing assertions weakened. Next issue04 implementation; its prepared reproduction is intentionally still failing until recovery is added.
