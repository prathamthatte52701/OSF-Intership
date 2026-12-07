import React, { useEffect, useState } from 'react';
import { useResource, mutate, request, formatDate, label } from './api.js';
import { clearLocalSession } from '../ui/states/http.js';
import {
  PageTitle,
  Panel,
  Field,
  Select,
  Feedback,
  Empty,
  Resource,
  Kpis,
  Bars,
  Badge,
  useAction,
  Confirm,
} from './UI.jsx';
export function Dashboard({ role, go }) {
  const [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [challengeId, setChallenge] = useState(''),
    [status, setStatus] = useState('');
  const query = new URLSearchParams({
    ...(from && { from }),
    ...(to && { to }),
    ...(challengeId && { challengeId }),
    ...(status && { status }),
  });
  const state = useResource(`/${role}/dashboard?${query}`);
  const prefix = role === 'company' ? '/dashboard' : `/${role}`;
  const challenges = useResource(
    role === 'company' ? '/company/challenges' : `/${role}/notifications/unread-count`,
  );
  return (
    <>
      <PageTitle
        title={
          role === 'company'
            ? 'Make room for great talent.'
            : role === 'student'
              ? 'Your next chapter starts here.'
              : 'A clear view of OSF.'
        }
        description={
          role === 'admin'
            ? 'Review applications, protect member privacy, and keep the platform healthy.'
            : 'Real work. Measurable progress. Everything that matters in one place.'
        }
        action={
          <button
            className="ws-button"
            onClick={() =>
              go(
                role === 'company'
                  ? '/dashboard/challenges/new'
                  : role === 'student'
                    ? '/student/challenges'
                    : '/admin/companies',
              )
            }
          >
            {role === 'company'
              ? 'Create a challenge'
              : role === 'student'
                ? 'Explore challenges'
                : 'Review companies'}
          </button>
        }
      />
      <div className="ws-filter-bar">
        <Field label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Field label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        {role === 'company' && (
          <>
            <Select
              label="Challenge"
              value={challengeId}
              onChange={(e) => setChallenge(e.target.value)}
              options={[
                ['', 'All challenges'],
                ...(challenges.data?.challenges || []).map((c) => [c.id, c.roleTitle]),
              ]}
            />
            <Select
              label="Application status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              options={[
                ['', 'All statuses'],
                'PENDING',
                'ACCEPTED',
                'IN_PROGRESS',
                'SUBMITTED',
                'REJECTED',
                'WITHDRAWN',
                'EXPIRED',
              ]}
            />
          </>
        )}
      </div>
      <Resource state={state}>
        {(d) => {
          if (!d) return null;
          const items =
            role === 'company'
              ? [
                  ['Active challenges', d.activeChallenges],
                  ['Total applicants', d.totalApplicants],
                  ['Accepted participants', d.acceptedParticipants],
                  ['Pending evaluations', d.pendingEvaluations],
                  ['Shortlisted', d.shortlisted],
                  ['Selected', d.selected],
                ]
              : role === 'student'
                ? [
                    ['Applied', d.applied],
                    ['Accepted', d.accepted],
                    ['In progress', d.ongoing],
                    ['Submitted', d.completed],
                  ]
                : [
                    ['Companies', d.totalCompanies],
                    ['Students', d.totalStudents],
                    ['Pending reviews', d.pendingCompanyApprovals],
                    ['Active challenges', d.activeChallenges],
                    [
                      'Suspended accounts',
                      (d.suspendedCompanies || 0) + (d.suspendedStudents || 0),
                    ],
                    ['Private-data requests', d.pendingPrivateDataRequests],
                  ];
          return (
            <>
              <Kpis items={items} />
              <div className="ws-grid">
                <Panel
                  title={
                    role === 'company'
                      ? 'From application to selection'
                      : role === 'admin'
                        ? 'Company growth'
                        : 'Your participation history'
                  }
                  eyebrow="PLATFORM ACTIVITY"
                >
                  <Bars
                    title={
                      role === 'company' ? 'Challenge performance funnel' : 'Daily activity (UTC)'
                    }
                    items={
                      role === 'company'
                        ? Object.entries(d.funnel || {}).map(([k, v]) => [label(k), v])
                        : (role === 'admin'
                            ? d.companyRegistrationTrend
                            : d.participationTrend
                          )?.map((x) => [x._id, x.count]) || []
                    }
                  />
                </Panel>
                <Panel
                  title={role === 'admin' ? 'Student participation' : 'Upcoming deadlines'}
                  eyebrow="KEEP MOVING"
                >
                  {role === 'admin' ? (
                    <Bars
                      title="Daily applications (UTC)"
                      items={(d.studentParticipationTrend || []).map((x) => [x._id, x.count])}
                    />
                  ) : d.upcomingDeadlines?.length ? (
                    <div className="ws-list">
                      {d.upcomingDeadlines.slice(0, 6).map((a) => (
                        <div className="ws-list-item" key={a.applicationId}>
                          <div>
                            <strong>Challenge task</strong>
                            <p>{formatDate(a.deadline)}</p>
                          </div>
                          <button
                            className="ws-button ws-button-secondary"
                            onClick={() =>
                              go(
                                role === 'student'
                                  ? `/student/applications/${a.applicationId}`
                                  : `/dashboard/applications/${a.applicationId}`,
                              )
                            }
                          >
                            View task
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Empty title="A little breathing room">
                      There are no upcoming task deadlines.
                    </Empty>
                  )}
                </Panel>
              </div>
              <Panel
                title="Recent activity"
                action={
                  <button
                    className="ws-button ws-button-secondary"
                    onClick={() => go(`${prefix}/notifications`)}
                  >
                    All notifications
                  </button>
                }
              >
                {d.recentActivity?.length ? (
                  <div className="ws-list">
                    {d.recentActivity.map((a, i) => (
                      <div className="ws-list-item" key={i}>
                        <div>
                          <strong>{a.message}</strong>
                          <p>{label(a.event)}</p>
                        </div>
                        <small>{formatDate(a.created_at)}</small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty title="Your activity starts here">
                    Updates will appear as people participate.
                  </Empty>
                )}
              </Panel>
              {role === 'student' && (
                <Panel title="Published performance">
                  {d.evaluations?.length ? (
                    <Bars
                      maxValue={100}
                      title="Evaluation scores out of 100"
                      items={d.evaluations.map((e, i) => [`Evaluation ${i + 1}`, e.weighted_total])}
                    />
                  ) : (
                    <Empty title="Your results are still ahead">
                      Published company evaluations will appear here.
                    </Empty>
                  )}
                </Panel>
              )}
            </>
          );
        }}
      </Resource>
    </>
  );
}
export function Notifications({ role, go }) {
  const [items, setItems] = useState([]),
    [cursor, setCursor] = useState(null),
    [state, setState] = useState({ loading: true, data: null, error: null }),
    [revision, setRevision] = useState(0),
    [loadingMore, setLoadingMore] = useState(false);
  const action = useAction(),
    base = `/${role}/notifications`;
  useEffect(() => {
    const controller = new AbortController();
    setItems([]);
    setCursor(null);
    setState({ loading: true, data: null, error: null });
    request(base, { signal: controller.signal })
      .then((d) => {
        if (!controller.signal.aborted) {
          setItems(d.notifications);
          setCursor(d.nextCursor);
          setState({ loading: false, data: true, error: null });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ loading: false, data: null, error });
      });
    return () => controller.abort();
  }, [role, revision]);
  const read = async (id) =>
    action.run(async () => {
      await mutate(id ? `${base}/${encodeURIComponent(id)}/read` : `${base}/read-all`);
      const stamp = new Date().toISOString();
      setItems((rows) => rows.map((n) => (!id || n.id === id ? { ...n, readAt: stamp } : n)));
      window.dispatchEvent(new Event('osf-notifications-changed'));
    }, 'Notification updated.');
  async function more() {
    if (!cursor || action.busy) return;
    setLoadingMore(true);
    await action.run(async () => {
      const d = await request(`${base}?cursor=${encodeURIComponent(cursor)}`);
      setItems((rows) => {
        const ids = new Set(rows.map((n) => n.id));
        return [...rows, ...d.notifications.filter((n) => !ids.has(n.id))];
      });
      setCursor(d.nextCursor);
    }, '');
    setLoadingMore(false);
  }
  return (
    <>
      <PageTitle
        title="Your updates"
        description="Decisions, deadlines, and next steps, without the noise."
        action={
          <button
            className="ws-button ws-button-secondary"
            disabled={action.busy || state.loading}
            onClick={() => read()}
          >
            Mark all as read
          </button>
        }
      />
      <Feedback error={action.error} message={action.message} />
      <Resource state={{ ...state, refresh: () => setRevision((v) => v + 1) }}>
        {() => (
          <Panel title="Notifications">
            {items.length ? (
              <div className="ws-list">
                {items.map((n) => (
                  <article key={n.id} className="ws-list-item">
                    <div>
                      <Badge value={n.readAt ? 'READ' : 'UNREAD'} />
                      <p>
                        <strong>{n.message}</strong>
                      </p>
                      <small>{formatDate(n.createdAt)}</small>
                    </div>
                    <div className="ws-actions">
                      {!n.readAt && (
                        <button
                          className="ws-button ws-button-secondary"
                          disabled={action.busy}
                          onClick={() => read(n.id)}
                        >
                          Mark read
                        </button>
                      )}
                      <button
                        className="ws-button"
                        onClick={() => {
                          const expected = role === 'company' ? '/dashboard/' : `/${role}/`;
                          if (n.destination?.startsWith(expected)) go(n.destination);
                        }}
                      >
                        View update
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty title="You're all caught up">New updates will appear here.</Empty>
            )}
            {cursor && (
              <button
                className="ws-button ws-button-secondary"
                disabled={action.busy}
                onClick={more}
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            )}
          </Panel>
        )}
      </Resource>
    </>
  );
}
export function PrivacyCenter({ role, studentId: initialId = '' }) {
  const state = useResource(`/${role}/private-data-requests`),
    action = useAction();
  const [studentId, setStudent] = useState(initialId),
    [fields, setFields] = useState([]),
    [reason, setReason] = useState(''),
    [confirm, setConfirm] = useState(null),
    [release, setRelease] = useState(null);
  useEffect(() => setStudent(initialId), [initialId]);
  const supported = [
    'email',
    'phone',
    'college',
    'degree',
    'graduationYear',
    'location',
    'resumeReference',
    'linkedinUrl',
  ];
  async function perform(path, body) {
    const result = await action.run(async () => {
      const d = await mutate(path, body);
      state.refresh();
      return d;
    }, 'Request updated.');
    setConfirm(null);
    return result;
  }
  return (
    <>
      <PageTitle
        title={
          role === 'student' ? 'Your information. Your choice.' : 'Private information requests'
        }
        description={
          role === 'student'
            ? 'Review who is asking, why they need it, and exactly which fields would be shared.'
            : 'Hiring selection comes first. Explicit student consent is required before any release.'
        }
      />
      <Feedback error={action.error} message={action.message} />
      {role === 'company' && (
        <Panel title="Request information for a selected candidate">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await perform('/company/private-data-requests', { studentId, fields, reason });
            }}
          >
            <Field
              label="Selected student ID"
              required
              value={studentId}
              onChange={(e) => setStudent(e.target.value)}
            />
            <fieldset>
              <legend>Required fields</legend>
              <div className="ws-form-grid">
                {supported.map((f) => (
                  <label key={f} className="ws-check">
                    <input
                      type="checkbox"
                      checked={fields.includes(f)}
                      onChange={(e) =>
                        setFields((old) =>
                          e.target.checked ? [...old, f] : old.filter((x) => x !== f),
                        )
                      }
                    />
                    {label(f.replace(/([A-Z])/g, ' $1'))}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label="Why is this information necessary?">
              <textarea
                required
                minLength={10}
                maxLength={2000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <button className="ws-button" disabled={action.busy || !fields.length}>
              Submit request
            </button>
          </form>
        </Panel>
      )}
      <Resource state={state}>
        {(d) => (
          <Panel title="Request history">
            {d?.requests.length ? (
              <div className="ws-list">
                {d.requests.map((p) => (
                  <article className="ws-list-item" key={p.id}>
                    <div>
                      <h3>{p.companyName}</h3>
                      <Badge value={p.status} />
                      <p>{p.reason}</p>
                      <div className="ws-chip-list">
                        {p.fields.map((f) => (
                          <span key={f} className="ws-chip">
                            {label(f.replace(/([A-Z])/g, ' $1'))}
                          </span>
                        ))}
                      </div>
                      <small>Requested {formatDate(p.createdAt)}</small>
                      {role === 'student' && <p>{p.withdrawalNotice}</p>}
                      <details>
                        <summary>Request history</summary>
                        <ul className="ws-timeline">
                          {p.history.map((h, i) => (
                            <li key={i}>
                              {label(h.status)}
                              {h.reason && <p>{h.reason}</p>}
                              <small>
                                {label(h.actor_role)} · {formatDate(h.at)}
                              </small>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </div>
                    <div className="ws-actions">
                      {role === 'student' && p.status === 'AWAITING_STUDENT' && (
                        <>
                          <button
                            className="ws-button"
                            onClick={() =>
                              setConfirm({
                                title: 'Consent to share these fields?',
                                path: `/student/private-data-requests/${p.id}/consent`,
                                body: { accept: true },
                                text: `Share only ${p.fields.join(', ')} with ${p.companyName}. Admin approval is still required.`,
                              })
                            }
                          >
                            Accept request
                          </button>
                          <button
                            className="ws-button ws-button-secondary"
                            disabled={action.busy}
                            onClick={() =>
                              perform(`/student/private-data-requests/${p.id}/consent`, {
                                accept: false,
                              })
                            }
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {role === 'student' &&
                        ['AWAITING_STUDENT', 'CONSENTED', 'APPROVED'].includes(p.status) && (
                          <button
                            className="ws-button ws-button-secondary"
                            onClick={() =>
                              setConfirm({
                                title: 'Withdraw future access?',
                                path: `/student/private-data-requests/${p.id}/withdraw`,
                                text: p.withdrawalNotice,
                              })
                            }
                          >
                            Withdraw consent
                          </button>
                        )}
                      {role === 'admin' && p.status === 'PENDING_ADMIN' && (
                        <button
                          className="ws-button"
                          disabled={action.busy}
                          onClick={() =>
                            perform(`/admin/private-data-requests/${p.id}/request-consent`)
                          }
                        >
                          Ask student for consent
                        </button>
                      )}
                      {role === 'admin' && p.status === 'CONSENTED' && (
                        <button
                          className="ws-button"
                          onClick={() =>
                            setConfirm({
                              title: 'Release consented information?',
                              path: `/admin/private-data-requests/${p.id}/approve`,
                              text: `Release only ${p.fields.join(', ')} to ${p.companyName}.`,
                            })
                          }
                        >
                          Approve release
                        </button>
                      )}
                      {role === 'admin' &&
                        ['PENDING_ADMIN', 'AWAITING_STUDENT', 'CONSENTED'].includes(p.status) && (
                          <button
                            className="ws-button ws-button-secondary"
                            onClick={() =>
                              setConfirm({
                                title: 'Decline this request?',
                                path: `/admin/private-data-requests/${p.id}/deny`,
                                reason: true,
                                text: 'Give a reason visible to the company and student. Do not include confidential administrative notes.',
                              })
                            }
                          >
                            Decline request
                          </button>
                        )}
                      {role === 'company' && p.status === 'APPROVED' && (
                        <button
                          className="ws-button"
                          disabled={action.busy}
                          onClick={() =>
                            action.run(async () => {
                              setRelease({
                                id: p.id,
                                ...(await request(`/company/private-data-requests/${p.id}/data`)),
                              });
                            }, 'Consented data loaded.')
                          }
                        >
                          View approved fields
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty title="No private-data requests">
                Only selected hiring candidates can receive a request.
              </Empty>
            )}
          </Panel>
        )}
      </Resource>
      {release && (
        <Panel
          title="Consented information"
          action={
            <button className="ws-button ws-button-secondary" onClick={() => setRelease(null)}>
              Close information
            </button>
          }
        >
          <dl className="ws-read-rows">
            {Object.entries(release.data).map(([k, v]) => (
              <div key={k}>
                <dt>{label(k)}</dt>
                <dd>{v ?? 'Not provided'}</dd>
              </div>
            ))}
          </dl>
          <p>
            Available only while consent remains active. Do not share beyond the stated purpose.
          </p>
        </Panel>
      )}
      {confirm && (
        <PrivacyConfirm
          key={confirm.path}
          config={confirm}
          busy={action.busy}
          close={() => setConfirm(null)}
          perform={perform}
        />
      )}
    </>
  );
}
function PrivacyConfirm({ config, busy, close, perform }) {
  const [reason, setReason] = useState('');
  return (
    <Confirm
      title={config.title}
      busy={busy}
      onCancel={close}
      onConfirm={() => {
        if (!config.reason || reason.trim().length >= 2)
          perform(config.path, config.reason ? { reason } : config.body);
      }}
    >
      <p>{config.text}</p>
      {config.reason && (
        <Field
          label="Reason"
          required
          minLength={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      )}
    </Confirm>
  );
}
export function AccountSettings({ role, go, email }) {
  const action = useAction();
  const [current, setCurrent] = useState(''),
    [password, setPassword] = useState(''),
    [confirmation, setConfirmation] = useState(''),
    [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const clear = e => { if (e.detail.role === role) { setCurrent(''); setPassword(''); setConfirmation(''); } };
    const restored = () => sessions.refresh();
    window.addEventListener('osf:session-expired', clear);
    window.addEventListener('osf:session-restored', restored);
    return () => { window.removeEventListener('osf:session-expired', clear); window.removeEventListener('osf:session-restored', restored); };
  }, [role]);
  const base = role === 'company' ? '/auth' : `/${role}/auth`;
  const sessions = useResource(
    role === 'admin' ? '/admin/auth/sessions' : `/${role}/notifications/unread-count`,
  );
  const login = role === 'company' ? '/login' : `/${role}/login`;
  return (
    <>
      <PageTitle
        title="Account & security"
        description={email || 'Keep your account secure and manage access.'}
      />
      <div className="ws-grid">
        <Panel title="Change password">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (password !== confirmation) return;
              await action.run(async () => {
                await mutate(`${base}/change-password`, {
                  currentPassword: current,
                  newPassword: password,
                  confirmation,
                });
                setCurrent('');
                setPassword('');
                setConfirmation('');
                if (role === 'admin') go(login);
              }, 'Password changed. Previous sessions were revoked.');
            }}
          >
            <Field
              label="Current password"
              required
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
            <Field
              label="New password"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint="12+ characters with uppercase, lowercase, a number and symbol."
            />
            <Field
              label="Confirm new password"
              type="password"
              required
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              error={confirmation && password !== confirmation ? 'Passwords do not match.' : ''}
            />
            <button className="ws-button" disabled={action.busy || password !== confirmation}>
              Update password
            </button>
          </form>
        </Panel>
        <Panel title="Signed-in devices">
          <p>
            Normal sessions last up to {role === 'admin' ? '4' : '12'} hours.
            {role !== 'admin' && ' Remember Me sessions last up to 30 days.'}
          </p>
          <p>Sign out from every device if you suspect someone else has access.</p>
          <button className="ws-button ws-button-secondary" onClick={() => setConfirm(true)}>
            Sign out all devices
          </button>
          {role === 'admin' && (
            <Resource state={sessions}>
              {(d) => (
                <div className="ws-list">
                  {d?.sessions.map((s) => (
                    <div key={s.id} className="ws-list-item">
                      <div>
                        <strong>{s.current ? 'This device' : 'Other session'}</strong>
                        <p style={{ overflowWrap: 'anywhere' }}>
                          {s.userAgent || 'Device details unavailable'}
                        </p>
                        <small>Expires {formatDate(s.expiresAt)}</small>
                      </div>
                      <button
                        className="ws-button ws-button-secondary"
                        disabled={action.busy}
                        onClick={() =>
                          action.run(async () => {
                            await mutate(`/admin/auth/sessions/${s.id}`, undefined, 'DELETE');
                            if (s.current) clearLocalSession('admin');
                            else sessions.refresh();
                          }, 'Session revoked.')
                        }
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Resource>
          )}
        </Panel>
      </div>
      <Feedback error={action.error} message={action.message} />
      {confirm && (
        <Confirm
          title="Sign out all devices?"
          busy={action.busy}
          onCancel={() => setConfirm(false)}
          onConfirm={() =>
            action.run(async () => {
              await mutate(`${base}/logout-all`);
              go(login);
            }, 'Signed out.')
          }
        >
          <p>This includes the current session. You will need to sign in again.</p>
        </Confirm>
      )}
    </>
  );
}
