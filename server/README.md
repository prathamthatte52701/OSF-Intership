# OSF server

Local ports: public student/company UI 3000, independent admin UI 4000, Express API 5000. Set `APP_ORIGIN=http://localhost:3000` and `ADMIN_APP_ORIGIN=http://localhost:4000`; browser mutations from the wrong role origin are rejected. Root `npm run dev` starts all three processes. See the root README for the two separate UI builds and hosting requirements.

Express + MongoDB API. Copy `.env.example` to `.env` (repo root) for local configuration; `MONGODB_URI` is required.

## Rate limiting

- Failed logins: 10 per 15 minutes per IP + attempted identifier; a successful login resets the count.
- General: 600 requests / 15 min per signed-in session (hashed cookie), 100 / 15 min per IP when anonymous.
- Exempt: `/api/health`, `/api/auth/session`, `/api/student/auth/session`, `/api/admin/auth/session`.
- Every 429 is JSON `{ "error": "..." }` with a `Retry-After` header (seconds).

### `TRUST_PROXY`

Set `TRUST_PROXY` to the number of reverse-proxy hops in front of the API (for example `1`). Leave it unset in
development. Without it, everyone behind one proxy shares a single IP bucket; set it only when a proxy you control
sets `X-Forwarded-For`, otherwise clients can spoof their IP.

## Database (MongoDB)

MongoDB is the only database. There is no driver switch and no SQL.

| Variable | Default | Meaning |
| --- | --- | --- |
| `MONGODB_URI` | - | Required connection string. Never commit it; keep it in `.env`. |
| `MONGODB_DB` | database in the URI, else `test` | Optional database name override |

Code lives in `server/repositories/mongo/`, one repository per route group (`auth`, `challenges`, `student`, `applications`,
`assessments`), plus `maintenance` (used only by the seed script). `ensureIndexes.js` defines the collection indexes and
runs idempotently at startup. Legacy-status migration and seat-counter repair are separate operator scripts documented
in the root README; they are not automatic startup work. Documents keep snake_case field names and use string `_id` values.

### Demo data

`npm run seed:demo` (dry run) / `npm run seed:demo -- --yes` wipes **every collection** of the configured database and loads
the demo dataset. It refuses to run with `NODE_ENV=production`. Before wiping it dumps each collection as JSON to
`server/data/backups/<timestamp>/`; the credentials are written to `server/data/demo-credentials.txt` (both ignored by Git).
Point it at a development database only.

### Transactions

At connect time `connectMongo` sends `hello` to detect replica-set or `mongos` support. Accepting challenges, OSF
evaluation, cross-questioning, shortlisting, company-stage changes and transactional expiry/release require that support.
A standalone server logs a warning and those transactional operations return503 with README setup guidance. Only older
operations that explicitly implement conditional/idempotent fallbacks retain them; there is no FRD transaction fallback.
See the root README's local replica-set instructions.

### MongoDB Atlas

- Atlas > Network Access: add the IP of the machine/host running the API (or your CIDR range). Connections from other IPs time out.
- Atlas clusters are replica sets, so the transaction path is used.
- Special characters in the connection-string password (`@ : / ? # %`) must be URL-encoded, e.g. `p@ss/word` -> `p%40ss%2Fword`.
- Tests: run `npm test --workspace @osf/server` from the repository root. The parent runner starts one shared real `MongoMemoryReplSet` (WiredTiger) when no process `MONGODB_URI` is supplied; an explicit test-only URI wins. Each DB-backed file uses a disposable `osf_test_<random>` database and the server stops afterwards. Normal full runs must have zero skips. Direct `node --test` bypasses this setup and can still skip tests; use the npm command. One additional real standalone fixture verifies unsupported transactional features return actionable503. See the root README for setup and verification details.
