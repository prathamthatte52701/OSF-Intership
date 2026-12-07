import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = new EventTarget();
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = { pathname: '/dashboard/company', search: '', assign() {} };
const http = await import('../../../client/src/ui/states/http.js');
const { uploadRequest, UPLOAD_TIMEOUT_MS } = await import('../../../client/src/ui/states/upload.js');
const file = new Blob(['upload contents'], { type: 'text/plain' });

class XHR {
  static requests = [];
  upload = {};
  headers = {};
  responseHeaders = {};
  aborts = 0;
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader(k, v) { this.headers[k.toLowerCase()] = v; }
  getResponseHeader(k) { return this.responseHeaders[k.toLowerCase()] || null; }
  send(body) { this.body = body; XHR.requests.push(this); }
  abort() { this.aborts++; this.onabort?.(); }
  progress(loaded, total) { this.upload.onprogress?.({ lengthComputable: true, loaded, total }); }
  finish(status, response, headers = {}) { this.status = status; this.response = response; this.responseHeaders = headers; this.onload?.(); }
}
test.beforeEach(() => {
  globalThis.XMLHttpRequest = XHR;
  XHR.requests = [];
  navigator.onLine = true;
  http.reportNetworkSuccess();
  window.__osfSessionHost = false;
});

test('binary upload keeps method, credentials, content headers, native progress and bounded timeout', async () => {
  const progress = [];
  const pending = uploadRequest('/api/student/applications/a/file', file, { method: 'PUT', headers: { 'X-File-Name': 'work.txt' }, onProgress: p => progress.push(p) });
  const xhr = XHR.requests[0];
  assert.equal(xhr.method, 'PUT'); assert.equal(xhr.withCredentials, true); assert.equal(xhr.responseType, 'json');
  assert.equal(xhr.timeout, UPLOAD_TIMEOUT_MS); assert.ok(xhr.timeout > 0 && xhr.timeout <= 120000);
  assert.equal(xhr.headers['content-type'], 'text/plain'); assert.equal(xhr.headers['x-file-name'], 'work.txt');
  assert.equal(xhr.body, file);
  xhr.progress(2, 8); xhr.progress(8, 8); xhr.finish(201, { file: { id: 'saved-file' } });
  assert.deepEqual(await pending, { file: { id: 'saved-file' } });
  assert.deepEqual(progress.slice(-2), [25, 100]);
});

test('offline upload is refused without XHR and reconnection never replays it', async () => {
  http.reportNetworkFailure(); http.reportNetworkFailure();
  await assert.rejects(uploadRequest('/api/company/logo', file), { code: 'OFFLINE' });
  assert.equal(XHR.requests.length, 0);
  http.reportNetworkSuccess(); assert.equal(XHR.requests.length, 0);
  const pending = uploadRequest('/api/company/logo', file, { method: 'PUT' });
  XHR.requests[0].finish(200, { logoUrl: '/api/company/logo' });
  await pending; assert.equal(XHR.requests.length, 1);
});

test('network failure, timeout and cancellation stay distinct and clean up progress/listeners', async () => {
  let pending = uploadRequest('/api/company/logo', file);
  let rejection = assert.rejects(pending, error => error.code === 'NETWORK' && error.ambiguous === true);
  XHR.requests.at(-1).onerror(); await rejection;
  http.reportNetworkSuccess();
  pending = uploadRequest('/api/company/logo', file);
  rejection = assert.rejects(pending, error => error.code === 'TIMEOUT' && error.ambiguous === true);
  XHR.requests.at(-1).ontimeout(); await rejection;
  assert.equal(http.netState().online, true, 'timeout is not browser offline');
  const ctl = new AbortController(), progress = [];
  pending = uploadRequest('/api/company/logo', file, { signal: ctl.signal, onProgress: p => progress.push(p) });
  const xhr = XHR.requests.at(-1);
  xhr.progress(1, 4);
  rejection = assert.rejects(pending, { code: 'CANCELLED' });
  ctl.abort(); await rejection;
  const count = progress.length; xhr.progress(4, 4);
  assert.equal(progress.length, count); assert.equal(http.netState().online, true);
  const pre = new AbortController(); pre.abort(); const before = XHR.requests.length;
  await assert.rejects(uploadRequest('/api/company/logo', file, { signal: pre.signal }), { code: 'CANCELLED' });
  assert.equal(XHR.requests.length, before);
});

test('upload HTTP validation, permission, size and rate errors retain all server metadata', async () => {
  for (const [status, code] of [[400, 'VALIDATION_FAILED'], [403, 'PERMISSION_DENIED'], [404, 'NOT_FOUND'], [409, 'CONFLICT'], [413, 'TOO_LARGE'], [429, 'RATE_LIMITED'], [500, 'SERVER_ERROR']]) {
    const payload = { error: 'Useful upload error', code, fields: { file: 'Rejected file' }, requestId: 'upload-check', next: 'Review the file.', retryAfterSeconds: 2 };
    const pending = uploadRequest('/api/company/logo', file);
    const rejection = assert.rejects(pending, error => {
      assert.equal(error.status, status); assert.equal(error.code, code); assert.deepEqual(error.fields, payload.fields);
      assert.equal(error.requestId, payload.requestId); assert.equal(error.next, payload.next); assert.equal(error.retryAfterSeconds, 2);
      return true;
    });
    XHR.requests.at(-1).finish(status, payload, { 'retry-after': '2' });
    await rejection; assert.equal(http.netState().online, true);
  }
});

test('upload401 uses the existing identity-bound recovery and never resends after login', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; http.clearLocalSession('company'); });
  globalThis.fetch = async () => new Response('{"authenticated":true,"userId":"upload-owner"}', { status: 200 });
  await http.osfFetch('/api/auth/session');
  window.__osfSessionHost = true;
  const events = [], listener = e => events.push(e.detail);
  window.addEventListener('osf:session-expired', listener);
  t.after(() => window.removeEventListener('osf:session-expired', listener));
  const pending = uploadRequest('/api/company/logo', file, { method: 'PUT' });
  const rejection = assert.rejects(pending, { status: 401, code: 'SESSION_EXPIRED' });
  XHR.requests[0].finish(401, { error: 'Sign in again.', code: 'SESSION_EXPIRED' });
  await rejection; assert.equal(events.length, 1); assert.equal(events[0].identity, 'company:upload-owner');
  await http.osfFetch('/api/auth/login', { method: 'POST', body: '{}' });
  window.dispatchEvent(new Event('osf:session-restored'));
  assert.equal(XHR.requests.length, 1);
});

test('a late upload401 from a superseded cookie does not reopen recovery', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; http.clearLocalSession('company'); });
  globalThis.fetch = async () => new Response('{"authenticated":true,"userId":"same-owner"}', { status: 200 });
  await http.osfFetch('/api/auth/session'); window.__osfSessionHost = true;
  let count = 0; const listener = () => count++;
  window.addEventListener('osf:session-expired', listener);
  t.after(() => window.removeEventListener('osf:session-expired', listener));
  const pending = uploadRequest('/api/company/logo', file);
  await http.osfFetch('/api/auth/login', { method: 'POST', body: '{}' });
  const rejection = assert.rejects(pending, { status: 401 });
  XHR.requests[0].finish(401, { error: 'Old session ended.', code: 'SESSION_EXPIRED' });
  await rejection; assert.equal(count, 0);
});

test('an incomplete successful upload response is ambiguous rather than a false success', async () => {
  const pending = uploadRequest('/api/company/logo', file);
  const rejection = assert.rejects(pending, error => error.code === 'INVALID_RESPONSE' && error.ambiguous === true);
  XHR.requests[0].finish(200, null);
  await rejection; assert.equal(http.netState().online, true);
});
