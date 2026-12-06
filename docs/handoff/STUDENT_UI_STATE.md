# Student UI — Momentum

Starting commit: `8eb057f7fc9021fca6225317ec583a3828b1e4f2`; branch main, clean initial tree, normal pull already up to date. Existing identity/remotes retained. Admin work and backend brief were completed and pushed before this task.

## Order and status

| Item | Status | Code / state commits |
| --- | --- | --- |
| S0 Scan and baseline | DONE | 8e434c53d054c1b1edc78f5ceffe4c5f915733a0 |
| S1 Foundation | DONE | cd7dc24e6e04ccff2c272815f99394ae629684ff |
| Overview | IN PROGRESS | — |
| Explore challenges | TODO | — |
| My applications | TODO | — |
| My profile | TODO | — |
| Privacy & consent | TODO | — |
| Skill verification | TODO | — |
| Notifications | TODO | — |
| Settings | TODO | — |
| S3 QA and report | TODO | — |

## Decisions and boundaries

- No reference image accompanied this attachment. Follow the complete supplied tokens/layout/effects rather than invent a missing reference.
- Runtime changes belong under client/src/student/. Shared components are consumed, not edited; student versions replace shared student render paths. Every new CSS selector is scoped under .student-portal; animation identifiers are namespaced. No server, manifest, deployment, environment, SMTP, landing, company or admin implementation change.
- Existing automated test baselines at starting HEAD are94 backend /5 browser, both last run and passed in the immediately preceding backend delivery. Rerun them unchanged for this work. QA fixtures use only independent osf_test_* databases through the existing test helper; no development/production records or schemas are edited. This follows the standing permission for isolated tests and the prompt's explicit requirement to run existing DB-backed tests.
- No package is installed. Axe4.14.1 was verified against its official repository and npm registry; its browser audit script is a transient ignored QA artifact, never an application dependency.
- Preserve all existing API routes/payloads/permissions. Date comparisons and recommendations may call existing endpoints; no new endpoint. Trend comparisons are hidden without previous-period applications. Preserve Published performance from the live dashboard in addition to requested regions.
- Visible authored UI copy avoids the prohibited words. Real user-entered content and API status identifiers are not rewritten; presentation labels may use “Not published” and “Save progress” while underlying identifiers stay intact.
- Severity icon/text uses the supplied foreground colours, not lower-contrast decorative accent colours. Gold/teal decorative accents retain their supplied values; accessible ink variants will be measured where needed.
- Semantic repository search returned402 twice; source reads and rg were used as the fallback.

## Exact feature inventory before changes

| Page / source | Existing features to preserve | Existing API calls |
| --- | --- | --- |
| Global: StudentPortal.jsx + shared Shell | Eight navigation items/routes; deep challenge/application/assessment/privacy routes; session restoration/redirects/retry; own profile loading/retry; notification unread badge/event refresh; account/name/email; sign out; student registration, verification/resend, recovery, password eyes remain functional | student auth/session, profile, auth/logout; notifications/unread-count; all existing auth methods in studentApi.js |
| Overview: shared Dashboard role=student (legacy StudentOverviewPage is not mounted) | Working From/To; four counts Applied/Accepted/In progress/Submitted; participation history; upcoming deadlines/open-task action; recent event messages/timestamps/all-notifications; Published performance and its empty state; Explore primary action; loading/error/retry/empty regions | GET /student/dashboard?from&to; GET /student/notifications/unread-count |
| Explore: StudentPages.jsx | Search role/company/description/skills; server skill filter with Apply filters; paid/unpaid; closing/newest/title sort; result count; clear filters; company/title/description/skills/open-close dates/duration/compensation; detail route; loading/error/retry/empty | studentApi.challenges({skills}) |
| Applications and detail: StudentPages.jsx | All application statuses, company/title/applied date/deadline; detail navigation; acceptance before start; server offer/explicit shortened-window checkbox; withdraw confirmation; status/suspension/deadline restrictions; URL/text submission, autosave, file validation/upload/download, submit/update; evaluation/feedback/outcome; loading/error/retry/empty | applications, challenges, submission, startApplication, POST withdraw, saveDraft, uploadFile, downloadFile, submitWork |
| Profile: StudentPages.jsx | Full name, image public URL, college, degree, graduation year, location, About(existing max3000; required break case2000), skills add/remove(max40/60-character skills), GitHub/LinkedIn/Portfolio/Resume URLs, existing URL/name/year validation; save feedback; saved own preview/privacy explanation (requested live preview will use form state); project title/description/URL create/edit/cancel/remove and confirmation; refresh/loading/error | GET profile, PUT profile(existing whitelist), POST/PUT/DELETE projects |
| Privacy: shared PrivacyCenter role=student | Company/purpose/requested fields/status/created date/withdrawal explanation; history with actor/date/reason; accept confirmation, decline, withdraw confirmation; deep request link route; no release before consent AND admin approval; refresh/retry/action feedback | GET /student/private-data-requests; POST /:id/consent {accept:true/false}; POST /:id/withdraw |
| Skills and assessment detail: StudentPages.jsx | Published assessments, skill/instructions/time; previous attempts/status/review/score/feedback; start/resume/review; question radio answers, autosave, timer, submit confirmation/state; existing conditions/retries/errors | assessments, attempts, assessment(id), attempt(id), startAttempt, saveAnswers, submitAnswers |
| Notifications: shared Notifications role=student | Latest20, global unread badge, mark-one/read-all, nextCursor load-more/dedup, safe role-scoped destination/open-update, read/unread/timestamp, all empty/error/loading states and refresh event | GET /student/notifications?cursor; POST /:id/read; POST /read-all |
| Settings: StudentSettings.jsx | Verified own email/member date/profile completion; current/new/confirmation password, exact password rules/strength/validation/eyes/success; sign-out-all confirmation; profile discovery visibility with accurate consent note; independent busy/error states; sign-out | changePassword, logoutAll, logout, updateProfile({existing fields,profileVisible}) |

READ each page's complete source again before its implementation. After implementation, append an explicit preservation checklist result per item here.

## Profile strength formula

Full name10; college10; degree10; graduation year5; location5; About>=80 characters15; >=3skills15 plus >=5skills5; >=1project15 plus >=2projects5; any GitHub/LinkedIn/Portfolio/Resume link10. Raw maximum105, capped100 exactly as instructed. Tips: two missing increments of greatest weight, with stable documented tie order. At100 show Success. UI only, no persisted score.

## Validation / recovery

Per phase/page: before1440 screenshot -> source/feature inventory -> implementation -> both builds and tests -> self-verification -> applicable break cases -> refinement/retest -> one code and one small state commit -> normal push/author/hash verification. Final existing suite counts must remain94 backend and5 browser; new student QA/logic checks are reported separately. Three repair attempts per failure, then preserve earlier completed commits, revert only failed uncommitted item and record BLOCKED.

Next exact step: run the S0 screenshot harness for all eight pages and public/company/admin isolation baselines at1440; inspect screenshot/results, record any baseline issues; commit S0 scan evidence/state before foundation work.

S0 VERIFIED: source/routes/features/API inventory read;11 baseline screenshots captured under student-ui/before (8student at1440, publicTerms/companyOverview/adminOverview isolation). Zero1440 horizontal overflows. Baseline recorded8 unnecessary company auth/session401 responses and their console errors on signed-in student direct loads; no hidden filtering. Root main.jsx owns that request, outside StudentPortal. Necessary shared-file exception for S1: additive student-route guard + hook dependency only, preserving company restore on exit; prove all3 non-student screenshots byte/pixel-identical. No shared CSS/UI or server edit. Axe4.14.1 script obtained in ignored artifacts/student-ui-tools, no dependency addition. Next code commit scan artifacts then small S0 DONE state commit/push/verify; begin foundation only afterward.

S0 DONE. Code author verified. Next S1 foundation: student-only shell/components/CSS, exact severity system, motion and charts; additive root student-auth-probe exception with isolation screenshots. Keep original page content/API functionality until each S2 page is implemented. Run both builds and unchanged existing tests plus student QA; commit code then state/push.

S1 IN PROGRESS: ui/ primitives, student-only shell/styles/charts/motion; necessary additive main.jsx auth probe guard. Isolation proof required before retaining the guard. Existing page content remains unchanged in this phase.

S1 verification in progress: both builds PASS (existing Vite bundle/directive warnings only), six independent logic checks PASS. Latest foundation browser audit captures27 screens (8pages x1440/768/390 +3isolation), zero horizontal overflow/HTTP/console errors, all8 axe serious/critical zero, all8 reduced-motion and keyboard checks PASS, avatar/bell/drawer focus/Escape PASS. Public/company/admin baseline PNG hashes are identical, justifying the additive main.jsx guard. QA repair1 fixed an argument mismatch caused by adding the checker while the earlier harness was still running; repair2 fixed the existing profile footer contrast; browser regression1 restored the established “Workspace navigation” accessible name and ws-content hook, without editing existing tests. Full94 backend and5 browser suites are still running; do not claim completion or start S2 before their result. Exact next step: collect artifacts/student-s1-backend.log and artifacts/student-s1-browser-retest.log; fix any remaining failure, then code/state commit and push S1. Preserve all8 navigation routes, session/profile retry, unread refresh event, own image/initials, sign-out and authentication flows.

S1 DONE: code cd7dc24, both builds PASS,94/94 backend,5/5 existing browser,6/6 independent logic;27 screenshots, zero browser problems,19 new audit/interaction checks PASS, all3 isolation PNGs identical. Commands/output excerpts: student-ui/S1-validation.txt. Next: Overview IN PROGRESS after push verification; before1440 captured in student-ui/overview-before, original shared Dashboard reread, retain date filtering/counts/history/deadlines/activity/Published performance and add computed strength/recommendations without new API.

Overview feature inventory confirmed from original shared Dashboard; before1440 fresh screenshot PASS. Implementation is student-only. Existing counts remain status-at-present for applications applied within range; recent activity remains latest updates as original API. Default30days, previous inclusive equal period via the existing dashboard endpoint only. Existing applications/challenges endpoints supply real deadline names/company and recommendations. No private details shown.

## User-requested push checkpoint

The user requested all current code be pushed now. Preserved incoming company UI commits by fast-forwarding main from7ffa605 to862149f; no company/admin/public source was edited by this student work. The previous S0 company screenshot belongs to the earlier company UI and must not be treated as the baseline for externally changed company code; retain that evidence and establish an updated isolation reference before final QA.

Overview implementation is committed as a checkpoint, still IN PROGRESS for the full master prompt review. Latest combined public/admin builds PASS, independent logic6/6 PASS. The Overview QA run captured1680/1440/1024/768/390 with zero overflow/HTTP/console errors; axe serious/critical zero, reduced motion, keyboard, real date-count/chart change, reversed-date validation, avatar, bell and drawer checks all PASS. Corrected UTF-8 display text in the shell/loading/chart labels after review; rebuilt both clients successfully. Full94/94 backend and5/5 existing browser results are from the completed foundation commit, not a claim of rerunning them on this checkpoint or the externally updated company UI.

Exact next step: finish Overview line-by-line/break review (including ranges beyond3660days; the current dense chart caps generated day bins), refresh post-correction screenshots, then mark Overview DONE with its small state commit. Continue the remaining7pages in the specified order; finish S3 and final report. This push does not claim the entire student redesign is complete.
