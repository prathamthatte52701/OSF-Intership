# Pending work

Checked against the code at commit `30bd7e5` (2026-12-12). Each point below was verified in the repository. Where
something cannot be verified from code (it needs eyes in a browser), it says so.

## Done

- Admin panel loops 1, 2 and 3.
- Contact panel backend loops 1 and 2 (read APIs, search, investigation view, notifications, access trail).
- Contact panel frontend loop, all 10 items and the three open fixes: case-insensitive admin origin check, feedback
  state (`NOT_WRITTEN` / `DRAFT_NOT_PUBLISHED` / `PUBLISHED` plus the finding), capped and audited audit-log export, the
  `support/` workspace with sign-in and the one-time-code step, and every screen for doc sections 3A to 3G and 4
  (overview, requests, search, student, company, challenge, submission with evaluation and history, investigation).
  The panel is on port **4001** (4500 was dropped; 6000 is refused by browsers); the port comes from `SUPPORT_APP_ORIGIN`.
- Full log with every interpretation: `docs/handoff/CONTACT_PANEL_PROGRESS.md`.
- Bug-fix loop: the two-factor lockout (switch-on refused without email, Super Admin reset), the admin code prompt that
  the shared sign-in code skipped, the support menu highlight, Back in a fresh tab, and a stale port in the log.
- Last full run, on the finished code: server suite 267 passed, 0 failed, 0 skipped; public, admin and support
  production builds pass.

## Pending

1. **Layout repair** across the public, student, company and admin portals (misaligned, not centred, not using the
   full width; alignment only, no redesign). A first pass landed from separate work (`728fc3d`: shared tokens,
   full-width shells, admin overview, a stylesheet for the support panel). Whether it is complete cannot be judged
   from code; it needs eyes in a browser.
2. **One end-to-end test across the four portals, run once**: a fresh company account and a fresh student account
   walked through every feature once, then the admin panel and the support panel. Record what passed and what broke,
   fix what broke, re-run only that.
   - Real email is not set up (`EMAIL_USER` is empty in `.env`), so company registration cannot send its code.
   - The only existing way around that is `setMailSenderForTests` in `server/mail.js`. It works only with
     `NODE_ENV=test` and only inside the same process as the API (the server tests and
     `client/test/platform.spec.js` use it). It cannot capture mail from the API running on port 5000. The test has
     to start the API in its own process in test mode. Code validation is not touched; only delivery.
   - Admin and support accounts have to exist in whatever database the test uses.
3. **A person looking at the support panel in a browser.** The list is at the end of the support loop in the
   progress log (sign-in and the code step, narrow-screen menu and table, file downloads, the long screens). Session
   expiry is now covered by a test; Back in a fresh tab has no automated test.
4. **Not fixed, found in the bug-fix loop** (details in the progress log's closing entry):
   - The student, company and challenge record screens have no row cap; capping changes the response shape.
   - The Super Admin two-factor reset (`POST /admin/users/:id/two-factor/reset`) has no screen.
   - Switching two-factor off for yourself still needs email; with mail down only the Super Admin reset recovers it.

## Known gaps

- Real Gmail SMTP delivery has never been tested end to end. Nothing in the repository sends real mail today.
- No skill-assessment eligibility field exists in the schema (`server/eligibility.js` says there is no assessment
  gate), so the support panel shows nothing for it.
- The two admin screen fixes from contact loop 2 (role editor lists the support role; evaluator dropdowns skip
  support accounts) were checked by build only and never opened in a browser.

## Environment right now

- All four dev servers are running: public portal 3000, admin 4000, support panel 4001 and API 5000. The API was
  restarted after the port change and accepts sign-in from the panel on 4001.
