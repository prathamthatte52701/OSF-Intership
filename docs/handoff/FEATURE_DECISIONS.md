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
- Final user-approved development fixtures are exactly 3 companies, 3 students and 1 admin; strong individual passwords stay in an ignored local credentials file. Backup and positive development identity precede replacement.
- Real Edge tests exercise the real Express app and isolated transactional MongoDB with SMTP stubs. They establish application behavior, not external email delivery or production hosting.
