import React, { useState } from 'react';
import PasswordInput from '../ui/PasswordInput.jsx';
import { ErrorSummary, FormField, fieldErrors } from '../ui/states/index.js';
import { useAction } from '../workspace/UI.jsx';
import { mutate } from '../workspace/api.js';

export default function AdminLogin({ go, onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction();
  const { mine, rest } = fieldErrors(action.error, ['email', 'password']);

  const submit = (event) => {
    event.preventDefault();
    action.run(async () => {
      const result = await mutate('/admin/auth/login', { email, password });
      await onLogin(result);
    }, '');
  };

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
          <form className="osf-auth-form" onSubmit={submit}>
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
          </form>
        </div>
      </main>
    </div>
  );
}
