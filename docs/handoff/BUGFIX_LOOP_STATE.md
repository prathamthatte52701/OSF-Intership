# Eleven-bug fix loop

Starting SHA: `610a5dbc7f58d5b0ec14b8b10e2e7b8a94527716`, main, clean and equal to remote after `git pull --ff-only`.
User scope: 8 December 2026 eleven findings. No Playwright. Preserve other work. Never use development/live databases. Only permitted new dependency: server devDependency mongodb-memory-server.

| Item | Status | Reproduction / blast radius / next action |
| --- | --- | --- |
| 0 real test replica set | DONE | Before159 total/27 pass/132 skip,13398ms wall (`bugfix-00-before.log`). After159/159,0 fail/skip,101240ms suite/111384ms total (`bugfix-00-after-default.log`), no process URI or MONGOMS_VERSION. Both builds PASS (`bugfix-00-build.log`). One parent-owned MongoMemoryReplSet count1/WiredTiger per run, inherited URI into workers before env.js, explicit process URI wins. Only server devDependency+transitives added. Install binary download succeeded; an unnecessary7.0 override run was cancelled before tests, final gate uses package default8.2.6. No fake, no live target. Code commit pending. |
| 01 seats | DONE | Reproduced unstarted/in-progress leak (`bugfix-01-02-before.log`). Central release in changeApplicationStatus, old withdrawal decrement removed, expiry now transactionally rereads state/deadline/suspension; repaired stale expiry response in platform. Derived holding statuses preserve all submitted exits. Eight added tests cover both sweeps, concurrent withdrawal/replay, capacity reuse/final-deadline refusal, all submitted outcomes, suspension, rollback, premature/stale expiry and idempotent recount. Full167/167 zero fail/skip106998ms,115153ms total (`bugfix-01-02-backend.log`), both builds PASS. Commit d6688ffbb6be11bbb29204a8cd05928c1446ed46 (joint01/02 because shared invariant). |
| 02 unstarted expiry | DONE | ACCEPTED->EXPIRED added; both student/company selectors use overall deadline for unstarted work and effective deadline for started work. Same eight regressions/full gate/commit as01. Blast radius checked: accept (including legacy PENDING) sole increment, withdrawal and all expiry calls single guarded release, submission/admin stages never release, suspension preserved, repair recalculates from holding statuses without changing correct documents on rerun. Repair CLI never executed against live data. |
| 03 replica-set requirement | IN_PROGRESS | Real standalone mongod test reproduces missing startup warning and unactionable503 (`bugfix-03-before.log`,2 fail). Explicit standalone rejection fixture is additional real server only for this unsupported-deployment test, not a replacement for shared replica-set fallback. Blast radius: connectMongo capability detection/log, governance.transaction all FRD factories, applications.atomic older fallback. Fixed log+503+README, atomic untouched. Focused test checks six endpoint mutations and no partial state. Gates running; next record actual results and full backend. |
| 09 challenge status writes | TODO | Reproduce concurrency/mismatch and guard persisted status/revision. |
| 04 shortlist concurrency | TODO | Serialize on challenge revision, derived count only. |
| 05 answer revisions | TODO | Distinct saves notify, replay no-op. |
| 06 explicit evaluation statuses | TODO | Remaining detailed prompt cut off at this heading; independent supplied items proceed. |
| 07 dead apply writer | TODO | Inspect repository test caller before removing; never delete/weaken its coverage. |
| 08 evaluation list scaling | TODO | Reproduce/inspect query shape; preserve filters/pagination/privacy. |
| 10 shared OSF guard | TODO | Preserve admin auth and unify role denial. |
| 11 submission code collisions | TODO | Real partial-index collision reproduction, bounded retry. |

Current context review: both public/admin builds PASS; HTTP/upload/student presentation focused checks21/21 PASS. Historical FRD report records159 backend tests passing on isolated databases, but its final browser gate was explicitly not run. No assertion of full current backend verification until Item0 gate completes.

Item0 code commit: `54ac0adb2835d23544a1ca4e1b2afff7cc42cf75`, existing verified author prathamthatte52701 <prathamthatte527@gmail.com>. Reviewed staged runner/README/manifest/lockfile: only permitted dependency and its transitive dev packages, no removed/upgraded existing lock entries, no credentials. Final default run (not the cancelled override) is159/159 zero skips. Next action: complete joint seat/expiry gate; no Playwright, no live data operations.

Security finding from scope review (pre-existing): company identity is public on challenge listings and top-level student applications; current disclosure flag hides only company-evaluation section. This conflicts with the new absolute company-name privacy wording. Do not widen it; record separately and await remaining prompt/product scope rather than silently claim it is hidden platform-wide.
