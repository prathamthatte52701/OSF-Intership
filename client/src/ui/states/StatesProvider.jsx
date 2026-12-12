import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { netState, onNet, retryConnection, sessionIdentity } from './http.js';
import { useDialog } from '../useDialog.js';
import PasswordInput from '../PasswordInput.jsx';
import { request } from '../../workspace/api.js';
import { useAction } from '../../workspace/UI.jsx';

const Ctx = createContext({ toast: () => {}, online: true });
export const useStates = () => useContext(Ctx);
export const useToast = () => useContext(Ctx).toast;

const LOGIN = {
  admin: { path: '/admin/auth/login', id: 'Admin email', key: 'email', type: 'email' },
  student: { path: '/student/auth/login', id: 'Email address', key: 'email', type: 'email' },
  company: { path: '/auth/login', id: 'OSF User ID', key: 'userId', type: 'text' },
};

export function StatesProvider({ children }) {
  const [net, setNet] = useState(netState()),
    [shells, setShells] = useState(0),
    [toasts, setToasts] = useState([]),
    [session, setSession] = useState(null);
  const id = useRef(0);
  useEffect(() => onNet(setNet), []);
  useEffect(() => {
    document.documentElement.classList.toggle('osf-offline', !net.online);
  }, [net.online]);
  useEffect(() => {
    document.documentElement.classList.toggle('osf-session-locked', Boolean(session));
    return () => document.documentElement.classList.remove('osf-session-locked');
  }, [session]);
  const registerShell = useCallback(() => {
    setShells((n) => n + 1);
    return () => setShells((n) => n - 1);
  }, []);
  useEffect(() => {
    window.__osfSessionHost = true;
    const open = (e) => setSession((s) => s || e.detail);
    const cleared = (e) => {
      const current = location.pathname.startsWith('/admin') ? 'admin' : location.pathname.startsWith('/student') ? 'student' : location.pathname.startsWith('/support') ? 'support' : 'company';
      if (current === e.detail.role) location.replace(current === 'company' ? '/login' : `/${current}/login`);
    };
    window.addEventListener('osf:session-expired', open);
    window.addEventListener('osf:session-cleared', cleared);
    return () => {
      window.__osfSessionHost = false;
      window.removeEventListener('osf:session-expired', open);
      window.removeEventListener('osf:session-cleared', cleared);
    };
  }, []);
  useEffect(() => {
    if (net.online) return;
    const back = () =>
      toast({ kind: 'success', message: 'You are back online. Pages are refreshing.' });
    window.addEventListener('osf:online', back, { once: true });
    return () => window.removeEventListener('osf:online', back);
  }, [net.online]);
  const toast = useCallback((t) => {
    const key = ++id.current;
    setToasts((list) => [...list.slice(-2), { key, ...t }]);
    return key;
  }, []);
  const dismiss = useCallback((key) => setToasts((list) => list.filter((t) => t.key !== key)), []);
  return (
    <Ctx.Provider
      value={{
        toast,
        dismiss,
        registerShell,
        shells,
        toasts,
        online: net.online,
        lastOk: net.lastOk,
        session,
        closeSession: () => setSession(null),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

// Renders the shared overlays. Portal shells put it inside their root, so the theme variables apply.
export function StatesHost({ className = '', shell = false }) {
  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  const { toasts, dismiss, online, lastOk, session, closeSession, registerShell, shells } =
    useContext(Ctx);
  useEffect(() => (shell && registerShell ? registerShell() : undefined), [shell]);
  if (!shell && shells > 0) return null;
  return (
    <div className={`osf-st-host ${className}`}>
      {!online && (
        <div className="osf-offline-strip" role="status" aria-live="polite">
          <b>You are offline.</b>
          <span>
            {' '}
            What you see was last updated{' '}
            {new Date(lastOk).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.
            Changes are paused until the connection returns.
          </span>
          <button type="button" className="osf-btn" disabled={retrying} onClick={async () => {
            setRetrying(true);
            try { setRetryFailed(!await retryConnection()); }
            finally { setRetrying(false); }
          }}>{retrying ? 'Checking connection…' : 'Retry connection'}</button>
          {retryFailed && <span>Connection is still unavailable. Try again shortly.</span>}
        </div>
      )}
      <div className="osf-toasts" aria-live="polite">
        {toasts.map((t) => (
          <Toast key={t.key} t={t} dismiss={() => dismiss(t.key)} />
        ))}
      </div>
      {session && <SessionExpiredDialog info={session} close={closeSession} />}
    </div>
  );
}

function Toast({ t, dismiss }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(dismiss, 5000);
    return () => clearTimeout(timer);
  }, [paused]);
  return (
    <div
      className={`osf-toast osf-${t.kind === 'error' ? 'critical' : 'success'}`}
      role={t.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <span>{t.message}</span>
      <button type="button" aria-label="Dismiss" onClick={dismiss}>
        ×
      </button>
    </div>
  );
}

// Same-account recovery retains the mounted page. A mutation is never retried automatically.
function SessionExpiredDialog({ info, close }) {
  const ref = useDialog({ onCancel: () => {}, initialFocus: 'input' });
  const cfg = LOGIN[info.role] || LOGIN.company;
  const [id, setId] = useState(''),
    [pw, setPw] = useState(''),
    [rememberMe, setRememberMe] = useState(false);
  const action = useAction();
  async function submit(e) {
    e.preventDefault();
    await action.run(async () => {
      await request(cfg.path, {
        method: 'POST',
        body: { [cfg.key]: id.trim(), password: pw, ...(info.role === 'admin' ? {} : { rememberMe }) },
      });
      setPw('');
      if (!info.identity || info.identity !== sessionIdentity(info.role)) {
        // Keep the old page masked until a fresh document clears all previous-account state.
        location.replace(info.role === 'company' ? '/dashboard' : info.role === 'student' ? '/student/dashboard' : '/admin');
        return;
      }
      close();
      window.dispatchEvent(new Event('osf:session-restored'));
    }, '');
  }
  return (
    <div className="osf-backdrop">
      <form
        className="osf-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="osf-sess-title"
        ref={ref}
        onSubmit={submit}
        onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } }}
      >
        <h2 id="osf-sess-title">Your session ended</h2>
        <p>Sign in with the same account to keep your unsaved work. Signing in with another account opens a fresh workspace.</p>
        {info.method !== 'GET' && (
          <p className="osf-note" role="status">
            Your last change may not have been saved. After signing in, check the page and submit
            again. We do not resend it for you.
          </p>
        )}
        <label className="osf-field">
          <span>{cfg.id}</span>
          <input
            type={cfg.type}
            required
            autoComplete="username"
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
        </label>
        <label className="osf-field">
          <span>Password</span>
          <PasswordInput
            required
            autoComplete="current-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </label>
        {info.role !== 'admin' && <label className="osf-remember">
          <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} /> Remember me
        </label>}
        {action.error && (
          <p role="alert" className="osf-inline-error">
            {action.error.message}
          </p>
        )}
        <button type="submit" className="osf-btn osf-btn-primary" disabled={action.busy}>
          {action.busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
