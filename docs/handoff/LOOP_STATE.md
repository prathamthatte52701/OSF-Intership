# Backend brief autonomous loop — 6 December 2026

## Resumed after admin UI merge

User resumed. Admin UI merge 1eadfeb8cd8be43cd12ae152a7984f99dbf30279 is on main and origin/main; preserve all incoming UI work. Item 5 verifier-spy test failed as expected: unknown company performed zero checks rather than one. Repeated before audit after resume still reports one critical cross-spawn finding. Dry-run changes only cross-spawn 7.0.6 to 7.1.2, same major, no additions/removals.

Starting commit: 6fb362bb1b3d5e8e52678886ade0aee82237d77c. Branch main; existing identity/remotes preserved; starting working tree clean.

Order: **4, 5, 2, 3, 1, 6**. Source of truth: complete pasted work brief supplied with the master loop. Treat its text as the referenced PDF content. Block B is the coding instruction; Block A describes a separate reviewer and does not replace execution. The master prompt's explicit final commit rule overrides the brief's single-commit wording: per-item logical code commit + state commit; Item 4 has per-pass commits then a state commit. No environment/deployment/SMTP/cookie-flag/limiter-store changes, dependency additions, UI redesign or development-data edits.

| Item | Status | Commits |
| --- | --- | --- |
| 4 Cleanup | DONE (passes 1–3) | f9bba74056af9de38708ab481f98558dd5afe44a; 60d0ac0c8c7d9472d4978fc61d070f2e9177638c; 399968493e70d672271a49d068aecfbf1b2b4766 |
| 5 Timing/audit | DONE | caace52108f9d8a72280030d90df1fa0a7c6d550 |
| 2 Error format | DONE | ffc8c4f3e135742009aa9b296a554c2f2a5e88b3 |
| 3 Late-start consent | DONE | 3ed436ddbb8bff215bacc0d77df0196e14a54667 |
| 1 Admin controls | DONE | 2c6991a8249a2326f734df50bb55dba44ee1b124 |
| 6 Policies | TODO | — |

## Item 4 READ / planned passes

Expected files: server/platform.js; client/src/useScrollReveal.js; client/src/company/CompanyStudentProfilePage.jsx; repository/helper modules only where whole-project/test searches prove no use; handoff endpoint/contract/state documentation. Never remove a repository method exercised by tests. No styles/landing edits.

Required proof/tests before coding: baseline both builds + full backend count; confirm workflow router precedes platform; call each of seven live paths and observe workflow behavior; preserve sole live GET company/challenges. Three to four scan passes: pass 1 shadowed route bodies; pass 2 remaining dead helpers/files/contact branch/exports; pass 3 whole-project verification, stop if empty. After each pass both builds + full backend must pass with the baseline count unchanged. Every deleted symbol/file/route must have search evidence recorded. Do not create an empty code commit for a pass with no changes.

Baseline commands: npm run build; node --test --test-concurrency=3 --test-timeout=180000 server/test/*.test.js. Baseline both builds PASS (loop-baseline-build.log); full backend 67 passed, 0 failed/skipped, 285.13s (loop-baseline-backend.log). Seven live workflow route calls passed (loop-item4-proof-baseline.log).

## Decisions

- Preserve newer UI commits at/through the starting commit. Only Item 6's specified legal-page layout and Item 2's nonvisual API error properties may change client behavior beyond dead-code removal.
- Read-only admin data exposes only student ID/name, published evaluation data and safe submission metadata; no company private notes or student private fields.
- Never send real email; owner performs the final SMTP check. Existing tests use their established test sender and isolated MongoDB.
- External ChatGPT/Claude/owner review steps are not self-certified by this coding run.

## Exact next step

Pass 1 code commit f9bba74056af9de38708ab481f98558dd5afe44a pushed/remote verified. Both builds PASS; 67 backend passed, 0 failed/skipped, 283.19s; seven live route proofs PASS. Commit/push pass 1, record its hash, then implement pass 2 verified unused helpers/exports/hook/contact branch. Pass 3 will finish required explanatory comments and whole-project scan; all passes rerun both builds and full suite at count 67. No test changed. Repair failures up to three attempts per failure; record/block rather than weaken tests or silently skip.


Pass 2 READ/TEST LIST/IMPLEMENT: remove only declaration-only platform helpers toIsoDate/assertApplicationDeadline/validateChallenge, studentContactEmail method, unused hook, local-only export keywords, and unreachable contact branch. Searches are in ITEM4_CLEANUP_PROOF.md. Retain all test-used functions. Run both builds, seven live-path proof, full suite; require baseline 67 with no changes to tests. Pass 3 is required comments/final whole-project scan.

Pass 2 VERIFIED: both builds PASS; seven live-path proofs PASS; full backend 67 passed, 0 failed/skipped, 264.97s (loop-item4-pass2-backend.log), same as baseline. No test changed. Commit/push this pass, then pass 3 required comments + final usage scan. Whole-project export scan also found four local-only exports for pass 3 review: createFailedLoginLimiter, COUNTS, profileReady and CompanyProfileEditor; retain their local functions/data, remove only unconsumed export keywords if confirmed.

Pass 2 commit 60d0ac0c8c7d9472d4978fc61d070f2e9177638c pushed/remote verified. Pass 3 READ/test list: whole-project rg-backed symbol scan confirmed four additional local-only exports (createFailedLoginLimiter, COUNTS, profileReady, CompanyProfileEditor) and declaration-only EmptyModule/its exclusive Clock3 icon. Remove only those unused exports/component/data entry; add requested deadline-purpose and safe-profile comments. No styles, landing, API output or tests change. Then both builds, all seven live workflow path proofs, full backend at unchanged 67; scan again and stop when no further high-confidence dead declarations remain.

Pass 3 VERIFIED: both builds PASS, seven workflow route calls PASS, 67 backend passed/0 failed/skipped (284.87s), unchanged baseline. Final no-outside-reference named-export scan clean outside excluded landing/tests. Self-verification bullets complete in ITEM4_CLEANUP_PROOF.md. Commit/push pass 3, then the required Item 4 DONE state commit.

ITEM 4 DONE: all three code passes pushed and remote hashes verified; baseline and every pass remained 67/67, zero failed/skipped. Both builds and seven live path proofs passed each time. Next exact step: run npm audit immediately before Item 5, record raw output/counts in this state, write its required test list, add and run failing stubbed-verifier tests, then implement fixed dummy Argon2id verification shared by all three login routes. No other item started yet.


## Item 5 READ / tests first / audit before

Item 4 state commit fce1dcd10aff9351deabe78d04d475af206e5104 pushed/verified. Immediately-before audit: npm audit --json, exit 1, vulnerabilities: {"info": 0, "low": 0, "moderate": 0, "high": 0, "critical": 1, "total": 1}. Full raw output follows (also artifacts/item5-audit-before.json). No fix has run yet.

```json
{"auditReportVersion": 2, "vulnerabilities": {"cross-spawn": {"name": "cross-spawn", "severity": "critical", "isDirect": false, "via": [{"source": 1250823, "name": "cross-spawn", "dependency": "cross-spawn", "title": "cross-spawn: Command injection on Windows when spawning batch files", "url": "https://github.com/advisories/GHSA-ghv9-86vm-4v8m", "severity": "critical", "cwe": ["CWE-78"], "cvss": {"score": 0, "vectorString": null}, "range": ">=7.0.0 <7.1.0"}, {"source": 1251546, "name": "cross-spawn", "dependency": "cross-spawn", "title": "cross-spawn: Argument injection on Windows via backslashes before a double quote", "url": "https://github.com/advisories/GHSA-m6qr-m48x-3xhh", "severity": "high", "cwe": ["CWE-88"], "cvss": {"score": 0, "vectorString": null}, "range": ">=7.0.4 <7.1.0"}, {"source": 1251581, "name": "cross-spawn", "dependency": "cross-spawn", "title": "cross-spawn: Command injection on Windows when the command is not a plain program name or path", "url": "https://github.com/advisories/GHSA-w3gc-668g-rf8f", "severity": "high", "cwe": ["CWE-78"], "cvss": {"score": 8.1, "vectorString": "CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H"}, "range": ">=7.0.0 <7.1.1"}], "effects": [], "range": "7.0.0 - 7.1.0", "nodes": ["node_modules/cross-spawn"], "fixAvailable": true}}, "metadata": {"vulnerabilities": {"info": 0, "low": 0, "moderate": 0, "high": 0, "critical": 1, "total": 1}, "dependencies": {"prod": 149, "dev": 4, "optional": 27, "peer": 0, "peerOptional": 0, "total": 179}}}
```

Expected files: security.js and three live login routes; focused verifier-spy tests; package-lock only if non-major npm audit fix is possible; no new dependency. Required tests: unknown and wrong-password requests each perform one verification and return identical role-specific status/message; disabled/unverified paths also verify; limiter/messages unchanged; Argon2 hashes/verification still work. Both builds -> item tests -> full backend, then bullet self-check and break cases, audit after. Plan/default: use one startup-created dummy Argon2id hash via the same hashPassword cost settings and one shared login verifier.


Item 5 implementation/self-check: DONE security.js verifyLoginPassword uses one startup Argon2id hash via hashPassword; DONE index/platform/governance login routes always call it once after limiter; DONE ineligible requests remain 401 and cannot authenticate even if a stub accepts the dummy; DONE existing messages/catches/limiter unchanged; DONE audit fix changed only cross-spawn 7.0.6 -> 7.1.2 in lockfile, no new dependency. Audit after fix: zero vulnerabilities, raw artifacts/item5-audit-after.json. Tests changed: one new verifier-spy test in login-reliability.test.js; no existing test weakened. First green run exposed an invalid test mock-original API; repaired the test by saving the original verifier before mocking, focused spy then passed 1/1. Empty/non-string passwords and bogus accounts checked. Fresh full ordered validation now running; exact next step inspect loop-item5-build/focused/backend logs, record counts, audit again immediately after Item 5, then code and state commits/push.

Item 5 decision: company approval/suspension is deliberately not a credential eligibility check: those companies must still sign in to see their approval status. Company eligibility uses verified email/completed password setup; student eligibility uses ACTIVE plus verified email; admin lookup uses ACTIVE. No elapsed-time threshold is asserted (network noise); the verifier spy proves equal expensive work exactly once. Login tests also preserve malformed-hash safe warning and successful real Argon2 session creation/rotation.

Item 5 VERIFIED: public/admin builds PASS; focused login 10 passed, 0 failed/skipped (43.51s); full backend 68 passed, 0 failed/skipped (413.45s), one test added to baseline 67. Immediately-after final audit raw:
```json
{
  "auditReportVersion": 2,
  "vulnerabilities": {},
  "metadata": {
    "vulnerabilities": {
      "info": 0,
      "low": 0,
      "moderate": 0,
      "high": 0,
      "critical": 0,
      "total": 0
    },
    "dependencies": {
      "prod": 149,
      "dev": 4,
      "optional": 27,
      "peer": 0,
      "peerOptional": 0,
      "total": 179
    }
  }
}

```
Next: code commit then state commit, normal push/author/remote verification; only then Item 2.

ITEM 5 DONE: code caace52108f9d8a72280030d90df1fa0a7c6d550, existing author verified. Both production builds, focused 10/10 and full 68/68 passed; before audit critical1/total1, after audit all0. Required state commit follows, push both normally and verify remote before starting Item 2. Next exact step Item 2 READ: inspect InputError, all guards, direct JSON errors, final handler and client API helpers; record required tests and add failing real-route tests.

## Item 2 READ / tests first
Item 5 code/state commits caace52/977855e pushed and exact remote hash/author verified; clean tree. Expected files: validation.js InputError options; shared error formatter/JSON middleware installed before body parser; index.js final handler/company guards; platform.js student guard; governance.js admin guard; sessions.js origin code only (no cookie flags); client api/workspace/student error metadata; endpoint docs; new real-route error-format tests and existing whole-body equality expectations only. Test list: every table code on a real route, validation fields, missing vs expired for each role, all restricted company routes for every non-approved state, injected500 requestId/log match/no internal leak, existing tests. Decisions: legacy cross-field validation uses fields._form where no single input is known; role-specific cookie presence determines session expiry (including malformed/empty cookie); failed credential responses keep existing401 message with UNAUTHENTICATED. Direct response JSON errors must also receive metadata so rate-limit/upload callbacks cannot bypass the format. No visual change, dependency addition, limiter store or cookie-flag change. Next: add failing tests before production implementation.


Item 2 tests-first proof: error-format.test.js real validation and injected500 tests failed for absent codes, company-route test failed for absent COMPANY_NOT_APPROVED. Initial fixture needed unique company email before that third intended failure could be observed; fixture corrected and red rerun confirmed. Implementation: InputError options + errors.js central JSON normalization before body parser; explicit role-cookie session guards; origin code only; approval state named; generic unexpected500 requestId logged once; all three fetch helpers and binary upload expose metadata. Existing changed test: login-reliability "argon2 verify errors" whole-body expectation now includes code/next; no removed assertion. Approval coverage is split into one test per state to keep each within the prescribed 180s per-test limit while checking every route declaration sharing the live guard. No coverage removed. Fresh ordered builds/focused run in progress.

Item 2 self-verification: DONE InputError optional code/next/fields retains status/message; DONE final handler preserves only controlled client messages and hides unknown failures; DONE errors.js adds codes/next to final-handler and direct JSON errors, includes fields only400/retry only429/requestId only5xx; DONE each role guard classifies missing vs present stale cookie; DONE requireApproved names actual state and next; DONE origin code without changing cookie/limiter storage; DONE shared client metadata with no visuals. Initial 3-test focused run passed 3/3 (134.84s), including 43 restricted routes across five states and traceable500. Final coverage was subsequently split per state plus client-helper test; rerunning both builds/final focused before full suite. The per-state split changes reporting granularity only, not the 215 guarded-route checks. Applicable break cases: malformed/empty/revoked cookies for all roles, disabled student, cross-origin write, missing record, archived-state conflict, oversized body, repeated failures/429, unknown500 injection. No internal sentinel appears in response. Remaining exact step: final focused 8/8 -> full backend -> docs STATE -> staged review -> Item2 code/state commits and push.

Item 2 latest ordered verification: both production builds PASS (loop-item2-build.log); final focused 8 passed, 0 failed/skipped (136.66s), 43 operational route declarations x 5 states = 215 blocked-route checks. Full backend started (loop-item2-backend.log). No code changed after this build/focused run. Next exact step inspect full output, fix any regression and repeat required validation if code changes; otherwise update STATE and commit/push Item 2 code/state.

Item 2 full run interrupted late by MongoNetworkError / MongoServerSelectionError: six V2 integration checks and teardown failed after earlier checks passed. NOT passing evidence. Independent Mongo ping immediately recovered without config/code changes. Command host then reset sessions (first shell failed Windows initialization; fresh shell works). No processes were deliberately killed. Exact next step repeat full backend unchanged (repair attempt1) after connectivity recovery; preserve first failed log. No tests weakened.

Item 2 VERIFIED: both builds PASS; focused8/8 (136.66s); full retry1 76 passed,0failed/0skipped (350.44s), after transient network-outage failed run. Existing author/main/remotes preserved; fetch shows0/0. Self-check and staged diff reviewed: no credentials, unrelated changes, cookie flags, limiter storage, new dependencies or visual changes. Next code commit then state commit/push; Item3 thereafter.

ITEM 2 DONE: code ffc8c4f3e135742009aa9b296a554c2f2a5e88b3, author verified; required state commit and normal push follows. Next Item3 READ/tests-first, live start handler and workflow transaction only, explicit shortened-window confirmation/minimum1h; no DONE item repeated.

## Item 3 READ / tests first
Item2 code/state ffc8c4f/49db811 pushed and author/exact remote verified; clean tree. Files expected: workflowRules.js start-window calculation (keep distinct effectiveDeadline), repositories/mongo/workflow.js transaction, workflow.js live start DTO/body flag, student start UI/API and existing Confirm only if needed for explicit acknowledgement; API metadata helper for new controlled fields; focused tests/required old behavior expectations; endpoint docs. Required tests: full window false; shortened/no flag confirmation409 with numbers and unchanged application; explicit true capped start; under1h refusal; expired existing409; concurrent starts only1. Break tests wrong roles/ownership, false/string flag, repeated starts, exactly1h boundary, malformed deadline. Existing Bug02 and browser shortened-window expectations must change because Item3 explicitly changes behavior. Both builds -> focused -> full backend -> real browser suite; self-check/commit/push code and state. No redesign/dependencies. Next add failing tests.

Item3 red proof: 7 focused tests ran, 3 passed/4 failed for the required missing behaviors (normal/confirmed metadata, no-flag silently starting, under1h silently starting). Implementation/self-check DONE: workflow transaction recalculates window and checks minimum/literal flag before update; aborted offer rolls back challenge/company revision writes; metadata only on start DTO; normal start false, shortened extra days/hours; full effective deadline views unchanged; role/ownership/concurrency enforced. UI uses actual server offer and separate checkbox; no automatic acceptance/retry or style change. Focused first green7/7 (37.19s), both builds passed. Browser test fifth extended with under1h disabled/direct refusal plus server-offer checkbox flow; existing Bug02 now uses4h with an initial confirmation409 then explicittrue, preserving submission/evaluation assertions. These existing expectations change only for Item3 behavior. Next ordered final validation after last test edit: builds -> focused -> full backend -> browser suite; do not commit before all pass.

Item3 final ordered builds PASS; focused7/7 (46.04s); full backend83/83,0failed/skipped (431.61s). Browser suite now running, registration/admin approval/challenge creation already progressed successfully. No source/test edits after this validation began. Staged code/docs diff reviewed, no secret or unrelated changes. Exact next step browser result, fix/retest if necessary; if5/5pass update STATE, code commit then state commit/push and remote verification; only then Item1.

Final-report scope note: starting-commit diff also includes the user's separately authorized Claude admin UI merge (0f42535 / 1eadfeb and associated UI state/report). Preserve and attribute those incoming changes; do not claim the backend loop redesigned the admin UI or erase its work. Our loop source changes remain the six brief items. Browser suite currently4/5passed; fifth has passed the new offer/checkbox/start/submission portion and is checking remaining gates/notifications.

Item3 VERIFIED: both builds PASS, focused7/7 (46.04s), full backend83/83 (431.61s), browser5/5 (7.6min), zero failed/skipped. Browser includes new under1h refusal, server offer leaves ACCEPTED, disabled Confirm until checkbox, explicit acceptance then capped start/submission; existing all-role integration/mobile/consent/notification checks preserved. Fetch main0/0. Staged diff reviewed for secrets/unrelated files; no new dependency/styles/environment/deployment/SMTP change. Next code commit then state commit/push, verify author/hash/remote; only then Item1.

ITEM3 DONE: code3ed436ddbb8bff215bacc0d77df0196e14a54667 author verified. Required state commit follows; normal push both and compare exact remote hash. Next Item1 READ/tests-first: admin transaction close+reason/audit/idempotent notifications, safe read-only application/evaluation DTOs and filtered capped CSV; preserve Claude UI and no additional features.

## Item1 READ / tests first
Item3 code/state3ed436d/fcc865e pushed, existing author/exact remote verified. Expected files: new adminControls.js router using existing adminAuth and governance transaction/audit/notify; mount in index; move live admin/challenges list from governance to shared filtered read/export implementation; challenge DTOs/company view closure metadata; tests and docs. Required tests: valid published close status/reason/audit/all participant notifications, missing/1char reason, draft/closed/archived409, every new admin route role-guarded, repeated close no duplicates, safe application list/detail excludes company notes/private student fields, CSV formula escape. Break: wrong roles/no session, wrong types/oversize, concurrent closes, unknown IDs, PAUSED close, existing started deadline retained/company cannot reopen but can archive, read-only/no audit, filters/pagination/export cap. Decisions: preserve legacy admin challenge row fields; add closedBy/closedReason. New application DTO uses explicit whitelists only, detail submission metadata excludes submission body/links/content. Exports cap5000 and X-Export-Truncated/X-Export-Row-Limit. Query filters companyId/challengeId/status/outcome/from/to/search; accept company/challenge aliases. No new admin management/warnings/archive/reopen features or UI redesign. Next add failing actual-route tests.

Item1 tests-first: all8 failed for missing routes/contracts (item1-red.log). Initial green8/8 (57.13s); refined green8/8 (57.37s). Self-check DONE: adminControls router reuses existing guard/transaction/audit/notify; reason explicitfields; allowed2states only; closuremetadata/statusrevision atomic; all applicant statuses notified once; started task remains submittable; company reopen rejected/archive allowed. DONE safe application aggregations project/whitelist name/id and published scores/feedback only; detail submission metadata excludes content/links/storage paths; plain reads no writes/audits. DONE shared validated filters/pagination/CSV5000 and formula protection/export.admin audits. DONE closure reason visible in existing company/admin views without style changes. No extra control features. Existing admin challenge list moved, old live route removed rather than shadowed. Break refinement found count/find export race: extra fetched row now also marks truncation; regression test simulates stale count with5001 real rows. Submission timestamp now comes from projected submitted record in list/export as well as detail. Added browser-context admin close API call and company/admin reason rendering to fifth browser test. Existing account-moderation endpoints are preserved; Item1B privacy scope is the new application/evaluation/export DTOs. Next final ordered builds/focused/full/browser after latest changes.

Item1 final ordered builds PASS; focused8/8 (65.16s), full backend91/91,0failed/skipped (428.94s). Browser suite running on isolated DB. No source changes after validation began. Required API close proof already passed actual HTTP focused test with status/metadata/audit/company+all students, existing work submission, duplicate/concurrent checks. Remaining exact step browser5/5 including new admin-context close/company-admin reason display; then STATE and code/state commits/push, author/remote verification, then Item6.

Item1 VERIFIED: public/admin builds PASS; focused8/8 (65.16s); full backend91/91 (428.94s); browser5/5 (6.8min) including authenticated admin API close and company/admin closure reason display. Zero failed/skipped. Fetchmain0/0; staged diff checked for secrets/unrelated work. Company/admin styles and external Claude design preserved. Next code commit + state commit, normal push/author/remote verification; then Item6 policies only.

ITEM1 DONE: code2c6991a8249a2326f734df50bb55dba44ee1b124, author verified. Required state commit follows; pushbothnormally andcompareexactremote. Next Item6 READ/testsfirst: legal release version/content/numbered sections/anchored TOCs/print, repository policy references and acceptance/version tests/browser360/768/1440. No development fixture execution or environment/SMTP changes.
