# Eleven-bug loop — final recovery state

Date: 8 December 2026. Branch: main. Starting SHA: `610a5dbc7f58d5b0ec14b8b10e2e7b8a94527716`.
All eleven numbered findings and Item0 are DONE. Runtime changes are committed as `0785593e21ed9ad582e9326435438dd0c5f8d924`; README and `BUGFIX_FINAL_REPORT.md` are complete. No runtime change followed the final integrated gate. Runtime/state checkpoint `96689ea40d66de71bb238a75539bd5e62043f54d` was pushed and verified equal to remote main; the closing response supplies the final documentation commit and remote check.

| Item | Status | Reproduction, fix and regression evidence | Code commit |
| --- | --- | --- | --- |
| 0 test database | DONE | No-URI baseline159 total,27 pass/132 skip,13.398s wall. Shared real single-node replica-set fallback:159/159 zero skips,111.384s wall. Explicit process URI wins; root .env cannot choose a live target before fallback. Only server devDependency mongodb-memory-server added. | 54ac0ad |
| 01 seats | DONE | In-progress expiry leaked capacity. Seat release moved into guarded status transaction, call-site withdrawal decrement removed. Exact-once withdrawal, concurrent expiry, capacity reuse, submitted outcomes, suspension and rollback covered. | d6688ff |
| 02 unstarted expiry | DONE | Both sweeps ignored ACCEPTED; transition missing. Added ACCEPTED->EXPIRED at overall deadline, transactional reread, persisted response status and idempotent recount script. Eight joint01/02 cases; full167/167. | d6688ff |
| 03 standalone requirement | DONE | Real standalone lacked warning/actionable503. Clear capability warning, README and503 guidance; old atomic helper untouched. Six mutation families, no partial state; full169/169. | 7e8ef90 |
| 09 challenge writes | DONE | Real unmatched write still notified, concurrent pause/close both succeeded, response timestamp stale. Freeze initial requested revision across transaction retries, guarded findOneAndUpdate and persisted notifications. Ownership/rollback/sequential lifecycle covered; full172/172. | d160276 |
| 04 shortlist race | DONE | Disjoint decisions exceeded limit; replay audited; limit could be lowered below held places. Shared challenge revision serializes batch/single/settings paths, derived count only. Replay no-op and full rollback; full175/175. | 8481a1e |
| 05 answer revisions | DONE | Two saves produced one event; replay wrote audit; status race accepted a late answer. Distinct round revisions, canonical replay no-op and application transaction lock. Concurrent identical saves, review race/deadline/rollback covered; full179/179. | eabb1dd |
| 06 status order | DONE | Reordered vocabulary returned5 vs10 statuses and accepted a pre-work filter. Explicit frozen list; default/filter tests use real router/Mongo with reordered dependency. Focused10/10; joint06/07 gate183/183. | cdb6bcb |
| 07 obsolete writers | DONE | apply/markInProgress still exposed; no production callers. Removed both, retained canonical legacy PENDING and APPLIED migration. Existing window/duplicate/ownership/draft/file/evaluation checks use guarded accept/start; static exemptions removed. Focused11/11, joint183/183. | fe940aa |
| 08 list scaling | DONE | Real16MB distinct failure with240000 other-challenge submissions: filtered page500. DB-side lookup/filter/sort/facet count/page, bounded enrichment and same safe DTO.2400 real accounts/profiles over100 capacity-consistent challenges, no fake limit. Focused12/12; full185/185. | 23cadcf |
| 10 shared guard | DONE | Status route401 vs403 for other signed-in role. Central cookie-parser guard replaces FOUR copies and covers status route, while adminAuth remains authoritative. Forged/anonymous401 and valid mixed admin sessions covered. Focused33/33; full187/187. | 1aa28c3 |
| 11 code collision | DONE | Real unique index produced409 instead of fresh allocation; exhausted allocation/deadline retry failed. Retry entire rolled-back transaction only for submission_code collisions, max3 attempts, refresh deadline, preserve stable codes; unrelated keys unchanged. Focused15/15; final191/191. | 0785593 |

## Final integrated evidence

- Backend:191 passed,0 failed,0 skipped,220971ms suite /236985ms including startup+cleanup; `artifacts/bugfix-11-backend.log`, exit0.
- Public and independent admin builds:PASS, `artifacts/bugfix-11-build.log`, exit0.
- HTTP/upload/student presentation logic:21/21,0 skips, `artifacts/bugfix-final-client-logic.log`.
- Read-only npm audit:0 vulnerabilities, `artifacts/bugfix-final-audit.json`.
- 32 new backend tests; no test deleted, filtered or newly skipped. Updated old expectations only for the intentional answer-revision contract and removal of obsolete entry paths; behavioural coverage retained/strengthened.
- Final full run includes every runtime fix together. It serves as both11 regression and final integrated gate; do not count it as two different runs.

## Blast radius and safety

Checked accept/start/withdraw, both expiry sweeps and direct expiry, submission/status/admin paths and recount; shortlist batch/single/setting changes and every held exit; answer round assignment/reads/replays/review transitions; challenge lifecycle/ownership/notifications; evaluation list filters/DTOs; real admin authentication; initial/draft/resubmitted code allocation, rollback and unrelated indexes. Detailed evidence is in BUGFIX_FINAL_REPORT.md and committed tests.

No live/development database operations, production data cleanup, demo insertion or live migration/recount. Tests used local real MongoDB only and disposed their databases/servers. One separate standalone fixture proves rejection of unsupported topology; the normal fallback is always MongoMemoryReplSet. No browser/Playwright run, no frontend runtime change. No deployment/env/SMTP/index/production dependency change. Existing Git identity preserved, no force push/history rewrite.

## Recorded failures and limits

One early focused probe hit Mongo's default10s startup limit under concurrent load; a second hit a test-only data-URL bare-import resolver error. Neither counted as product reproduction/pass. Corrected harness then proved order dependence. An early06 full run discovered upcoming07 red tests and failed181/183; no test was excluded. After07 fix the integrated183/183 gate passed. All failed logs remain local; all final gates are green.

SECURITY FINDING (pre-existing scope): API_CONTRACT.md explicitly records company names as public in challenge listings/top-level student applications; the disclosure flag hides only the company-evaluation section. This conflicts with a literal global reading of the new privacy wording. These fixes do not widen that exposure; global hiding remains an owner scope decision. Do not claim universal bug-free/privacy certification. Browser/UI verification is also unperformed by instruction.

Next action: no further numbered bug-fix work. If recovering without a delivery message, reconcile Git status/remote and finish the normal documentation push/verification before closing. Browser review and the disclosure-scope finding remain explicitly outside verified completion. Historical counter repair is documented but must not be run against a live database in this task.
