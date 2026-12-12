# Pending work

Checked against the code at commit `cab8612` (2026-12-12). Each point below was verified in the repository. Where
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
- Last full run, on the finished code: server suite 258 passed, 0 failed, 0 skipped; public, admin and support
  production builds pass.

## Pending

1. **Layout repair** across the public, student, company and admin portals (misaligned, not centred, not using the
   full width; alignment only, no redesign). Not started: no commit touches it. The problem is visual and cannot be
   confirmed from code.
2. **Bugs found along the way**, each as its own commit. Known and verified so far:
   - The shared sign-in code (`client/src/ui/states/http.js`) checks the session cookie straight after the first
     admin login step. For an admin account with two-factor on there is no cookie yet, so the code prompt looks
     unreachable in the admin panel. The support panel is handled; the admin path is not changed. Needs a browser
     to confirm.
3. **One full server suite and every production build, together**, after items 1 and 2.
4. **One end-to-end test across the four portals, run once**, after items 1 and 2: a fresh company account and a
   fresh student account walked through every feature once, then the admin panel and the support panel.
   - Real email is not set up (`EMAIL_USER` is empty in `.env`), so company registration cannot send its code.
   - The only existing way around that is `setMailSenderForTests` in `server/mail.js`. It works only with
     `NODE_ENV=test` and only inside the same process as the API (the server tests and
     `client/test/platform.spec.js` use it). It cannot capture mail from the API running on port 5000. The test has
     to start the API in its own process in test mode. Code validation is not touched; only delivery.
   - Admin and support accounts have to exist in whatever database the test uses.
5. **A person looking at the support panel in a browser.** The list is at the end of the progress log (sign-in and
   the code step, narrow-screen menu and table, file downloads, the long screens, session expiry, Back).

## Known gaps

- Real Gmail SMTP delivery has never been tested end to end. Nothing in the repository sends real mail today.
- No skill-assessment eligibility field exists in the schema (`server/eligibility.js` says there is no assessment
  gate), so the support panel shows nothing for it.
- The two admin screen fixes from contact loop 2 (role editor lists the support role; evaluator dropdowns skip
  support accounts) were checked by build only and never opened in a browser.

## Environment right now

- All four dev servers are running: public portal 3000, admin 4000, support panel 4001 and API 5000. The API was
  restarted after the port change and accepts sign-in from the panel on 4001.
