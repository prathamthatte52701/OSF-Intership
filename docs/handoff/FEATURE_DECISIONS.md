# Feature decisions

- MongoDB remains the only database. Extend existing repositories; preserve authentication email architecture.
- Approval is separate from existing email verification `status`. Missing approval is pending, including legacy/demo companies.
- Major company identity fields: company name, country/state/city/PIN/address, representative full name/designation. Minor fields: description, domain, size, website, LinkedIn, logo, phone, PAN/MSME. Major changes require reapproval.
- Normal cookies have no Max-Age; server expiry 12h (admin 4h). Remember me 30d only for student/company.
- Company-facing student records use an explicit minimal allow-list; private access requires selection, student consent and admin approval.
- Critical new multi-document transitions require MongoDB transactions; fail closed on unsupported standalone deployments rather than falsely promise atomic capacity/consent/suspension.
- Policies are drafts for legal review, not verified legal advice. Technical study remains pending.
