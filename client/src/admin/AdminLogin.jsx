import React, { useState } from 'react';
import { Field, Feedback, useAction } from '../workspace/UI.jsx';
import { mutate } from '../workspace/api.js';

export default function AdminLogin({ go, onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction();
  const submit = (event) => {
    event.preventDefault();
    action.run(async () => {
      const result = await mutate('/admin/auth/login', { email, password });
      await onLogin(result);
    }, '');
  };
  return (
    <div className="auth-v2 ws-role-admin">
      <div className="auth-v2-brand">
        <a
          href="/admin/login"
          onClick={(event) => {
            event.preventDefault();
            go('/admin/login');
          }}
        >
          <img src="/landing/osf-brand.png" alt="OSF Admin" />
        </a>
        <span>Administration</span>
      </div>
      <main className="auth-v2-card narrow">
        <span className="ws-eyebrow">ADMIN CONSOLE</span>
        <h1>Welcome back.</h1>
        <p>Review responsibly. Keep the platform moving.</p>
        <form onSubmit={submit}>
          <Field
            label="Admin email"
            required
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Field
            label="Password"
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Feedback error={action.error} />
          <button className="ws-button" style={{ width: '100%' }} disabled={action.busy}>
            {action.busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p>Admin password recovery is managed through the secure local administrator CLI.</p>
      </main>
    </div>
  );
}
