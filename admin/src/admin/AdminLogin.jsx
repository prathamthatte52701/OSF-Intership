import React, { useState } from 'react';
import PasswordInput from '@osf/client/ui/PasswordInput.jsx';
import { ErrorSummary, FormField, fieldErrors } from '@osf/client/ui/states/index.js';
import { useAction } from '@osf/client/workspace/UI.jsx';
import { mutate } from '@osf/client/workspace/api.js';
import './admin.css';

export default function AdminLogin({ go, onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pendingToken,setPendingToken]=useState('');
  const [code,setCode]=useState('');
  const action = useAction();
  const { mine, rest } = fieldErrors(action.error, ['email', 'password']);

  const submit = (event) => {
    event.preventDefault();
    action.run(async () => {
      const result = await mutate('/admin/auth/login', { email, password });
      if(result.twoFactorRequired){setPendingToken(result.pendingToken);return;}
      await onLogin(result);
    }, '');
  };
  const verify=event=>{event.preventDefault();action.run(async()=>{const result=await mutate('/admin/auth/login/verify-2fa',{pendingToken,code});await onLogin(result);},'');};

  return (
    <div className="osf-auth-page admin-portal">
      <aside className="osf-auth-aside">
        <a
          className="osf-auth-brand"
          href="/admin/login"
          onClick={(event) => {
            event.preventDefault();
            go('/admin/login');
          }}
        >
          <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
          <span>Administration</span>
        </a>
        <div className="osf-auth-copy">
          <span className="osf-auth-eyebrow">OSF Governance Console</span>
          <h1>Oversight, privacy, and platform integrity.</h1>
          <p>
            Review company registrations, monitor live challenges, govern student data consent, and
            audit every administrative action.
          </p>
          <ul className="osf-auth-points">
            <li>Dedicated origin-isolated administrator session (up to 4 hours).</li>
            <li>Two-step student privacy consent &amp; release verification.</li>
            <li>Read-only application oversight and audited CSV exports.</li>
          </ul>
        </div>
        <p className="osf-auth-foot">
          Admin password recovery is managed through the secure local administrator CLI.
        </p>
      </aside>
      <main className="osf-auth-main">
        <div className="osf-auth-card">
          <div className="osf-auth-head">
            <h2>Admin sign in</h2>
            <p>Enter your administrator email and password to open the console.</p>
          </div>
          <ErrorSummary
            errors={{
              ...(action.error && !Object.keys(mine).length ? { _form: action.error.message } : {}),
              ...rest,
            }}
          />
            {pendingToken ? <form className="osf-auth-form" onSubmit={verify}><FormField label="Email verification code" inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))}/><p>We sent a six-digit sign-in code to your administrator email. It expires in five minutes.</p><button type="submit" className="ap-btn ap-btn-primary" style={{width:'100%',minHeight:44}} disabled={action.busy||action.rateLimited}>{action.rateLimited?`Try again in ${action.retryIn}s`:action.busy?'Verifying…':'Verify code'}</button><button type="button" className="ap-btn ap-btn-outline" onClick={()=>{setPendingToken('');setCode('');}}>Back to password</button></form> : <form className="osf-auth-form" onSubmit={submit}>
            <FormField
              label="Admin email"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={mine.email}
            />
            <FormField
              label="Password"
              name="password"
              required
              error={mine.password}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            >
              <PasswordInput
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </FormField>
            <button
              type="submit"
              className="ap-btn ap-btn-primary"
              style={{ width: '100%', minHeight: 44 }}
              disabled={action.busy || action.rateLimited}
            >
              {action.rateLimited
                ? `Try again in ${action.retryIn}s`
                : action.busy
                  ? 'Signing in…'
                  : 'Sign in'}
            </button>
          </form>}
        </div>
      </main>
    </div>
  );
}
