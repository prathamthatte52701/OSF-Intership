# API contract — in progress

Base `/api`; JSON errors `{ "error": "..." }`. Session cookies are HTTP-only, SameSite=Lax, Secure in production. Never return raw session tokens. 400 validation, 401 unauthenticated, 403 forbidden, 404 absent/not owned, 409 transition/conflict, 413 size, 429 throttled.

Existing routes: `server/index.js` (company auth/profile) and `server/platform.js` (student auth/profile/projects, challenges, applications/submissions, assessments, talent/saved students).

This contract will be expanded per phase; it does not yet describe a completed V2 backend. Frontend integration belongs to Prompt 02.

## Registration V2

`GET /registration-options`: standardized industries, company sizes, current policy versions and India country/calling-code metadata. `GET /policies`: versions, draft flag and policy content for legal review.

`POST /registrations` keeps existing India company/address/contact/email/PAN/MSME fields and additionally requires `industry`, `companySize`, `description` (20–2000), `designation` (2–100), `phone`, `termsAccepted: true`, `privacyAccepted: true`, and matching `termsVersion`/`privacyVersion`. `industryOther` required for Other. `website`/`linkedin` optional HTTP(S), no embedded credentials; LinkedIn restricted to company URLs. Address lines max 200. Acceptance timestamp comes from the server. Email remains case-insensitively unique; normalized company name is indexed for admin duplicate review, not rejected for similarity.

`PUT /company/logo` (company session, approval not required): raw PNG/JPEG/WebP, matching MIME/signature, max 2MB. `GET /company/logo`: authenticated own image; private/no-store. Stored in `company_logos`, no publicly guessed file path. Existing OTP/setup/login endpoints unchanged. Prompt 02 must replace old registration inputs with this contract; no legacy registration bypass.
