import PasswordInput from '../ui/PasswordInput.jsx';
import React, { useEffect, useState } from 'react';
import { studentApi } from './studentApi.js';
import { returnPath } from '../api.js';
import { errorMessage, LoadingState, StudentIcon } from './StudentUI.jsx';
import {
  ApplicationDetailsPage,
  ExploreChallengesPage,
  SkillVerificationPage,
  AssessmentPage,
  MyApplicationsPage,
  StudentOverviewPage,
  StudentProfilePage,
} from './StudentPages.jsx';
import StudentChallengeDetail from './StudentChallengeDetail.jsx';
import { StudentSettingsPage } from './StudentSettings.jsx';
import StudentForgotPasswordPage from './StudentForgotPassword.jsx';
import { ErrorSummary, FormField, SuccessPanel, fieldErrors } from '../ui/states/index.js';
import { useAction } from '../workspace/UI.jsx';
import './student.css';
import './student-auth.css';
import Shell from './ui/StudentShell.jsx';
import Overview from './ui/Overview.jsx';
import { Toast } from './ui/Primitives.jsx';
import './ui/momentum.css';
import {
  Dashboard,
  Notifications,
  PrivacyCenter,
  AccountSettings,
} from '../workspace/SharedPages.jsx';

const menu = [
  { label: 'Overview', path: '/student/dashboard', icon: 'dashboard' },
  { label: 'My profile', path: '/student/profile', icon: 'user' },
  { label: 'Explore challenges', path: '/student/challenges', icon: 'search' },
  { label: 'My applications', path: '/student/applications', icon: 'briefcase' },
  { label: 'Skill verification', path: '/student/skills', icon: 'medal' },
  { label: 'Settings', path: '/student/settings', icon: 'settings' },
  { label: 'Privacy & consent', path: '/student/privacy', icon: 'user' },
  { label: 'Notifications', path: '/student/notifications', icon: 'medal' },
];

const authPaths = new Set([
  '/student/login',
  '/student/register',
  '/student/verify-email',
  '/student/forgot-password',
]);

export default function StudentPortal(props) {
  return <div className="student-portal"><StudentPortalContent {...props} /></div>;
}

function StudentPortalContent({ path, go }) {
  const [session, setSession] = useState(null);
  const [pendingEmail, setPendingEmail] = useState('');
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    studentApi
      .session()
      .then((result) => {
        if (active) {
          setSession(result);
          setSessionError('');
        }
      })
      .catch((error) => {
        if (active && error.status !== 401) setSessionError(errorMessage(error));
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (sessionLoading || sessionError) return;
    if (session && authPaths.has(path)) {
      go(returnPath('/student/') || '/student/dashboard');
      return;
    }
    if (!session && !authPaths.has(path)) {
      go('/student/login');
      return;
    }
    if (
      !authPaths.has(path) &&
      path !== '/student' &&
      path !== '/student/dashboard' &&
      !/^\/student\/(profile|challenges|applications|skills|settings|privacy|notifications)(\/|$)/.test(
        path,
      ) &&
      !/^\/student\/assessments\/[^/]+$/.test(path)
    )
      go('/student/dashboard');
  }, [path, session, sessionLoading, sessionError]);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      return undefined;
    }
    let active = true;
    setProfileLoading(true);
    setProfileError('');
    studentApi
      .profile()
      .then((result) => {
        if (active) setProfile(result.profile);
      })
      .catch((error) => {
        if (active) setProfileError(errorMessage(error));
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session?.email]);

  useEffect(() => {
    const restored = async () => {
      try {
        const next = await studentApi.session();
        setSession(next);
        if (!profile) {
          const result = await studentApi.profile();
          setProfile(result.profile);
          setProfileError('');
        }
      } catch (error) {
        // Keep existing unsaved fields mounted if a refresh fails again.
        setNotice({ tone: 'error', message: errorMessage(error) });
      }
    };
    window.addEventListener('osf:session-restored', restored);
    return () => window.removeEventListener('osf:session-restored', restored);
  }, [profile]);

  const notify = (tone, message) => {
    setNotice({ tone, message });

  };

  async function logout() {
    try {
      await studentApi.logout();
      setSession(null);
      setProfile(null);
      go('/student/login');
    } catch (error) {
      notify('error', errorMessage(error));
    }
  }

  if (sessionLoading)
    return (
      <div className="student-root">
        <LoadingState label="Checking your student session…" />
      </div>
    );
  if (sessionError)
    return (
      <div className="student-root">
        <div className="student-auth-wrap">
          <div className="student-auth-card">
            <img
              className="student-auth-logo"
              src="/landing/osf-brand.png"
              alt="Our Startup Freelancer"
            />
            <h1>Student Portal</h1>
            <p className="student-muted">We couldn’t check your session right now.</p>
            <div className="student-alert student-alert-error" role="alert">
              {sessionError}
            </div>
            <button
              className="sp-button sp-button-primary sp-button-wide"
              onClick={() => {
                setSessionError('');
                setSessionLoading(true);
                studentApi
                  .session()
                  .then(setSession)
                  .catch((error) => {
                    if (error.status !== 401) setSessionError(errorMessage(error));
                  })
                  .finally(() => setSessionLoading(false));
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );

  if (!session && path === '/student/forgot-password')
    return (
      <>
        <StudentForgotPasswordPage go={go} notify={notify} />
        {notice && <Toast notice={notice} onDismiss={() => setNotice(null)} />}
      </>
    );
  if (!session) {
    return (
      <AuthPage
        path={path}
        go={go}
        onLogin={setSession}
        notify={notify}
        pendingEmail={pendingEmail}
        setPendingEmail={setPendingEmail}
      />
    );
  }

  if (profileLoading && !profile && !profileError)
    return (
      <div className="student-root">
        <LoadingState label="Loading your profile…" />
      </div>
    );

  const updateProfile = (nextProfile) => {
    setProfile(nextProfile);
    setProfileError('');
  };
  const refreshProfile = async () => {
    const result = await studentApi.profile();
    setProfile(result.profile);
    setProfileError('');
    return result.profile;
  };
  const activeLabel =
    menu.find(
      (item) =>
        path === item.path ||
        (path.startsWith(item.path + '/') && item.path !== '/student/dashboard'),
    )?.label ||
    (path.startsWith('/student/challenges/')
      ? 'Explore challenges'
      : path.startsWith('/student/applications/')
        ? 'My applications'
        : path.startsWith('/student/assessments/')
          ? 'Skill verification'
          : 'Overview');

  return (
    <Shell
      image={profile?.profileImage}
      name={profile?.fullName || 'Student workspace'}
      email={session.email}
      path={path}
      go={go}
      logout={logout}
      nav={menu.map((item) => ({ title: item.label, path: item.path }))}
    >
      {profileError && (
        <div className="student-alert student-alert-error" role="alert">
          {profileError} <button onClick={refreshProfile}>Retry</button>
        </div>
      )}
      {path === '/student' || path === '/student/dashboard' ? (
        <Overview profile={profile} go={go} />
      ) : path === '/student/profile' ? (
        <StudentProfilePage
          profile={profile}
          profileLoading={profileLoading}
          onSaved={updateProfile}
          onRefresh={refreshProfile}
          notify={notify}
        />
      ) : path === '/student/challenges' ? (
        <ExploreChallengesPage go={go} />
      ) : path.startsWith('/student/challenges/') ? (
        <StudentChallengeDetail
          challengeId={path.split('/')[3]}
          go={go}
          notify={notify}
          profile={profile}
          profileLoading={profileLoading}
        />
      ) : path === '/student/applications' ? (
        <MyApplicationsPage go={go} />
      ) : path.startsWith('/student/applications/') ? (
        <ApplicationDetailsPage applicationId={path.split('/')[3]} go={go} notify={notify} />
      ) : path === '/student/skills' ? (
        <SkillVerificationPage go={go} />
      ) : path.startsWith('/student/assessments/') ? (
        <AssessmentPage assessmentId={path.split('/')[3]} go={go} notify={notify} />
      ) : path.startsWith('/student/privacy') ? (
        <PrivacyCenter role="student" />
      ) : path === '/student/notifications' ? (
        <Notifications role="student" go={go} />
      ) : (
        <StudentSettingsPage
          session={session}
          profile={profile}
          onLogout={logout}
          onProfileSaved={updateProfile}
          notify={notify}
        />
      )}
      {notice && <Toast notice={notice} onDismiss={() => setNotice(null)} />}
    </Shell>
  );
}

function AuthPage({ path, go, onLogin, notify, pendingEmail, setPendingEmail }) {
  const isRegister = path === '/student/register';
  const isVerify = path === '/student/verify-email';
  const [email, setEmail] = useState(
    () => new URLSearchParams(location.search).get('email') || pendingEmail || '',
  );
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [otp, setOtp] = useState('');
  const [localError, setLocalError] = useState('');
  const [message, setMessage] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const action = useAction();

  useEffect(() => {
    if (!cooldown) return undefined;
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    setLocalError('');
    setMessage('');
    action.clear();
  }, [path]);

  async function submit(event) {
    event.preventDefault();
    setLocalError('');
    setMessage('');
    if (isVerify && (!/^\S+@\S+\.\S+$/.test(email.trim()) || !/^\d{6}$/.test(otp)))
      return setLocalError('Enter your account email and six-digit code.');
    if (isRegister) {
      if (
        password.length < 12 ||
        !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password) ||
        !/\d/.test(password) ||
        !/[^A-Za-z0-9]/.test(password)
      )
        return setLocalError(
          'Use 12 or more characters with uppercase, lowercase, a number, and a special character.',
        );
      if (password !== confirmation) return setLocalError('The passwords do not match.');
    }
    await action.run(async () => {
      if (isRegister) {
        const result = await studentApi.register({ email: email.trim(), password });
        setEmail(result.email);
        const note =
          result.emailDelivery === 'failed'
            ? 'Your account was created, but the email could not be sent. You can retry verification.'
            : 'Verification code sent. Check your email.';
        notify(result.emailDelivery === 'failed' ? 'error' : 'success', note);
        setPendingEmail(result.email);
        setEmail(result.email);
        go('/student/verify-email');
      } else if (isVerify) {
        await studentApi.verifyEmail(email.trim(), otp);
        go('/student/login');
        notify('success', 'Email verified. Sign in to continue.');
      } else {
        const result = await studentApi.login({ email: email.trim(), password, rememberMe });
        onLogin(result);
        go('/student/dashboard');
      }
    }, '');
  }

  async function resend() {
    setLocalError('');
    setMessage('');
    await action.run(async () => {
      await studentApi.resendOtp(email.trim());
      setCooldown(60);
      setMessage('If the account is eligible, a new verification code will be sent.');
    }, '');
  }

  const { mine, rest } = fieldErrors(action.error, ['email', 'password', 'otp']);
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
          href="/"
          onClick={(event) => {
            event.preventDefault();
            go('/');
          }}
        >
          <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
          <span>Student Portal</span>
        </a>
        <div className="osf-auth-copy">
          <span className="osf-auth-eyebrow">OSF Momentum</span>
          <h1>Turn your skills into verified startup work.</h1>
          <p>
            Build a public portfolio, take on real company challenges, submit within transparent
            deadlines, and stay in control of your private contact details.
          </p>
          <ul className="osf-auth-points">
            <li>Public profile shows only your name, skills, and project work.</li>
            <li>Contact details are never shared without your explicit consent and admin approval.</li>
            <li>Evaluated against published rubric criteria with real feedback.</li>
          </ul>
        </div>
        <p className="osf-auth-foot">
          Secured with an HttpOnly OSF session cookie. We never store session tokens in browser
          storage.
        </p>
      </aside>
      <main className="osf-auth-main">
        <div className="osf-auth-card">
          <div className="osf-auth-head">
            <h2>
              {isRegister ? 'Create your account' : isVerify ? 'Verify your email' : 'Welcome back'}
            </h2>
            <p>
              {isRegister
                ? 'Build your profile and find opportunities that match your skills.'
                : isVerify
                  ? 'Enter the six-digit code sent to your email address.'
                  : 'Sign in to continue to your OSF student workspace.'}
            </p>
          </div>
          <ErrorSummary errors={formErrors} />
          {message && <SuccessPanel title={message} />}
          <form onSubmit={submit} className="osf-auth-form">
            <FormField
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              max={254}
              disabled={isVerify && Boolean(new URLSearchParams(location.search).get('email'))}
              error={mine.email}
            />
            {isVerify ? (
              <FormField
                label="Verification code"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                max={6}
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                hint="The code expires after five minutes."
                error={mine.otp}
              />
            ) : (
              <>
                <FormField
                  label="Password"
                  name="password"
                  required
                  error={mine.password}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  hint={
                    isRegister
                      ? 'At least 12 characters, including uppercase, lowercase, number and special character.'
                      : undefined
                  }
                >
                  <PasswordInput
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={isRegister ? 12 : undefined}
                    maxLength={128}
                  />
                </FormField>
                {isRegister && <StrengthMeter password={password} />}
              </>
            )}
            {isRegister && (
              <FormField
                label="Confirm password"
                name="confirmation"
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              >
                <PasswordInput
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  minLength={12}
                  maxLength={128}
                />
              </FormField>
            )}
            {!isRegister && !isVerify && (
              <label className="ws-check">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                />
                Remember me for up to 30 days
              </label>
            )}
            <button
              className="sp-button sp-button-primary sp-button-wide"
              type="submit"
              disabled={action.busy || action.rateLimited}
            >
              {action.rateLimited
                ? `Try again in ${action.retryIn}s`
                : action.busy
                  ? 'Please wait…'
                  : isRegister
                    ? 'Create student account'
                    : isVerify
                      ? 'Verify email'
                      : 'Sign in'}
            </button>
          </form>
          <div className="osf-auth-links">
            {!isRegister && !isVerify && (
              <a
                href="/student/forgot-password"
                onClick={(event) => {
                  event.preventDefault();
                  go('/student/forgot-password');
                }}
              >
                Forgot password?
              </a>
            )}
            {isVerify && (
              <button
                type="button"
                onClick={resend}
                disabled={action.busy || action.rateLimited || cooldown > 0}
              >
                {cooldown ? `Resend code in ${cooldown}s` : 'Resend verification code'}
              </button>
            )}
            <span>
              {isRegister ? (
                <>
                  Already have an account?{' '}
                  <button type="button" onClick={() => go('/student/login')}>
                    Sign in
                  </button>
                </>
              ) : isVerify ? (
                <>
                  Wrong email?{' '}
                  <button type="button" onClick={() => go('/student/register')}>
                    Start again
                  </button>
                </>
              ) : (
                <>
                  New to OSF?{' '}
                  <button type="button" onClick={() => go('/student/register')}>
                    Create a student account
                  </button>
                </>
              )}
            </span>
          </div>
          <div className="osf-auth-links" style={{ borderTop: 0, paddingTop: 0 }}>
            <a
              href="/login"
              onClick={(event) => {
                event.preventDefault();
                go('/login');
              }}
            >
              Looking for the company portal? Sign in here
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}

// Visual only: mirrors the five rules enforced in submit() above.
function StrengthMeter({ password }) {
  const met = [
    password.length >= 12,
    /[A-Z]/.test(password),
    /[a-z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
  const label = !password
    ? ''
    : met < 3
      ? 'Weak'
      : met < 5
        ? 'Almost there'
        : 'Meets all requirements';
  return (
    <span className="sa-meter" data-level={password ? met : 0} role="status" aria-live="polite">
      <span className="sa-meter-bar" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="sa-meter-label">{label}</span>
    </span>
  );
}
