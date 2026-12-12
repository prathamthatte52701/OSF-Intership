import React, { useState } from 'react';
import PasswordInput from '@osf/client/ui/PasswordInput.jsx';
import { ErrorSummary, FormField, fieldErrors } from '@osf/client/ui/states/index.js';
import { useAction } from '@osf/client/workspace/UI.jsx';
import { mutate } from '@osf/client/workspace/api.js';
import './support.css';

// The panel's only writes are this sign-in, its one-time-code step and sign-out (doc §2, §6, §7).
export default function SupportLogin({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pendingToken, setPendingToken] = useState('');
  const [code, setCode] = useState('');
  const action = useAction();
  const { mine, rest } = fieldErrors(action.error, ['email', 'password']);

  const submit = (event) => {
    event.preventDefault();
    action.run(async () => {
      const result = await mutate('/support/auth/login', { email, password });
      if (result.twoFactorRequired) { setPendingToken(result.pendingToken); return; }
      await onLogin(result);
    }, '');
  };
  const verify = (event) => {
    event.preventDefault();
    action.run(async () => { await onLogin(await mutate('/support/auth/login/verify-2fa', { pendingToken, code })); }, '');
  };
  const busyLabel = (idle, busy) => (action.rateLimited ? `Try again in ${action.retryIn}s` : action.busy ? busy : idle);

  return (
    <div className="osf-auth-page support-portal">
      <aside className="osf-auth-aside">
        <span className="osf-auth-brand">
          <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
          <span>Contact &amp; Investigation</span>
        </span>
        <div className="osf-auth-copy">
          <span className="osf-auth-eyebrow">OSF Support</span>
          <h1>Understand a problem without changing a record.</h1>
          <p>
            Look up requests from students and companies, follow them to the records they concern, and see where
            something went wrong.
          </p>
          <ul className="osf-auth-points">
            <li>Read-only access to student, company, challenge, submission and evaluation records.</li>
            <li>Every record you open is written to the audit trail.</li>
          </ul>
        </div>
      </aside>
      <main className="osf-auth-main">
        <div className="osf-auth-card">
          <div className="osf-auth-head">
            <h2>Support sign in</h2>
            <p>Enter your OSF support account email and password.</p>
          </div>
          <ErrorSummary
            errors={{
              ...(action.error && !Object.keys(mine).length ? { _form: action.error.message } : {}),
              ...rest,
            }}
          />
          {pendingToken ? (
            <form className="osf-auth-form" onSubmit={verify}>
              <FormField label="Email verification code" inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
              <p>We sent a six-digit sign-in code to your email. It expires in five minutes.</p>
              <button type="submit" className="ap-btn ap-btn-primary" style={{ width: '100%', minHeight: 44 }} disabled={action.busy || action.rateLimited}>{busyLabel('Verify code', 'Verifying…')}</button>
              <button type="button" className="ap-btn ap-btn-outline" onClick={() => { setPendingToken(''); setCode(''); }}>Back to password</button>
            </form>
          ) : (
            <form className="osf-auth-form" onSubmit={submit}>
              <FormField label="Email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} error={mine.email} />
              <FormField label="Password" name="password" required error={mine.password} value={password} onChange={(e) => setPassword(e.target.value)}>
                <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </FormField>
              <button type="submit" className="ap-btn ap-btn-primary" style={{ width: '100%', minHeight: 44 }} disabled={action.busy || action.rateLimited}>{busyLabel('Sign in', 'Signing in…')}</button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
