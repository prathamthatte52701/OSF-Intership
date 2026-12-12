# Pending work

Checked against the code at commit `977b327` (2026-12-12). Each point below was verified in the repository, not copied
from a list. Where something cannot be verified from code (it needs eyes in a browser), it says so.

## Done

- Admin panel loops 1, 2 and 3.
- Contact panel backend loops 1 and 2 (read APIs, search, investigation view, notifications, access trail). Full log:
  `docs/handoff/CONTACT_PANEL_PROGRESS.md`.
- Support panel frontend loop, items 1 to 4, plus the port change:
  - Item 1: admin write origin is checked whatever the case of the path (`server/sessions.js`, `i` flag).
  - Item 2: feedback has a state, `NOT_WRITTEN`, `DRAFT_NOT_PUBLISHED` or `PUBLISHED`, with the publish time; the draft
    text stays hidden; `DRAFT_NOT_PUBLISHED` is a finding in the investigation view
    (`server/supportRecords.js` line 37, `server/supportInvestigation.js` line 91).
  - Item 3: `/admin/audit-logs/export.csv` is capped at 5000 rows with the truncation headers and writes an
    `export.admin` audit entry (`server/governance.js` lines 190 to 194; the limit is one shared constant in
    `server/analytics.js`).
  - Item 4: the `support/` workspace exists (fourth workspace, shaped like `admin/`), with sign-in, the one-time-code
    step, session, sign-out and the shell.
  - Port: the panel is on **4001**, not 4500. 6000 was tried and dropped because browsers refuse it. The setting is
    `SUPPORT_APP_ORIGIN`; the panel's dev server takes its port from it.

## Pending

1. **Support panel screens** (frontend loop items 5 to 10). `support/src` has only the login, shell and workspace
   files; none of these screens exist yet.
   - Overview and Contact requests (doc 3A, 3B), Search (doc 4), Student and Company records (3C, 3D),
     Challenge, Submission, Evaluation and History (3E, 3F), Investigation view (3G), then the states pass.
   - Read-only everywhere: no edit form, save button or status control; the only writes are sign-in, the code step
     and sign-out.
   - Route names and response shapes are at the end of `docs/handoff/CONTACT_PANEL_PROGRESS.md`.
2. **Layout repair** across the public, student, company and admin portals (misaligned, not centred, not using the
   full width; alignment only, no redesign). Not started: no commit touches it. The problem itself is visual and
   cannot be confirmed from code.
3. **Bugs found along the way**, each as its own commit. Known and verified so far:
   - The shared sign-in code (`client/src/ui/states/http.js`) checks the session cookie straight after the first
     admin login step. For an admin account with two-factor on there is no cookie yet, so the code prompt looks
     unreachable in the admin panel. The support panel is handled; the admin path is not changed. Needs a browser
     to confirm.
4. **One full server suite and every production build, together.** Last green at `977b327`: 258 tests, 0 failed,
   0 skipped; public, admin and support builds all pass. To be run again after items 1 and 2.
5. **One end-to-end test across the four portals, run once**, after items 1 and 2 are done: a fresh company account
   and a fresh student account walked through every feature once, then the admin panel and the support panel.
   Findings:
   - Real email is not set up (`EMAIL_USER` is empty in `.env`), so company registration cannot send its code.
   - The only existing way around that is `setMailSenderForTests` in `server/mail.js`. It works only with
     `NODE_ENV=test` and only inside the same process as the API (the server tests and
     `client/test/platform.spec.js` use it). It cannot capture mail from the API already running on port 5000.
     The test has to start the API in its own process in test mode. Code validation is not touched; only delivery.
   - Admin and support accounts have to exist in whatever database the test uses.

## Known gaps

- Real Gmail SMTP delivery has never been tested end to end. Nothing in the repository sends real mail today.
- No skill-assessment eligibility field exists in the schema (`server/eligibility.js` says there is no assessment
  gate), so the support panel shows nothing for it.
- The two admin screen fixes from contact loop 2 (role editor lists the support role; evaluator dropdowns skip
  support accounts) were checked by build only and never opened in a browser.
- The support panel's shell on a narrow screen (menu drawer) and the one-time-code step were also never opened in a
  browser.

## Environment right now

- Public portal 3000, admin 4000 and API 5000 are running. The API was started before the port change, so it still
  expects the support panel at the old address; it needs a restart (stop `npm run dev` and run it again) before the
  panel on 4001 can sign in. `npm run dev` now starts all four.
- The support panel's own dev server is running on 4001.
