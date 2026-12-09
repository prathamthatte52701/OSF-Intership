# Feature decisions

- MongoDB remains the only database. Extend existing repositories; preserve authentication email architecture.
- Approval is separate from existing email verification `status`. Missing approval is pending, including legacy/demo companies.
- Major company identity fields: company name, country/state/city/PIN/address, representative full name/designation. Minor fields: description, domain, size, website, LinkedIn, logo, phone, PAN/MSME. Major changes require reapproval.
- Normal cookies have no Max-Age; server expiry 12h (admin 4h). Remember me 30d only for student/company.
- Company-facing student records use an explicit minimal allow-list; private access requires selection, student consent and admin approval.
- Critical new multi-document transitions require MongoDB transactions; fail closed on unsupported standalone deployments rather than falsely promise atomic capacity/consent/suspension.
- Policies are dated public release documents; independent legal review remains an owner check. Technical study remains pending.

- Major identity reapproval and administrative suspension both hold participant work. Active challenges need explicit admin resumption; closed tasks regain remaining time without reopening applications.
- Company/student password changes issue a replacement session cookie and revoke all old tokens atomically. Login serializes a verified password hash with resets. Admin changes revoke every session.
- General request limits grant the higher session bucket only after checking an unexpired server-side session, including admin. Failed sign-in limits are separate.
- Weighted performance charts use a fixed 100-point scale. Daily analytics are UTC; an inclusive date-only end includes the full day. Direct selection does not invent shortlist history.
- The current isolated development database contains three admins, three companies and five students. Its shared demo password and account inventory stay in ignored `server/data/` files; never commit them. Backups and positive development-database identity are required before any later cleanup.
- Real Edge tests exercise the real Express app and isolated transactional MongoDB with SMTP stubs. They establish application behavior, not external email delivery or production hosting.
- Public/company/student and admin frontends are separate npm workspaces and origins. Admin code is sourced only from `admin/`; reusable UI primitives are exported from `@osf/client`, and backend/frontend scoring logic comes from `@osf/shared`.
