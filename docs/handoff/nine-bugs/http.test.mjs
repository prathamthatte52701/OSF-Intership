import test from 'node:test';
import assert from 'node:assert/strict';

let version = 0;
async function fresh(t) {
  globalThis.window = new EventTarget();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
  const values = new Map();
  globalThis.sessionStorage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  return import(`../../../client/src/ui/states/http.js?check=${++version}`);
}
const flush = () => new Promise(resolve => setImmediate(resolve));
const disconnected = () => Promise.reject(new TypeError('Network unavailable'));

test('server-only outage recovers automatically without online event and never replays a write', async t => {
  const http = await fresh(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const unsubscribe = http.onNet(() => {});
  t.after(unsubscribe);
  let writes = 0, probes = 0;
  globalThis.fetch = (url, options) => {
    if (options?.method === 'POST') writes++;
    return disconnected();
  };
  for (let i = 0; i < 2; i++) await assert.rejects(http.osfFetch('/api/admin/challenges'), { code: 'NETWORK' });
  assert.equal(http.netState().online, false);
  await assert.rejects(http.osfFetch('/api/admin/challenges/x/close', { method: 'POST' }), { code: 'OFFLINE' });
  globalThis.fetch = async (url, options) => {
    if (url === '/api/health') { probes++; assert.equal(options.method, 'GET'); }
    if (options?.method === 'POST') writes++;
    return new Response('{}', { status: 200 });
  };
  t.mock.timers.tick(1000); await flush();
  assert.equal(http.netState().online, true);
  assert.equal(probes, 1); assert.equal(writes, 0);
  await http.osfFetch('/api/admin/challenges/x/close', { method: 'POST' });
  assert.equal(writes, 1, 'only the new manual mutation runs');
});

test('manual recovery is deduplicated; failed probes back off and stop after unsubscribe', async t => {
  const http = await fresh(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const unsubscribe = http.onNet(() => {});
  t.after(unsubscribe);
  let calls = 0;
  globalThis.fetch = () => { calls++; return disconnected(); };
  for (let i = 0; i < 2; i++) await http.osfFetch('/api/admin/challenges').catch(() => {});
  const initial = calls;
  for (const delay of [1000, 2000, 4000, 8000, 16000]) { t.mock.timers.tick(delay); await flush(); }
  assert.equal(calls - initial, 5);
  let finish;
  globalThis.fetch = () => { calls++; return new Promise(resolve => { finish = resolve; }); };
  const before = calls;
  const a = http.retryConnection(), b = http.retryConnection();
  assert.equal(calls - before, 1, 'concurrent retries share one probe');
  finish(new Response('{}', { status: 200 }));
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  unsubscribe(); const stopped = calls;
  t.mock.timers.tick(300000); await flush();
  assert.equal(calls, stopped);
});

test('HTTP authorization/server failures are reachable; timeout and cancellation retain distinct errors', async t => {
  const http = await fresh(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const status of [401, 403, 500]) {
    globalThis.fetch = async () => new Response('{}', { status });
    assert.equal((await http.osfFetch('/api/admin/challenges')).status, status);
    assert.equal(http.netState().online, true);
  }
  globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Cancelled', 'AbortError'));
    signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
  });
  const timed = http.osfFetch('/api/admin/challenges');
  t.mock.timers.tick(http.REQUEST_TIMEOUT_MS);
  await assert.rejects(timed, { code: 'TIMEOUT' });
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(http.osfFetch('/api/admin/challenges', { signal: ctl.signal }), { name: 'AbortError' });
  assert.equal(http.netState().online, true);
});
