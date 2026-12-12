import test from 'node:test';
import { createServer } from 'node:http';
import { useThrowawayDb } from './mongo.js';
import { newId, newSecret, sha256 } from '../security.js';

export async function adminHarness() {
  process.env.NODE_ENV = 'test';
  process.env.OTP_HMAC_SECRET ||= 'admin-foundation-test-secret-at-least-32';
  const conn = await useThrowawayDb(), db = conn.db;
  const { app, closeDatabase } = await import('../index.js');
  app.set('trust proxy', 'loopback');
  const server = createServer(app); await new Promise(r => server.listen(0, '127.0.0.1', r));
  test.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); await closeDatabase(); await conn.drop(); });
  let ip = 0;
  async function api(path, { method = 'GET', cookie, body, rawBody, headers = {} } = {}) {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}), ...headers }, ...(rawBody !== undefined ? { body: rawBody } : body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await res.text(); let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: res.status, body: parsed, text, setCookie: res.headers.get('set-cookie'), headers: Object.fromEntries(res.headers) };
  }
  async function admin(role = 'SUPER_ADMIN', accountStatus = 'ACTIVE') {
    const id = newId(), token = newSecret();
    await db.collection('admin_users').insertOne({ _id: id, email: `${id}@example.test`, full_name: `Admin ${id}`, role, account_status: accountStatus });
    await db.collection('admin_sessions').insertOne({ _id: newId(), admin_id: id, token_hash: sha256(token), expires_at: Date.now() + 3600000 });
    return { id, cookie: `osf_admin_session=${token}` };
  }
  return { conn, db, api, admin };
}
