import PasswordInput from '../ui/PasswordInput.jsx';
import React, { useState } from 'react';
import { studentApi } from './studentApi.js';
import { passwordRule, passwordValid, PasswordStrength } from './StudentSettings.jsx';
import { ErrorSummary, FormField, SuccessPanel, fieldErrors } from '../ui/states/index.js';
import { useAction } from '../workspace/UI.jsx';

export default function StudentForgotPasswordPage({ go, notify }) {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [localError, setLocalError] = useState('');
  const [info, setInfo] = useState('');
  const action = useAction();

  async function sendCode(event) {
    event.preventDefault();
    setLocalError('');
    setInfo('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim()))
      return setLocalError('Enter the email address you signed up with.');
    await action.run(async () => {
      const result = await studentApi.forgotPassword(email.trim());
      setInfo(result.message);
      setStep(2);
    }, '');
  }

  async function reset(event) {
    event.preventDefault();
    setLocalError('');
    if (!/^\d{6}$/.test(otp)) return setLocalError('Enter the six-digit code from your email.');
    if (!passwordValid(password)) return setLocalError(passwordRule);
    if (password !== confirmation) return setLocalError('The passwords do not match.');
    await action.run(async () => {
      await studentApi.resetPassword({ email: email.trim(), otp, newPassword: password });
      go('/student/login');
      notify('success', 'Password reset. Sign in with your new password.');
    }, '');
  }

  const { mine, rest } = fieldErrors(action.error, ['email', 'otp', 'newPassword']);
  const formErrors = {
    ...(localError ? { _local: localError } : {}),
    ...(action.error && !Object.keys(mine).length ? { _form: action.error.message } : {}),
    ...rest,
  };

  return (
    <div className="osf-auth-page student-portal">
      <aside className="osf-auth-aside">
        <a
          className="osf-auth-brand"
          href="/student/login"
          onClick={(event) => {
            event.preventDefault();
            go('/student/login');
          }}
        >
          <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
          <span>Student Portal</span>
        </a>
        <div className="osf-auth-copy">
          <span className="osf-auth-eyebrow">Account Recovery</span>
          <h1>Reset your student password.</h1>
          <p>
            We’ll send a six-digit verification code to your registered email address. The code
            expires after five minutes.
          </p>
        </div>
        <p className="osf-auth-foot">
          Need help? Contact OSF support at contact@ourstartupfreelancer.com.
        </p>
      </aside>
      <main className="osf-auth-main">
        <div className="osf-auth-card">
          <div className="osf-auth-head">
            <h2>{step === 1 ? 'Reset your password' : 'Enter your reset code'}</h2>
            <p>
              {step === 1
                ? 'We will email a six-digit code to your account address.'
                : 'Enter the code we emailed you and choose a new password.'}
            </p>
          </div>
          <ErrorSummary errors={formErrors} />
          {info && <SuccessPanel title={info} />}
          {step === 1 ? (
            <form onSubmit={sendCode} className="osf-auth-form" noValidate>
              <FormField
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                required
                max={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                error={mine.email}
              />
              <button
                className="sp-button sp-button-primary sp-button-wide"
                type="submit"
                disabled={action.busy || action.rateLimited}
              >
                {action.rateLimited
                  ? `Try again in ${action.retryIn}s`
                  : action.busy
                    ? 'Sending…'
                    : 'Send reset code'}
              </button>
            </form>
          ) : (
            <form onSubmit={reset} className="osf-auth-form" noValidate>
              <FormField
                label="Reset code"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                max={6}
                required
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                error={mine.otp}
              />
              <FormField
                label="New password"
                name="newPassword"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                error={mine.newPassword}
              >
                <PasswordInput
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  maxLength={128}
                />
              </FormField>
              <PasswordStrength value={password} />
              <FormField
                label="Confirm new password"
                name="confirmation"
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              >
                <PasswordInput
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  maxLength={128}
                />
              </FormField>
              <button
                className="sp-button sp-button-primary sp-button-wide"
                type="submit"
                disabled={action.busy || action.rateLimited}
              >
                {action.rateLimited
                  ? `Try again in ${action.retryIn}s`
                  : action.busy
                    ? 'Resetting…'
                    : 'Reset password'}
              </button>
            </form>
          )}
          <div className="osf-auth-links">
            <a
              href="/student/login"
              onClick={(event) => {
                event.preventDefault();
                go('/student/login');
              }}
            >
              ← Back to sign in
            </a>
            {step === 2 && (
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setLocalError('');
                  setOtp('');
                  action.clear();
                }}
              >
                Use a different email or resend
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
