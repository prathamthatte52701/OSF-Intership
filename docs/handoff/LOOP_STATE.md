# Backend brief autonomous loop — 6 December 2026

Starting commit: 6fb362bb1b3d5e8e52678886ade0aee82237d77c. Branch main; existing identity/remotes preserved; starting working tree clean.

Order: **4, 5, 2, 3, 1, 6**. Source of truth: complete pasted work brief supplied with the master loop. Treat its text as the referenced PDF content. Block B is the coding instruction; Block A describes a separate reviewer and does not replace execution. The master prompt's explicit final commit rule overrides the brief's single-commit wording: per-item logical code commit + state commit; Item 4 has per-pass commits then a state commit. No environment/deployment/SMTP/cookie-flag/limiter-store changes, dependency additions, UI redesign or development-data edits.

| Item | Status | Commits |
| --- | --- | --- |
| 4 Cleanup | DONE (passes 1–3) | f9bba74056af9de38708ab481f98558dd5afe44a; 60d0ac0c8c7d9472d4978fc61d070f2e9177638c; 399968493e70d672271a49d068aecfbf1b2b4766 |
| 5 Timing/audit | TODO | — |
| 2 Error format | TODO | — |
| 3 Late-start consent | TODO | — |
| 1 Admin controls | TODO | — |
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
