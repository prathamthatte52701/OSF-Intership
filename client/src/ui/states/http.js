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

// Shared with the upload transport so XHR failures count toward the same offline detection.
export const reportNetworkFailure = () => networkFailed();
export const reportNetworkSuccess = () => networkOk();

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
export const roleOf = (url) =>
  String(url).includes('/api/admin/')
    ? 'admin'
    : String(url).includes('/api/student/')
      ? 'student'
      : String(url).includes('/api/support/')
        ? 'support'
        : 'company';
const isAuthCall = (url) =>
  /\/api\/(admin\/|student\/|support\/)?auth\//.test(String(url)) || /\/api\/registrations/.test(String(url));
const isSessionRead = url => /\/api\/(admin\/|student\/|support\/)?auth\/session(?:\?|$)/.test(String(url));
const identities = new Map();
const revisions = new Map();
const expiredRoles = new Set();
export const sessionIdentity = role => identities.get(role) || null;
export const hasEstablishedSession = role => identities.has(role);
export const sessionRevision = role => revisions.get(role) || 0;
export function clearLocalSession(role) {
  revisions.set(role, sessionRevision(role) + 1);
  identities.delete(role);
  expiredRoles.delete(role);
  try { sessionStorage.removeItem(`osf-authed-${role}`); } catch {}
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('osf:session-cleared', { detail: { role } }));
}

export async function osfFetch(url, options = {}) {
  const role = roleOf(url), revision = sessionRevision(role);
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
  let response;
  try {
    response = await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (outer?.aborted) throw error; // the caller cancelled on purpose
    if (timedOut) throw fail('The server took too long to answer.', 'TIMEOUT');
    networkFailed();
    throw fail('The connection dropped before we got an answer.', 'NETWORK');
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', forward);
  }
  networkOk();
  if (response.ok && method === 'GET' && isSessionRead(url) && revision === sessionRevision(role)) {
    const data = await response.clone().json().catch(() => ({}));
    const id = role === 'company' ? data.userId : data.email;
    if (!data.authenticated || typeof id !== 'string' || !id.trim()) throw fail('We could not verify the signed-in account. Sign in again.', 'SESSION_CHECK_FAILED');
    const identity = `${role}:${role === 'company' ? id : id.toLowerCase()}`;
    if (identity !== sessionIdentity(role)) revisions.set(role, sessionRevision(role) + 1);
    identities.set(role, identity);
    expiredRoles.delete(role);
  }
  // Verify the issued cookie through the same role's session route before treating a login as established.
  // An admin or support sign-in may stop at the one-time code; only a finished sign-in has a cookie to verify.
  const awaitingCode = response.ok && (role === 'admin' || role === 'support') && /\/api\/(admin|support)\/auth\/login$/.test(String(url)) && (await response.clone().json().catch(() => ({}))).twoFactorRequired === true;
  if (response.ok && !awaitingCode && /\/api\/(admin\/|student\/|support\/)?auth\/login$/.test(String(url))) {
    const verified = await osfFetch(String(url).replace(/login$/, 'session'), { credentials: 'include' });
    if (!verified.ok) return verified;
    revisions.set(role, sessionRevision(role) + 1);
  }
  if (response.ok && (role === 'admin' || role === 'support') && /\/api\/(admin|support)\/auth\/login\/verify-2fa$/.test(String(url))) revisions.set(role, sessionRevision(role) + 1);
  if (response.ok && /\/api\/(admin\/|student\/|support\/)?auth\/logout(?:-all)?$/.test(String(url))) clearLocalSession(role);
  if (response.ok && role === 'admin' && /\/admin\/auth\/change-password$/.test(String(url))) clearLocalSession(role);
  if (response.status === 401) {
    const handled = sessionEnded({ url, method, revision });
    response.sessionHandled = true;
    if (!handled && !isAuthCall(url) && typeof location !== 'undefined') {
      const login = role === 'company' ? '/login' : `/${role}/login`;
      if (location.pathname !== login) location.assign(`${login}?next=${encodeURIComponent(location.pathname + location.search)}`);
    }
  }
  return response;
}

// 401 on an authenticated call: if the user was signed in, ask the page for a sign-in dialog instead of leaving it.
export function sessionEnded({ url, method = 'GET', revision }) {
  if (isAuthCall(url) && !isSessionRead(url)) return false;
  const role = roleOf(url);
  if (revision !== undefined && revision !== sessionRevision(role)) return true;
  // The support panel has no in-page sign-in dialog (it may ask for a code); an ended session goes to its sign-in page.
  if (role === 'support' || !hasEstablishedSession(role) || typeof window === 'undefined' || !window.__osfSessionHost) return false;
  if (expiredRoles.has(role)) return true;
  expiredRoles.add(role);
  window.dispatchEvent(
    new CustomEvent('osf:session-expired', { detail: { role, method: method.toUpperCase(), url, identity: sessionIdentity(role) } }),
  );
  return true;
}
