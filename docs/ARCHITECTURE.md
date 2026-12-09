# Project architecture

## Workspaces

| Directory | Workspace | Responsibility |
|---|---|---|
| `client/` | `@osf/client` | Public website, company portal and student portal |
| `admin/` | `@osf/admin` | Separate admin HTML/React entry, role-aware routes and admin screens |
| `server/` | `@osf/server` | Express API, authentication, MongoDB repositories and business rules |
| `shared/` | `@osf/shared` | Pure modules shared by server and frontends, including weighted scoring |
| `docs/` | — | Current API, database, policy and architecture documentation |

The root npm workspace owns startup orchestration. Admin source lives only in `admin/`; it imports shared client UI primitives through the explicit `@osf/client` package exports. Shared scoring is exported by `@osf/shared`. The public bundle does not import admin modules.

## Local development

Run these commands from the repository root:

```powershell
npm install
npm run dev
```

`npm run dev` starts all services together. Press Ctrl+C in that terminal to stop the root command and its child services.

| Service | URL | Workspace command |
|---|---|---|
| Public/company/student UI | `http://localhost:3000` | `npm run dev --workspace @osf/client` |
| Admin UI | `http://localhost:4000/admin/login` | `npm run dev --workspace @osf/admin` |
| API | `http://localhost:5000/api/health` | `npm run dev --workspace @osf/server` |

The two Vite applications load the root `.env` and proxy allowed API paths to `OSF_API_ORIGIN` (default `http://127.0.0.1:5000`). Public and admin Vite servers each reject the other portal's routes. The API separately enforces `APP_ORIGIN`, `ADMIN_APP_ORIGIN`, sessions and role authorization.

Copy `.env.example` to `.env` for a new local checkout, then configure a development MongoDB replica set, `MONGODB_DB`, `OTP_HMAC_SECRET`, and email settings only if local SMTP delivery is needed. Never use production credentials or data for local development. The existing local `.env` is ignored and must not be committed.

## Build and preview

```powershell
npm run build
npm run preview
npm run preview:admin
```

The public build is written to ignored `dist/`; the independent admin build is written to ignored `dist-admin/`. Host each artifact on its own origin and preserve the API route/origin restrictions described in [API_CONTRACT.md](API_CONTRACT.md).

## Data and transaction decisions

- MongoDB is the only database. `server/repositories/mongo/ensureIndexes.js` is the index definition source.
- Multi-document business operations require a replica set or sharded MongoDB deployment and use `g.transaction()`.
- The company's `evaluation_criteria` and evaluations remain separate from the OSF challenge rubric and OSF evaluations.
- Company-facing student views use explicit minimal DTOs. OSF-only evaluation notes and unpublished student feedback stay out of company routes.
- Demo account details and database backups live under Git-ignored `server/data/`; do not add them to commits.

See [FEATURE_DECISIONS.md](FEATURE_DECISIONS.md), [DATABASE.md](DATABASE.md), [API_CONTRACT.md](API_CONTRACT.md), [ENDPOINTS.md](ENDPOINTS.md) and [POLICIES.md](POLICIES.md) for current details.
