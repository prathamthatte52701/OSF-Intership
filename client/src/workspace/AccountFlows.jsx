import React, { useEffect, useState } from 'react';
import { request, mutate, useResource } from './api.js';
import { Field, Select, Feedback, Resource, useAction } from './UI.jsx';
import PasswordInput from '../ui/PasswordInput.jsx';
import { ErrorSummary, FormField, SuccessPanel, fieldErrors } from '../ui/states/index.js';
import './policy.css';
import {
  INDIAN_STATES,
  citiesForState,
  normalizeIndianPhone,
  validateIndiaFields,
} from '../india.js';
import './workspace.css';
const empty = {
  companyName: '',
  industry: '',
  industryOther: '',
  companySize: '',
  description: '',
  website: '',
  linkedin: '',
  contactName: '',
  designation: '',
  email: '',
  phone: '',
  country: 'India',
  countryCode: 'IN',
  state: '',
  city: '',
  postal: '',
  address1: '',
  address2: '',
  pan: '',
  msme: '',
};
function Brand({ go }) {
  return (
    <div className="auth-v2-brand">
      <a
        href="/"
        onClick={(e) => {
          e.preventDefault();
          go('/');
        }}
      >
        <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
      </a>
      <a
        href="/login"
        onClick={(e) => {
          e.preventDefault();
          go('/login');
        }}
      >
        Company sign in
      </a>
    </div>
  );
}
export function Registration({ go, onRegistered }) {
  const options = useResource('/registration-options'),
    action = useAction();
  const [form, setForm] = useState(empty),
    [step, setStep] = useState(1),
    [cities, setCities] = useState([]),
    [cityLoading, setCityLoading] = useState(false),
    [terms, setTerms] = useState(false),
    [privacy, setPrivacy] = useState(false),
    [logo, setLogo] = useState(null),
    [progress, setProgress] = useState(null),
    [error, setError] = useState('');
  const update = (key, value) =>
    setForm((f) => ({ ...f, [key]: value, ...(key === 'state' ? { city: '' } : {}) }));
  useEffect(() => {
    let active = true;
    setCityLoading(true);
    citiesForState(form.state)
      .then((list) => {
        if (active) setCities(list);
      })
      .finally(() => {
        if (active) setCityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [form.state]);
  const input = (key, title, props = {}) => (
    <Field
      key={key}
      label={title}
      value={form[key]}
      onChange={(e) => update(key, e.target.value)}
      {...props}
    />
  );
  async function uploadLogo() {
    if (!logo) return null;
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/registration-logo');
      xhr.withCredentials = true;
      xhr.setRequestHeader('Content-Type', logo.type);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onerror = () => reject(new Error('Logo upload failed. Check your connection.'));
      xhr.onload = () => {
        let data;
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          data = {};
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data.logoReference);
        else reject(new Error(data.error || 'Logo upload failed.'));
      };
      xhr.send(logo);
    });
  }
  async function submit(e) {
    e.preventDefault();
    setError('');
    if (step < 4) {
      if (step === 3) {
        const errors = validateIndiaFields(
          { ...form, company: form.companyName, contact: form.contactName },
          cities,
        );
        if (Object.keys(errors).length) {
          setError(Object.values(errors)[0]);
          return;
        }
      }
      setStep((s) => s + 1);
      window.scrollTo(0, 0);
      return;
    }
    if (!terms || !privacy) {
      setError('Accept both current policies before registering.');
      return;
    }
    await action.run(async () => {
      const logoReference = await uploadLogo();
      const result = await mutate('/registrations', {
        ...form,
        phone: normalizeIndianPhone(form.phone),
        ...(logoReference ? { logoReference } : {}),
        termsAccepted: terms,
        privacyAccepted: privacy,
        termsVersion: options.data.policies.terms,
        privacyVersion: options.data.policies.privacy,
      });
      onRegistered(result, form);
    }, '');
  }
  return (
    <div className="auth-v2">
      <Brand go={go} />
      <main className="auth-v2-card">
        <span className="ws-eyebrow">BUILD WITH OSF</span>
        <h1>Your company. New possibilities.</h1>
        <p>Create your company account, verify your email, and submit it for review.</p>
        <Resource state={options}>
          {(data) => (
            <>
              <div className="ws-steps" aria-label="Registration progress">
                {['Company', 'Representative', 'Headquarters', 'Review & consent'].map((s, i) => (
                  <button
                    key={s}
                    type="button"
                    disabled={i + 1 > step}
                    aria-current={step === i + 1 ? 'step' : undefined}
                    onClick={() => setStep(i + 1)}
                  >
                    {i + 1}. {s}
                  </button>
                ))}
              </div>
              <form onSubmit={submit}>
                {step === 1 && (
                  <>
                    <h2>Tell us about your company</h2>
                    <div className="ws-form-grid">
                      {input('companyName', 'Company name', {
                        required: true,
                        minLength: 2,
                        maxLength: 150,
                      })}
                      <Select
                        label="Industry / domain"
                        value={form.industry}
                        onChange={(e) => update('industry', e.target.value)}
                        required
                        options={[
                          ['', 'Choose an industry'],
                          ...data.industries.map((x) => [x, x]),
                        ]}
                      />
                      {form.industry === 'Other' &&
                        input('industryOther', 'Your industry', {
                          required: true,
                          minLength: 2,
                          maxLength: 100,
                        })}
                      <Select
                        label="Company size"
                        value={form.companySize}
                        onChange={(e) => update('companySize', e.target.value)}
                        required
                        options={[
                          ['', 'Choose employee range'],
                          ...data.companySizes.map((x) => [x, `${x} employees`]),
                        ]}
                      />
                      {input('website', 'Company website (optional)', {
                        type: 'url',
                        maxLength: 2048,
                        placeholder: 'https://yourcompany.com',
                      })}
                      {input('linkedin', 'LinkedIn company URL (optional)', {
                        type: 'url',
                        maxLength: 2048,
                        placeholder: 'https://www.linkedin.com/company/…',
                      })}
                    </div>
                    <Field label="Company description">
                      <textarea
                        required
                        minLength={20}
                        maxLength={2000}
                        rows={4}
                        value={form.description}
                        onChange={(e) => update('description', e.target.value)}
                        placeholder="What does your company do, and what are you building?"
                      />
                    </Field>
                    <Field label="Company logo (optional)" hint="PNG, JPEG or WebP. Maximum 2 MB.">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (
                            f &&
                            (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) ||
                              f.size > 2 * 1024 * 1024)
                          ) {
                            setError('Choose a PNG, JPEG or WebP up to 2 MB.');
                            e.target.value = '';
                            setLogo(null);
                          } else {
                            setLogo(f || null);
                            setError('');
                          }
                        }}
                      />
                    </Field>
                  </>
                )}
                {step === 2 && (
                  <>
                    <h2>Company representative</h2>
                    <p>One authorized contact for your company account.</p>
                    <div className="ws-form-grid">
                      {input('contactName', 'Full name (Company Representative)', {
                        required: true,
                        minLength: 2,
                        maxLength: 100,
                        autoComplete: 'name',
                      })}
                      {input('designation', 'Designation', {
                        required: true,
                        minLength: 2,
                        maxLength: 100,
                      })}
                      {input('email', 'Company email', {
                        required: true,
                        type: 'email',
                        autoComplete: 'email',
                        maxLength: 254,
                        hint: 'Gmail and other legitimate public email providers are welcome.',
                      })}
                      {input('phone', 'Contact number · India +91', {
                        required: true,
                        type: 'tel',
                        autoComplete: 'tel',
                        placeholder: '+91 98765 43210',
                        maxLength: 20,
                      })}
                    </div>
                  </>
                )}
                {step === 3 && (
                  <>
                    <h2>Company headquarters</h2>
                    <div className="ws-form-grid">
                      <Select
                        label="Country"
                        value="India"
                        onChange={() => {}}
                        options={[['India', 'India (+91)']]}
                      />
                      <Select
                        label="State / Union Territory"
                        required
                        value={form.state}
                        onChange={(e) => update('state', e.target.value)}
                        options={[
                          ['', 'Choose a state'],
                          ...INDIAN_STATES.map((s) => [s.name, s.name]),
                        ]}
                      />
                      <Select
                        label="City"
                        required
                        disabled={!form.state || cityLoading}
                        value={form.city}
                        onChange={(e) => update('city', e.target.value)}
                        options={[
                          ['', cityLoading ? 'Loading cities…' : 'Choose a city'],
                          ...cities.map((c) => [c, c]),
                        ]}
                      />
                      {input('postal', 'PIN code', {
                        required: true,
                        inputMode: 'numeric',
                        pattern: '[0-9]{6}',
                        maxLength: 6,
                        autoComplete: 'postal-code',
                      })}
                      {input('address1', 'Headquarters address line 1', {
                        required: true,
                        maxLength: 200,
                        autoComplete: 'address-line1',
                      })}
                      {input('address2', 'Address line 2 (optional)', {
                        maxLength: 200,
                        autoComplete: 'address-line2',
                      })}
                      {input('pan', 'PAN (optional)', { maxLength: 10 })}
                      {input('msme', 'MSME / Udyam (optional)', { maxLength: 100 })}
                    </div>
                  </>
                )}
                {step === 4 && (
                  <>
                    <h2>Review your application</h2>
                    <p>Check your details before sending the verification code.</p>
                    <dl className="ws-read-rows">
                      {[
                        ['Company', form.companyName],
                        [
                          'Industry',
                          form.industry === 'Other' ? form.industryOther : form.industry,
                        ],
                        ['Size', `${form.companySize} employees`],
                        ['Description', form.description],
                        ['Representative', `${form.contactName} · ${form.designation}`],
                        ['Email', form.email],
                        ['Phone', form.phone],
                        [
                          'Headquarters',
                          `${form.address1}, ${form.address2 ? `${form.address2}, ` : ''}${form.city}, ${form.state} ${form.postal}, India`,
                        ],
                        ['Website', form.website || 'Not provided'],
                        ['Logo', logo?.name || 'Not provided'],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <label className="ws-check">
                      <input
                        type="checkbox"
                        checked={terms}
                        onChange={(e) => setTerms(e.target.checked)}
                        required
                      />
                      <span>
                        I actively accept the{' '}
                        <a href="/terms" target="_blank" rel="noopener noreferrer">
                          Terms & Conditions
                        </a>{' '}
                        ({data.policies.terms}).
                      </span>
                    </label>
                    <label className="ws-check">
                      <input
                        type="checkbox"
                        checked={privacy}
                        onChange={(e) => setPrivacy(e.target.checked)}
                        required
                      />
                      <span>
                        I actively accept the{' '}
                        <a href="/privacy" target="_blank" rel="noopener noreferrer">
                          Privacy Policy
                        </a>{' '}
                        ({data.policies.privacy}).
                      </span>
                    </label>
                    <p className="ws-policy-note">
                      Read the current policies before accepting. Email verification and account
                      setup are followed by company approval.
                    </p>
                  </>
                )}
                <Feedback error={error || action.error} />
                {progress !== null && action.busy && (
                  <div role="status">
                    <label htmlFor="logo-progress">Uploading logo: {progress}%</label>
                    <progress id="logo-progress" max={100} value={progress} />
                  </div>
                )}
                <div className="ws-register-footer">
                  <button
                    className="ws-button ws-button-secondary"
                    type="button"
                    disabled={step === 1 || action.busy}
                    onClick={() => setStep((s) => s - 1)}
                  >
                    Back
                  </button>
                  <button className="ws-button" type="submit" disabled={action.busy}>
                    {action.busy
                      ? 'Submitting…'
                      : step === 4
                        ? 'Register & send verification code'
                        : 'Continue'}
                  </button>
                </div>
              </form>
            </>
          )}
        </Resource>
      </main>
    </div>
  );
}
export function PolicyPage({ go, kind }) {
  const state = useResource('/policies');
  const title = kind === 'terms' ? 'Terms of Use' : 'Privacy Policy';
  return (
    <div className="auth-v2 osf-policy">
      <Brand go={go} />
      <main className="auth-v2-card">
        <h1>{title}</h1>
        <Resource state={state}>
          {(d) => {
            const version = d.versions[kind];
            const text = d.content.split(`## ${title}\n`)[1]?.split('\n## ')[0] || '';
            const sections = [...text.matchAll(/^### (\d+)\. (.+)\n([\s\S]*?)(?=^### |$(?![\s\S]))/gm)].map(match => ({ number: match[1], title: match[2], body: match[3].trim(), id: `${kind}-${match[1]}` }));
            return <article className="ws-policy-content" aria-label={title}>
              <p>Last updated: <time dateTime={version}>{new Date(`${version}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</time> · Version {version}</p>
              <nav aria-label="Table of contents"><h2>Contents</h2><ol>{sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol></nav>
              {sections.map(section => <section key={section.id} aria-labelledby={section.id}><h2 id={section.id}>{section.number}. {section.title}</h2>{section.body.split(/\n\s*\n/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}</section>)}
            </article>;
          }}
        </Resource>
      </main>
    </div>
  );
}
export function Login({ go, onLogin }) {
  const [identifier, setIdentifier] = useState(''),
    [password, setPassword] = useState(''),
    [remember, setRemember] = useState(false);
  const action = useAction();
  const { mine, rest } = fieldErrors(action.error, ['userId', 'password']);

  async function submit(e) {
    e.preventDefault();
    await action.run(async () => {
      const result = await mutate('/auth/login', {
        userId: identifier,
        password,
        rememberMe: remember,
      });
      await onLogin(result);
    }, '');
  }

  return (
    <div className="osf-auth-page company-portal">
      <aside className="osf-auth-aside">
        <a
          className="osf-auth-brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            go('/');
          }}
        >
          <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
          <span>Company Console</span>
        </a>
        <div className="osf-auth-copy">
          <span className="osf-auth-eyebrow">OSF Company Workspace</span>
          <h1>Connect with people who can build what’s next.</h1>
          <p>
            Publish practical challenges, review real student submissions against transparent
            criteria, and shortlist candidates with verified skills.
          </p>
          <ul className="osf-auth-points">
            <li>Atomic slot reservations and deadline-capped challenge windows.</li>
            <li>Split-view evaluation with clear separation of private notes and public feedback.</li>
            <li>Two-step student consent before any private contact details are shared.</li>
          </ul>
        </div>
        <p className="osf-auth-foot">
          Need an account? <a href="/register" onClick={(e) => { e.preventDefault(); go('/register'); }}>Register your company</a>.
        </p>
      </aside>
      <main className="osf-auth-main">
        <div className="osf-auth-card">
          <div className="osf-auth-head">
            <h2>Company sign in</h2>
            <p>Sign in with your OSF User ID and password.</p>
          </div>
          <ErrorSummary
            errors={{
              ...(action.error && !Object.keys(mine).length ? { _form: action.error.message } : {}),
              ...rest,
            }}
          />
          <form className="osf-auth-form" onSubmit={submit}>
            <FormField
              label="OSF User ID"
              name="userId"
              required
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              error={mine.userId}
            />
            <FormField
              label="Password"
              name="password"
              required
              error={mine.password}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            >
              <PasswordInput
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </FormField>
            <label className="ws-check">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              Remember me for up to 30 days
            </label>
            <button
              className="ws-button"
              style={{ width: '100%' }}
              disabled={action.busy || action.rateLimited}
            >
              {action.rateLimited
                ? `Try again in ${action.retryIn}s`
                : action.busy
                  ? 'Signing in…'
                  : 'Sign in'}
            </button>
          </form>
          <div className="osf-auth-links">
            <a
              href="/forgot-password"
              onClick={(e) => {
                e.preventDefault();
                go('/forgot-password');
              }}
            >
              Forgot password?
            </a>
            <a
              href="/register"
              onClick={(e) => {
                e.preventDefault();
                go('/register');
              }}
            >
              Register your company
            </a>
          </div>
          <div className="osf-auth-links" style={{ borderTop: 0, paddingTop: 0 }}>
            <a
              href="/set-password"
              onClick={(e) => {
                e.preventDefault();
                go('/set-password');
              }}
            >
              Need your first password? Recover password setup
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
export function CompanyRecovery({ go }) {
  const [email, setEmail] = useState(''),
    [otp, setOtp] = useState(''),
    [password, setPassword] = useState(''),
    [sent, setSent] = useState(false);
  const action = useAction();
  const { mine, rest } = fieldErrors(action.error, ['email', 'otp', 'newPassword']);

  async function submit(e) {
    e.preventDefault();
    await action.run(
      async () => {
        if (!sent) {
          const d = await mutate('/auth/forgot-password', { email });
          setSent(true);
          return d;
        }
        await mutate('/auth/reset-password', { email, otp, newPassword: password });
        go('/login');
      },
      sent
        ? 'Password reset. Sign in with your new password.'
        : 'If your account is eligible, a reset code will be emailed.',
    );
  }
  return (
    <div className="osf-auth-page company-portal">
      <aside className="osf-auth-aside">
        <a
          className="osf-auth-brand"
          href="/login"
          onClick={(e) => {
            e.preventDefault();
            go('/login');
          }}
        >
          <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
          <span>Company Console</span>
        </a>
        <div className="osf-auth-copy">
          <span className="osf-auth-eyebrow">Account Recovery</span>
          <h1>Reset your company password.</h1>
          <p>Use the email address registered with your company account to receive a reset code.</p>
        </div>
        <p className="osf-auth-foot">
          Remembered your password? <a href="/login" onClick={(e) => { e.preventDefault(); go('/login'); }}>Back to sign in</a>.
        </p>
      </aside>
      <main className="osf-auth-main">
        <div className="osf-auth-card">
          <div className="osf-auth-head">
            <h2>Reset your password</h2>
            <p>Use the email registered with your company account.</p>
          </div>
          <ErrorSummary
            errors={{
              ...(action.error && !Object.keys(mine).length ? { _form: action.error.message } : {}),
              ...rest,
            }}
          />
          {action.message && <SuccessPanel title={action.message} />}
          <form className="osf-auth-form" onSubmit={submit}>
            <FormField
              label="Company email"
              name="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={mine.email}
            />
            {sent && (
              <>
                <FormField
                  label="Six-digit reset code"
                  name="otp"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  max={6}
                  error={mine.otp}
                />
                <FormField
                  label="New password"
                  name="newPassword"
                  required
                  hint="12+ characters, uppercase, lowercase, number and symbol."
                  error={mine.newPassword}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                >
                  <PasswordInput
                    minLength={12}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </FormField>
              </>
            )}
            <div className="ws-actions">
              <button className="ws-button" disabled={action.busy || action.rateLimited}>
                {action.rateLimited
                  ? `Try again in ${action.retryIn}s`
                  : action.busy
                    ? 'Working…'
                    : sent
                      ? 'Reset password'
                      : 'Send reset code'}
              </button>
              {sent && (
                <button
                  type="button"
                  className="ws-button ws-button-secondary"
                  onClick={() => setSent(false)}
                >
                  Request another code
                </button>
              )}
            </div>
          </form>
          <div className="osf-auth-links">
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                go('/login');
              }}
            >
              ← Back to sign in
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
