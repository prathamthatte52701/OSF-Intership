# Eleven-bug fix loop

Starting SHA: `610a5dbc7f58d5b0ec14b8b10e2e7b8a94527716`, main, clean and equal to remote after `git pull --ff-only`.
User scope: 8 December 2026 eleven findings. No Playwright. Preserve other work. Never use development/live databases. Only permitted new dependency: server devDependency mongodb-memory-server.

| Item | Status | Reproduction / blast radius / next action |
| --- | --- | --- |
| 0 real test replica set | DONE | Before159 total/27 pass/132 skip,13398ms wall (`bugfix-00-before.log`). After159/159,0 fail/skip,101240ms suite/111384ms total (`bugfix-00-after-default.log`), no process URI or MONGOMS_VERSION. Both builds PASS (`bugfix-00-build.log`). One parent-owned MongoMemoryReplSet count1/WiredTiger per run, inherited URI into workers before env.js, explicit process URI wins. Only server devDependency+transitives added. Install binary download succeeded; an unnecessary7.0 override run was cancelled before tests, final gate uses package default8.2.6. No fake, no live target. Code commit pending. |
| 01 seats | IN_PROGRESS | Six new isolated regression tests in seat-expiry.test.js; before run fails unstarted expiry and in-progress release (`bugfix-01-02-before.log`). Blast radius: workflow.accept increments including legacy PENDING; workflow.withdraw currently decrements; changeApplicationStatus all lifecycle/admin/submission paths; applications markExpired exported, student/company list sweeps and platform.syncExpiredApplication; applications.editable expiry; repair recount must derive only holding statuses. No release after SUBMITTED, including NOT_SHORTLISTED/SELECTED/NOT_SELECTED. Tests explicitly check concurrent withdrawal, both expiry sweeps, suspension, same-transaction rollback, all submitted exits, capacity reuse and deadline refusal. Next centralize release/delete old decrement, transactional expiry, repair script+idempotency test. |
| 02 unstarted expiry | IN_PROGRESS | Same joint01/02 reproduction. Both list selectors only match IN_PROGRESS; ACCEPTED has null individual deadline so must use challenge overall deadline. Current helper rejects ACCEPTED->EXPIRED. Sweep must reread state inside transaction to avoid displaying stale EXPIRED after a concurrent submission and preserve suspension. |
| 03 replica-set requirement | TODO | Honest warning, actionable503, README; keep legacy atomic fallback. |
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
