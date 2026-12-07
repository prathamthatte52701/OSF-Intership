// One fetch layer for every portal: hard timeout, offline guard, network monitor and session events.
const listeners = new Set();
let online = typeof navigator === 'undefined' || navigator.onLine !== false;
let failures = 0;
let lastOk = Date.now();
let recoveryTimer = null;
let recoveryDelay = 1000;
let probe = null;
let probeController = null;

function stopRecovery() {
  clearTimeout(recoveryTimer);
  recoveryTimer = null;
}
function scheduleRecovery() {
  if (online || !listeners.size || recoveryTimer || probe || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  recoveryTimer = setTimeout(() => {
    recoveryTimer = null;
    void retryConnection();
  }, recoveryDelay);
}

export const netState = () => ({ online, lastOk });
export function onNet(fn) {
  listeners.add(fn);
  scheduleRecovery();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) { stopRecovery(); probeController?.abort(); }
  };
}
const emit = () => listeners.forEach((fn) => fn({ online, lastOk }));
function set(next) {
  if (next === online) return;
  online = next;
  emit();
  window.dispatchEvent(new Event(next ? 'osf:online' : 'osf:offline'));
  if (next) stopRecovery();
  else scheduleRecovery();
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void retryConnection();
  });
  window.addEventListener('offline', () => set(false));
}

// navigator.onLine can lie on captive networks, so repeated network-level failures also count as offline.
const networkFailed = () => {
  failures += 1;
  if (failures >= 2) set(false);
};
const networkOk = () => {
  failures = 0;
  recoveryDelay = 1000;
  lastOk = Date.now();
  if (!online) set(true);
  else emit();
};

// Reachability only: this safe GET never retries an application mutation. HTTP errors
// prove the server is reachable; authorization and application errors keep their own handling.
export async function retryConnection() {
  if (probe) return probe;
  stopRecovery();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const controller = new AbortController();
  probeController = controller;
  const timeout = setTimeout(() => controller.abort(), 5000);
  probe = (async () => {
    try {
      await fetch('/api/health', { method: 'GET', credentials: 'include', cache: 'no-store', signal: controller.signal });
      networkOk();
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
      probeController = null;
    }
  })();
  try { return await probe; }
  finally {
    probe = null;
    if (!online) recoveryDelay = Math.min(recoveryDelay * 2, 30000);
    scheduleRecovery();
  }
}

export const REQUEST_TIMEOUT_MS = 30000;
const fail = (message, code) => Object.assign(new Error(message), { code, status: 0 });
const roleOf = (url) =>
  String(url).includes('/api/admin/')
    ? 'admin'
    : String(url).includes('/api/student/')
      ? 'student'
      : 'company';
const isAuthCall = (url) =>
  /\/api\/(admin\/|student\/)?auth\//.test(String(url)) || /\/api\/registrations/.test(String(url));

export async function osfFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && !online)
    throw fail('You are offline. Changes are paused until the connection returns.', 'OFFLINE');
  const controller = new AbortController();
  const outer = options.signal;
  const forward = () => controller.abort();
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener('abort', forward);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    networkOk();
    if (response.ok && !isAuthCall(url)) sessionStorage.setItem(`osf-authed-${roleOf(url)}`, '1');
    return response;
  } catch (error) {
    if (outer?.aborted) throw error; // the caller cancelled on purpose
    if (timedOut) throw fail('The server took too long to answer.', 'TIMEOUT');
    networkFailed();
    throw fail('The connection dropped before we got an answer.', 'NETWORK');
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', forward);
  }
}

// 401 on an authenticated call: if the user was signed in, ask the page for a sign-in dialog instead of leaving it.
export function sessionEnded({ url, method = 'GET', code }) {
  if (isAuthCall(url)) return false;
  const role = roleOf(url);
  const wasSignedIn =
    code === 'SESSION_EXPIRED' || sessionStorage.getItem(`osf-authed-${role}`) === '1';
  if (!wasSignedIn || !window.__osfSessionHost) return false;
  window.dispatchEvent(
    new CustomEvent('osf:session-expired', { detail: { role, method: method.toUpperCase(), url } }),
  );
  return true;
}
