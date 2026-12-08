# OSF eleven-bug fix report — 8 December 2026

All eleven numbered findings and Item0 are implemented and tested. The final integrated gate passed **191 backend tests with zero failures/skips**, **21 client logic checks**, both public/admin builds and a dependency audit with **zero vulnerabilities**. Browser/UI verification was excluded by instruction. A pre-existing company-name disclosure-scope finding remains recorded below.

- Branch: `main`; origin: `https://github.com/prathamthatte52701/OSF-Intership.git`.
- Starting commit: `610a5dbc7f58d5b0ec14b8b10e2e7b8a94527716`.
- Final runtime code: `0785593e21ed9ad582e9326435438dd0c5f8d924`.
- Runtime checkpoint, including its completed state file: `96689ea40d66de71bb238a75539bd5e62043f54d`, pushed and verified equal to remote main.
- The final runtime tree was tested before being committed unchanged. Subsequent edits are documentation only. The last fix's full regression and final integrated gate are one fresh run, counted once.

## Implementation and reproduction

| Item | Reproduction and resulting behaviour | Code commit |
| --- | --- | --- |
| 0 — real test database | With URI unset,159 tests reported27 passes and132 skips. The npm parent runner now starts one real single-node `MongoMemoryReplSet` with WiredTiger before spawning all workers. Each file keeps its own disposable database. An explicit process URI wins. Binary/start failures fail the run; no fake or skip fallback is used. | `54ac0ad` |
| 01 — seat accounting | In-progress expiry left capacity held. Release now belongs to `changeApplicationStatus` in the same transaction as status/audit/notification. The old withdrawal decrement was removed. Accepted/in-progress work holds a seat; every submitted-work outcome keeps it. Only withdrawal/expiry releases it, once and never below zero. | `d6688ff` |
| 02 — unstarted expiry | Accepted work with no individual deadline survived both expiry passes forever. `ACCEPTED→EXPIRED` is supported at the overall deadline; started work uses its effective deadline. Both student/company read-triggered passes reread current state, deadline and suspension transactionally. A stale expiry result cannot overwrite a newer response status. The recount script repairs historical counters idempotently. | `d6688ff` |
| 03 — unsupported standalone | A real standalone server produced no capability warning and503 without setup guidance. Startup now names affected features; transactional operations explain the replica-set requirement and point to the README. The legacy `atomic()` fallback is unchanged. No non-transactional FRD fallback was added. | `7e8ef90` |
| 09 — challenge lifecycle write | A real unmatched write still notified; concurrent pause/close both succeeded; returned timestamps could be stale. Status/revision now guard `findOneAndUpdate`, and the returned document drives response/notification. The initial requested revision is held across transaction retries, so a concurrent request cannot silently turn into a newly valid later transition. A genuinely later sequential close still works. | `d160276` |
| 04 — shortlist race | Disjoint decisions exceeded the cap; replay added audit rows; a company could lower the setting below held places. Batch decisions, single-status moves and lowering the setting now serialize on the challenge's `shortlist_revision`. Counts remain derived from applications. Identical replay writes nothing. Failed decisions roll back revision, status, audit and notifications. | `8481a1e` |
| 05 — answer revisions | Distinct saves generated one OSF event; replay changed timestamps/audit; an admin review transition could race an answer using an old snapshot. Distinct canonical changes now increment `answer_revision` and notify by round+revision. Replay is a no-op. An application write in the same transaction serializes answers against status changes; deadline/latest-round/state locks remain enforced. | `eabb1dd` |
| 06 — status-order dependence | Reversing the immutable vocabulary in a test-only dependency made the actual list return5 instead of10 statuses and accept a pre-work filter. Evaluation membership now uses an explicit frozen list. Shared vocabulary and transition order were left unchanged. | `cdb6bcb` |
| 07 — obsolete writers | Boundary tests proved the unused `apply` and direct `markInProgress` writers were still exported. Neither had a production caller. Both were removed; existing tests now enter through guarded `accept/start`. Static legacy exceptions were removed. `PENDING` remains canonical for existing legacy applications; `APPLIED` is the retired spelling, and migration support is preserved. | `fe940aa` |
| 08 — growing list queries | With240000 other-challenge submissions and supported64-character IDs, the real MongoDB16MB distinct cap made a one-row filtered page return500. Lookup/filter/sort/count/pagination now remain on MongoDB. Node enriches only the bounded page. Search, evaluated/status/challenge filters, totals, stable ordering and safe projections are preserved. No index/schema change was needed. | `23cadcf` |
| 10 — duplicated OSF guard | The status route returned401 to a signed-in student where its siblings returned403. One session-layer guard now uses the existing cookie parser across all five feature families, replacing four copied guards. `adminAuth` remains authoritative: anonymous/forged-admin requests still get401; mixed valid admin sessions work. | `1aa28c3` |
| 11 — code collision | Altering an attempted write caused the real partial unique index to raise a collision; the API returned409 instead of allocating a fresh reference. Only `11000` errors on `submission_code` retry the entire aborted transaction, up to3 attempts. Existing codes stay stable. Retries refresh server deadline/time. Exhaustion returns actionable503; unrelated unique errors are not retried. | `0785593` |

01/02 share a code commit because seat release and expiry are one transaction invariant. Every other item has its own code commit and recorded state checkpoint. The new test database is the only added direct dependency: `mongodb-memory-server`, a devDependency of `@osf/server`.

## Regression and break checks

**Seats/expiry:** eight new cases cover both read-triggered expiry paths, accepted-never-started work, concurrent withdrawal/replay, in-progress expiry freeing a full challenge, new acceptance while the overall window remains open, refusal after that window, all submitted outcomes retaining seats, suspension, notification failure rollback, premature/stale expiry and running the recount twice with identical final documents.

**Concurrency:** tests exercise batch/batch, single/single and mixed shortlist decisions; exact-cap success; lowering a setting below held places; complete replay snapshots; transaction rollback; unmatched challenge status writes; concurrent pause/close; normal sequential lifecycle; wrong ownership; concurrent identical answers; and a live review-status/answer race. Every counter/revision path touched by a fix was traced through its callers and exits.

**Allocation:** real MongoDB errors prove fresh-code recovery, bounded exhaustion, rollback of application/challenge/company state, one version and notification set, stable codes on later revisions, unrelated `_id` duplicates receiving one attempt and deadline refusal between a collision and retry. No fabricated E11000 result or database implementation is used.

**Scale:** the fixture has2400 actual student profiles/accounts and100 capacity-consistent challenges. It first asserts the native distinct command really exceeds MongoDB's limit, then verifies the API still returns its one requested row. Existing combined-filter, escaped-search, pagination, empty-result and private-field projection checks also pass.

**Privacy/permissions:** the full suite retains its real-response privacy audit, consent gates, company/student/admin ownership checks, internal-note separation and independent admin/public origin checks. The shared guard adds no authority and cannot substitute cookie presence for real admin authentication. Disclosure scope is qualified under the finding below.

There are **32 new backend tests**. No test was deleted, filtered out or newly skipped to obtain a green run. Existing expectations were strengthened for distinct answer revisions; obsolete-entry tests retained their window, duplicate, ownership, draft/submission, file-replacement and evaluation assertions through the supported workflow.

## Recorded gates

All successful backend rows below have zero failures and zero skips. Build gates passed for both public and admin artifacts after the final relevant changes.

| Gate | Backend passes | Wall time including database startup/cleanup |
| --- | ---: | ---: |
| Original no-URI baseline |27 passes /132 skips out of159 |13.398s |
| Item0 fallback |159 |111.384s |
| 01/02 |167 |115.153s |
| 03 |169 |118.562s |
| 09 |172 |263.338s |
| 04 |175 |288.897s |
| 05 |179 |300.934s |
| 06/07 integrated |183 |196.499s |
| 08 |185 |262.931s |
| 10 |187 |237.156s |
| 11 + final integrated |**191** |**236.985s** |

Final backend test execution alone took220.971s. The larger final dataset and32 additional cases mean these timings are not a controlled performance benchmark against the skipped baseline.

| Additional final check | Result |
| --- | --- |
| `npm run build` | Public and independent admin PASS, exit0 |
| HTTP/upload/student presentation Node checks |21 passed,0 failed/skipped, exit0 |
| `npm audit --json` |0 vulnerabilities, exit0 |
| Combined diff/manifest/lock review |PASS: production dependencies and existing lock entries unchanged; all newly added transitives are dev-only |
| Index/env/SMTP/deployment/frontend manifest review |No changes |
| Credential-pattern check and staged manual review |No actual credentials or unrelated files added |
| Playwright/responsive/browser accessibility |Not run, per instruction |

Main commands:

```powershell
npm test --workspace @osf/server
npm run build
node --test docs/handoff/nine-bugs/http.test.mjs docs/handoff/nine-bugs/upload.test.mjs docs/handoff/student-ui/logic.test.mjs
npm audit --json
```

Local evidence is ignored under `artifacts/`: `bugfix-<item>-before/focused/backend/build.log`, `bugfix-06-07-backend/build.log`, `bugfix-11-boundary-before.log`, `bugfix-11-backend/build.log`, `bugfix-final-client-logic.log` and `bugfix-final-audit.json`. Test source is committed under `server/test/`.

## Database and operational safety

The runner provisions one shared real replica set per full run, following the [official replica-set setup](https://typegoose.github.io/mongodb-memory-server/docs/guides/quick-start-guide/). Workers receive its URI before application environment loading. An explicitly supplied test-only process URI remains supported. Direct `node --test` bypasses the bootstrap and can still skip DB checks; the npm command is the full gate.

One separate short-lived real standalone fixture is used solely to prove unsupported topology warns and rejects six transaction-dependent mutation families without partial writes. It is not the normal fallback. Tests close their API servers, drop their own disposable databases and stop their managed MongoDB instances.

No development/production database connection, cleanup, backup, seed or live migration was performed. Existing application data and indexes were untouched. The historical counter repair was tested twice only against disposable data. Operator command, documented for a positively identified non-production target:

```powershell
node server/scripts/repair-accepted-counts.js --database=osf_dev_local --execute
```

The script refuses unidentified/production-named targets and leaves already-correct documents unchanged. Take an operator backup before any separate real-data repair; this command was not executed against live data in this task.

## Failed attempts retained

An early focused probe exceeded the library's10s MongoDB startup allowance under concurrent load. A test-only data-URL probe initially needed bare package imports resolved to absolute URLs. Neither counted as a product reproduction or pass; the corrected real-router test then reproduced the order bug.

An initial06 full run discovered upcoming07 red tests before worker discovery finished and failed181/183. No test was excluded. Both source fixes were completed and the full183/183 gate rerun. Failed logs remain available locally; the final191-test run contains every runtime fix together and is green.

## Git delivery

All commits used the existing `prathamthatte52701 <prathamthatte527@gmail.com>` identity. Git configuration was not changed. Work stayed on `main`; pulls preceded pushes, staged/combined diffs were reviewed, and pushes preserved history without force or rewrite. Runtime/state checkpoint `96689ea40d66de71bb238a75539bd5e62043f54d` was observed equal in local HEAD and `git ls-remote origin refs/heads/main`.

The final documentation commit contains this report, current README wording and the closed recovery state. Its exact hash, clean-tree check and final remote-match verification are supplied in the delivery message; a report cannot embed the hash of its own commit.

## Verification limits and remaining finding

**SECURITY FINDING — pre-existing disclosure scope:** the recorded decision at the end of `API_CONTRACT.md` deliberately keeps company names public in challenge listings and top-level student applications; only the company-evaluation section uses the admin disclosure flag. That conflicts with a literal global reading of the new privacy wording. These fixes preserve that existing contract and introduce no broader exposure. Global hiding remains an owner scope decision. This finding is open and prevents a claim of global privacy certification or universal bug freedom.

Browser layout, responsive behaviour, accessibility rendering and the known-stale Playwright selectors were not verified in this loop. They remain owner/browser-review work as instructed. The numbered eleven-bug implementation has no blocked or incomplete item; historical real-data counter repair is a separate operator action.
