import React, { useEffect, useState } from 'react';
import CompanyShell from '../company/CompanyShell.jsx';
import Challenges from '../company/pages/Challenges.jsx';
import Applicants from '../company/pages/Applicants.jsx';
import Dashboard from '../company/pages/Dashboard.jsx';
import Evaluation from '../company/pages/Evaluation.jsx';
import ApprovalGate from '../company/pages/ApprovalGate.jsx';
import { useResource, mutate, request, uploadBinary, formatDate, label } from './api.js';
import {
  Resource,
  Panel,
  PageTitle,
  Field,
  Select,
  Badge,
  Feedback,
  Empty,
  useAction,
  Confirm,
} from './UI.jsx';
import { Notifications, PrivacyCenter, AccountSettings } from './SharedPages.jsx';
import { INDIAN_STATES, citiesForState } from '../india.js';
import SkillVerificationPage from '../company/SkillVerificationPage.jsx';
import AssessmentFormPage from '../company/AssessmentFormPage.jsx';
import { AttemptsList, AttemptDetail } from '../company/AssessmentAttemptsPage.jsx';
import { ChallengeEditor } from './CompanyChallenges.jsx';
import '../company/company.css';
import { hasEstablishedSession } from '../ui/states/http.js';
export default function CompanyWorkspace({ path, go, account, logout, onProfileUpdated }) {
  const approval = useResource('/company/approval');
  const [logoutError, setLogoutError] = useState('');
  useEffect(() => {
    const refresh = () => approval.refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('osf:session-restored', refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('osf:session-restored', refresh);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => approval.refresh(), [path]);
  useEffect(() => {
    // A session that ended while signed in is handled by the sign-in dialog; only a never-signed-in visit redirects.
    if (approval.error?.status === 401 && !hasEstablishedSession('company'))
      go('/login');
  }, [approval.error]);
  const approved = approval.data?.approvalStatus === 'APPROVED';
  const nav = approved
    ? [
        { title: 'Overview', path: '/dashboard', icon: 'grid' },
        { title: 'Challenges', path: '/dashboard/challenges', icon: 'flag' },
        { title: 'Skill verification', path: '/dashboard/skills', icon: 'shieldcheck' },
        { title: 'Talent discovery', path: '/dashboard/talent', icon: 'users' },
        { title: 'Private requests', path: '/dashboard/privacy', icon: 'lock' },
        { title: 'Company profile', path: '/dashboard/company', icon: 'building' },
        { title: 'Notifications', path: '/dashboard/notifications', icon: 'bell' },
        { title: 'Settings', path: '/dashboard/settings', icon: 'gear' },
      ]
    : [
        { title: 'Approval status', path: '/dashboard/approval', icon: 'shieldcheck' },
        { title: 'Company profile', path: '/dashboard/company', icon: 'building' },
        { title: 'Notifications', path: '/dashboard/notifications', icon: 'bell' },
        { title: 'Settings', path: '/dashboard/settings', icon: 'gear' },
      ];
  const clean = path.split('?')[0],
    parts = clean.split('/');
  let page;
  if (clean === '/dashboard/notifications') page = <Notifications role="company" go={go} />;
  else if (['/dashboard/settings', '/dashboard/account'].includes(clean))
    page = <AccountSettings role="company" go={go} email={account?.profile?.email} />;
  else if (clean === '/dashboard/company')
    page = (
      <CompanyProfileEditor
        onUpdated={(company) => {
          approval.refresh();
          onProfileUpdated?.(company);
        }}
      />
    );
  else if (!approved || clean === '/dashboard/approval')
    page = <ApprovalGate state={approval} go={go} />;
  else if (['/dashboard', '/dashboard/overview', '/dashboard/activity'].includes(clean))
    page = <Dashboard go={go} />;
  else if (clean === '/dashboard/challenges') page = <Challenges go={go} />;
  else if (
    clean === '/dashboard/challenges/new' ||
    /^\/dashboard\/challenges\/[^/]+\/(edit|preview)$/.test(clean)
  )
    page = (
      <ChallengeEditor
        key={clean}
        id={clean === '/dashboard/challenges/new' ? undefined : parts[3]}
        go={go}
        preview={parts[4] === 'preview'}
      />
    );
  else if (/^\/dashboard\/challenges\/[^/]+\/applicants$/.test(clean))
    page = <Applicants id={parts[3]} go={go} />;
  else if (/^\/dashboard\/applications\/[^/]+$/.test(clean))
    page = <Evaluation id={parts[3]} go={go} />;
  else if (clean.startsWith('/dashboard/privacy'))
    page = (
      <PrivacyCenter
        role="company"
        studentId={parts[3] && parts[3] !== 'requests' ? parts[3] : ''}
      />
    );
  else if (clean === '/dashboard/talent') page = <TalentPage go={go} />;
  else if (clean.startsWith('/dashboard/students/')) page = <TalentProfile id={parts[3]} go={go} />;
  else if (clean === '/dashboard/skills') page = <SkillVerificationPage go={go} />;
  else if (clean === '/dashboard/skills/new') page = <AssessmentFormPage go={go} />;
  else if (/^\/dashboard\/skills\/[^/]+\/edit$/.test(clean))
    page = <AssessmentFormPage key={clean} go={go} assessmentId={parts[3]} />;
  else if (/^\/dashboard\/skills\/[^/]+\/attempts$/.test(clean))
    page = <AttemptsList go={go} assessmentId={parts[3]} />;
  else if (/^\/dashboard\/skills\/[^/]+\/attempts\/[^/]+$/.test(clean))
    page = <AttemptDetail go={go} assessmentId={parts[3]} attemptId={parts[5]} />;
  else
    page = (
      <Empty title="Page not found">
        <button className="ws-button" onClick={() => go('/dashboard')}>
          Back to overview
        </button>
      </Empty>
    );
  return (
    <CompanyShell
      approved={approved}
      name={account?.profile?.company || 'Company workspace'}
      email={account?.profile?.email}
      path={!approved && clean === '/dashboard' ? '/dashboard/approval' : clean}
      go={go}
      nav={nav}
      logout={async () => {
        try {
          await logout();
        } catch (e) {
          setLogoutError(e.message);
        }
      }}
    >
      <Feedback error={logoutError} />
      {approval.loading && !approval.data ? (
        <Resource state={approval}>{() => null}</Resource>
      ) : approval.error && !(approval.error.status === 401 && approval.data && hasEstablishedSession('company')) ? (
        <Resource state={approval}>{() => null}</Resource>
      ) : (
        page
      )}
    </CompanyShell>
  );
}
function ApprovalStatus({ state, go }) {
  const action = useAction();
  const [reason, setReason] = useState('');
  return (
    <>
      <PageTitle
        title="Your company application"
        description="Email verification and company approval are separate steps. Your workspace opens after approval."
        action={
          <button className="ws-button ws-button-secondary" onClick={state.refresh}>
            Refresh status
          </button>
        }
      />
      <Resource state={state}>
        {(d) => (
          <Panel
            title={
              d.approvalStatus === 'APPROVED'
                ? 'Your workspace is ready'
                : 'A thoughtful start. A trusted platform.'
            }
          >
            <Badge value={d.approvalStatus} />
            <p>
              {d.reason ||
                'Our team will review your verified company information. You can manage your profile and security while you wait.'}
            </p>
            {d.approvalStatus === 'APPROVED' ? (
              <button className="ws-button" onClick={() => go('/dashboard')}>
                Open overview
              </button>
            ) : (
              <button
                className="ws-button ws-button-secondary"
                onClick={() => go('/dashboard/company')}
              >
                Review company details
              </button>
            )}
            {['MORE_INFORMATION_REQUIRED', 'REJECTED'].includes(d.approvalStatus) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  action.run(async () => {
                    await mutate('/company/approval/resubmit', {
                      reason,
                      reapply: d.approvalStatus === 'REJECTED',
                    });
                    state.refresh();
                  }, 'Application resubmitted.');
                }}
              >
                <Field label="What did you correct?">
                  <textarea
                    required
                    minLength={2}
                    maxLength={2000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Field>
                {d.approvalStatus === 'REJECTED' && (
                  <p>
                    Reapplication is available after 24 hours, up to three times. Correct the
                    existing application first.
                  </p>
                )}
                <button className="ws-button" disabled={action.busy}>
                  Resubmit application
                </button>
              </form>
            )}
            {d.approvalStatus === 'SUSPENDED' && (
              <p>
                Company operations are paused. Existing participant work is preserved. An
                administrator must reinstate your company and authorize challenge resumption.
              </p>
            )}
            <Feedback error={action.error} message={action.message} />
            <h3>Review history</h3>
            {d.history.length ? (
              <ul className="ws-timeline">
                {d.history.map((h) => (
                  <li key={h._id}>
                    <strong>
                      {label(h.previous_status)} → {label(h.new_status)}
                    </strong>
                    <p>{h.reason}</p>
                    <small>{formatDate(h.created_at)}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="Review has not started yet">
                We'll keep you updated in notifications.
              </Empty>
            )}
          </Panel>
        )}
      </Resource>
    </>
  );
}
function CompanyProfileEditor({ onUpdated }) {
  const profile = useResource('/company/profile'),
    options = useResource('/registration-options'),
    action = useAction();
  const [form, setForm] = useState(null),
    [cities, setCities] = useState([]),
    [confirm, setConfirm] = useState(false),
    [logoFile, setLogoFile] = useState(null),
    [logoProgress, setLogoProgress] = useState(null),
    [logoRevision, setLogoRevision] = useState(0);
  useEffect(() => {
    if (profile.data && !form) setForm(profile.data.company);
  }, [profile.data, form]);
  useEffect(() => {
    let active = true;
    setCities([]);
    if (form?.state)
      citiesForState(form.state).then((c) => {
        if (active) setCities(c);
      });
    return () => {
      active = false;
    };
  }, [form?.state]);
  const update = (k, v) =>
    setForm((f) => ({ ...f, [k]: v, ...(k === 'state' ? { city: '' } : {}) }));
  async function save() {
    const d = await action.run(async () => {
      const d = await mutate('/company/registration', form, 'PUT');
      const updated = await request('/company/profile');
      setForm(updated.company);
      profile.setData(updated);
      onUpdated?.(updated.company);
      return d;
    }, 'Company information saved. Identity changes may require reapproval.');
    setConfirm(false);
    return d;
  }
  return (
    <>
      <PageTitle
        title="Company profile"
        description="An accurate identity helps us build a trusted community."
      />
      <Resource state={profile}>
        {() =>
          form && (
            <Panel title={form.companyName}>
              <Badge value={form.approvalStatus} />
              {form.logoUrl && (
                <img
                  key={logoRevision}
                  src={`${form.logoUrl}?v=${logoRevision}`}
                  alt="Company logo"
                  style={{
                    width: 110,
                    maxHeight: 90,
                    objectFit: 'contain',
                    display: 'block',
                    margin: '18px 0',
                  }}
                />
              )}
              <Field label="Update company logo (optional)">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                />
              </Field>
              {logoProgress !== null && action.busy && (
                <p role="status">Logo upload: {logoProgress}%</p>
              )}
              <button
                type="button"
                className="ws-button ws-button-secondary"
                disabled={!logoFile || action.busy}
                onClick={() =>
                  action.run(async () => {
                    if (
                      !['image/png', 'image/jpeg', 'image/webp'].includes(logoFile.type) ||
                      logoFile.size > 2 * 1024 * 1024
                    )
                      throw new Error('Choose PNG, JPEG or WebP up to 2 MB.');
                    await uploadBinary('/company/logo', logoFile, setLogoProgress);
                    setLogoRevision((v) => v + 1);
                    profile.refresh();
                  }, 'Logo updated.')
                }
              >
                Upload logo
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setConfirm(true);
                }}
              >
                <fieldset disabled={action.busy} className="ws-fieldset">
                  <div className="ws-form-grid">
                    {[
                      ['companyName', 'Company name', true, 150],
                      ['designation', 'Representative designation', true, 100],
                      ['contactName', 'Representative name', true, 100],
                      ['phone', 'Phone (+91)', true, 20],
                      ['website', 'Website', false, 2048],
                      ['linkedin', 'LinkedIn company profile', false, 2048],
                      ['address1', 'Address line 1', true, 200],
                      ['address2', 'Address line 2', false, 200],
                      ['postal', 'PIN code', true, 6],
                      ['pan', 'PAN', false, 10],
                      ['msme', 'MSME / Udyam', false, 100],
                    ].map(([key, title, required, max]) => (
                      <Field
                        key={key}
                        label={title}
                        value={form[key] || ''}
                        onChange={(e) => update(key, e.target.value)}
                        required={required}
                        maxLength={max}
                        type={['website', 'linkedin'].includes(key) ? 'url' : 'text'}
                      />
                    ))}
                    <Field label="Verified email" value={form.email} disabled />
                    <Select
                      label="Industry"
                      required
                      value={form.industry || ''}
                      onChange={(e) => update('industry', e.target.value)}
                      options={[
                        ['', 'Choose an industry'],
                        ...(options.data?.industries || []).map((x) => [x, x]),
                      ]}
                    />
                    {form.industry === 'Other' && (
                      <Field
                        label="Custom industry"
                        required
                        value={form.industryOther || ''}
                        onChange={(e) => update('industryOther', e.target.value)}
                      />
                    )}
                    <Select
                      label="Company size"
                      required
                      value={form.companySize || ''}
                      onChange={(e) => update('companySize', e.target.value)}
                      options={[
                        ['', 'Choose employee range'],
                        ...(options.data?.companySizes || []).map((x) => [x, `${x} employees`]),
                      ]}
                    />
                    <Select
                      label="State"
                      required
                      value={form.state || ''}
                      onChange={(e) => update('state', e.target.value)}
                      options={[
                        ['', 'Select state'],
                        ...INDIAN_STATES.map((s) => [s.name, s.name]),
                      ]}
                    />
                    <Select
                      label="City"
                      required
                      disabled={!cities.length}
                      value={form.city || ''}
                      onChange={(e) => update('city', e.target.value)}
                      options={[['', 'Select city'], ...cities.map((c) => [c, c])]}
                    />
                  </div>
                  <Field label="Company description">
                    <textarea
                      required
                      minLength={20}
                      maxLength={2000}
                      value={form.description || ''}
                      onChange={(e) => update('description', e.target.value)}
                    />
                  </Field>
                  <p>
                    Changes to company name, representative identity, or headquarters require
                    another approval. Other profile updates keep your current approval.
                  </p>
                  <button
                    className="ws-button"
                    disabled={action.busy || !options.data || !cities.includes(form.city)}
                  >
                    Save profile
                  </button>
                </fieldset>
              </form>
              <Feedback error={action.error} message={action.message} />
            </Panel>
          )
        }
      </Resource>
      {confirm && (
        <Confirm
          title="Save company changes?"
          busy={action.busy}
          onCancel={() => setConfirm(false)}
          onConfirm={save}
        >
          <p>
            Major identity changes lock operational access until the updated company is approved
            again.
          </p>
        </Confirm>
      )}
    </>
  );
}
function TalentPage({ go }) {
  const [skills, setSkills] = useState(''),
    [page, setPage] = useState(0),
    [tab, setTab] = useState('discover');
  const state = useResource(
      tab === 'saved'
        ? '/company/saved-students'
        : `/company/talent?${new URLSearchParams({ skills, limit: '24', offset: String(page * 24) })}`,
    ),
    saved = useResource('/company/saved-students'),
    action = useAction();
  const savedIds = new Set(saved.data?.students.map((s) => s.id) || []);
  async function toggle(s) {
    await action.run(async () => {
      await mutate(
        `/company/saved-students/${s.id}`,
        savedIds.has(s.id) ? undefined : {},
        savedIds.has(s.id) ? 'DELETE' : 'POST',
      );
      saved.refresh();
      state.refresh();
    }, 'Saved list updated.');
  }
  return (
    <>
      <PageTitle
        title="Discover potential."
        description="Skills and previous work tell a better story. Private information stays private."
      />
      <div className="ws-filter-bar">
        <Field
          label="Skills, separated by commas"
          value={skills}
          onChange={(e) => {
            setSkills(e.target.value);
            setPage(0);
          }}
          placeholder="React, Node, Design"
        />
        <Select
          label="View"
          value={tab}
          onChange={(e) => {
            setTab(e.target.value);
            setPage(0);
          }}
          options={[
            ['discover', 'Discover talent'],
            ['saved', 'Saved students'],
          ]}
        />
      </div>
      <Feedback error={action.error} message={action.message} />
      <Resource state={state}>
        {(d) => (
          <>
            {d.students.length ? (
              <div className="ws-grid ws-grid-3">
                {d.students.map((s) => (
                  <Panel key={s.id} title={s.fullName}>
                    <div className="ws-chip-list">
                      {s.skills.map((x) => (
                        <span className="ws-chip" key={x}>
                          {x}
                        </span>
                      ))}
                    </div>
                    {s.matchedSkills?.length > 0 && (
                      <p>
                        {s.matchedSkills.length} matching skill
                        {s.matchedSkills.length === 1 ? '' : 's'}
                      </p>
                    )}
                    <p>
                      {s.projects.length} previous project{s.projects.length === 1 ? '' : 's'}
                    </p>
                    {s.note && <p>Private note: {s.note}</p>}
                    <div className="ws-actions">
                      <button
                        className="ws-button"
                        onClick={() => go(`/dashboard/students/${s.id}`)}
                      >
                        View work
                      </button>
                      <button
                        className="ws-button ws-button-secondary"
                        disabled={action.busy}
                        onClick={() => toggle(s)}
                      >
                        {savedIds.has(s.id) ? 'Unsave' : 'Save student'}
                      </button>
                    </div>
                  </Panel>
                ))}
              </div>
            ) : (
              <Empty title="No matching profiles">
                Try a different skill or check back as students join.
              </Empty>
            )}
            {tab === 'discover' && (
              <div className="ws-actions">
                <button
                  className="ws-button ws-button-secondary"
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <span>
                  Page {page + 1} · {d.total} profiles
                </span>
                <button
                  className="ws-button ws-button-secondary"
                  disabled={(page + 1) * 24 >= d.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </Resource>
    </>
  );
}
function TalentProfile({ id, go }) {
  const state = useResource(`/company/talent/${id}`),
    action = useAction(),
    [note, setNote] = useState('');
  return (
    <>
      <PageTitle
        title="A closer look at the work"
        description="Only name, skills, and previous work are shared by default."
      />
      <Resource state={state}>
        {(d) => (
          <Panel title={d.profile.fullName}>
            <div className="ws-chip-list">
              {d.profile.skills.map((s) => (
                <span className="ws-chip" key={s}>
                  {s}
                </span>
              ))}
            </div>
            {d.profile.projects.map((p) => (
              <div className="ws-list-item" key={p.id}>
                <div>
                  <h3>{p.title}</h3>
                  <p>{p.description}</p>
                  {p.projectUrl && (
                    <a href={p.projectUrl} target="_blank" rel="noopener noreferrer">
                      View project
                    </a>
                  )}
                </div>
              </div>
            ))}
            <Field label="Private saved-student note">
              <textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Feedback error={action.error} message={action.message} />
            <div className="ws-actions">
              <button
                className="ws-button"
                disabled={action.busy}
                onClick={() =>
                  action.run(
                    () => mutate(`/company/saved-students/${id}`, { note }),
                    'Student saved.',
                  )
                }
              >
                Save student & note
              </button>
              <button
                className="ws-button ws-button-secondary"
                onClick={() => go('/dashboard/talent')}
              >
                Back to discovery
              </button>
            </div>
          </Panel>
        )}
      </Resource>
    </>
  );
}
