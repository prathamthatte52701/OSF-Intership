import React, { useEffect, useState } from 'react';
import Shell from './Shell.jsx';
import AdminLogin from '../admin/AdminLogin.jsx';
import { Dashboard, Notifications, PrivacyCenter, AccountSettings } from './SharedPages.jsx';
import { useResource, mutate, formatDate, label } from './api.js';
import {
  PageTitle,
  Panel,
  Field,
  Select,
  Resource,
  Feedback,
  Empty,
  Badge,
  useAction,
  Confirm,
} from './UI.jsx';
const nav = [
  { title: 'Overview', path: '/admin', icon: '◈' },
  { title: 'Company reviews', path: '/admin/companies', icon: '▥' },
  { title: 'Students', path: '/admin/students', icon: '◎' },
  { title: 'Challenge monitor', path: '/admin/challenges', icon: '▤' },
  { title: 'Private requests', path: '/admin/privacy', icon: '▣' },
  { title: 'Audit trail', path: '/admin/audit', icon: '▧' },
  { title: 'Notifications', path: '/admin/notifications', icon: '♧' },
  { title: 'Settings & sessions', path: '/admin/settings', icon: '⚙' },
];
export default function AdminWorkspace({ path, go }) {
  const session = useResource('/admin/auth/session'),
    action = useAction(),
    clean = path.split('?')[0];
  useEffect(() => {
    if (session.error?.status === 401 && clean !== '/admin/login') go('/admin/login');
    if (session.data?.authenticated && clean === '/admin/login') go('/admin');
  }, [session.data, session.error, clean]);
  if (clean === '/admin/login')
    return (
      <AdminLogin
        go={go}
        onLogin={async () => {
          session.refresh();
          go('/admin');
        }}
      />
    );
  if (!session.data)
    return (
      <div className="auth-v2">
        <main className="auth-v2-card narrow">
          <Resource state={session}>{() => null}</Resource>
        </main>
      </div>
    );
  let page;
  if (clean === '/admin') page = <Dashboard role="admin" go={go} />;
  else if (clean === '/admin/companies') page = <CompanyQueue go={go} />;
  else if (/^\/admin\/companies\/[^/]+$/.test(clean))
    page = <CompanyReview id={clean.split('/')[3]} go={go} />;
  else if (clean === '/admin/students') page = <StudentManagement />;
  else if (clean === '/admin/challenges') page = <ChallengeMonitor />;
  else if (clean.startsWith('/admin/privacy')) page = <PrivacyCenter role="admin" />;
  else if (clean === '/admin/audit') page = <AuditTrail />;
  else if (clean === '/admin/notifications') page = <Notifications role="admin" go={go} />;
  else if (['/admin/settings', '/admin/sessions'].includes(clean))
    page = <AccountSettings role="admin" go={go} email={session.data.email} />;
  else
    page = (
      <Empty title="Page not found">
        <button className="ws-button" onClick={() => go('/admin')}>
          Back to overview
        </button>
      </Empty>
    );
  return (
    <Shell
      role="admin"
      name={session.data.name || 'OSF Admin'}
      email={session.data.email}
      path={clean}
      go={go}
      nav={nav}
      logout={() =>
        action.run(async () => {
          await mutate('/admin/auth/logout');
          session.setData(null);
          go('/admin/login');
        }, 'Signed out.')
      }
    >
      <Feedback error={action.error} />
      {page}
    </Shell>
  );
}
function CompanyQueue({ go }) {
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(0);
  const state = useResource(
    `/admin/companies?${new URLSearchParams({ ...(search && { search }), ...(status && { status }) })}`,
  );
  useEffect(() => setPage(0), [search, status]);
  return (
    <>
      <PageTitle
        title="A trusted company starts here."
        description="Review identity, policies, and history before granting operational access."
      />
      <div className="ws-filter-bar">
        <Field
          label="Search company name or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          label="Approval status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          options={[
            ['', 'All statuses'],
            'PENDING_APPROVAL',
            'UNDER_REVIEW',
            'MORE_INFORMATION_REQUIRED',
            'APPROVED',
            'REJECTED',
            'SUSPENDED',
          ]}
        />
      </div>
      <Resource state={state}>
        {(d) => (
          <Panel title="Company review queue">
            {d.companies.length ? (
              <>
                <div
                  className="ws-table-wrap"
                  tabIndex={0}
                  role="region"
                  aria-label="Scrollable results table"
                >
                  <table className="ws-table">
                    <thead>
                      <tr>
                        <th>Company</th>
                        <th>Approval</th>
                        <th>Email verified</th>
                        <th>Registered</th>
                        <th>Review</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.companies.slice(page * 20, page * 20 + 20).map((c) => (
                        <tr key={c._id}>
                          <td>
                            <strong>{c.company_name}</strong>
                            <p>{c.email}</p>
                          </td>
                          <td>
                            <Badge value={c.approval_status || 'PENDING_APPROVAL'} />
                          </td>
                          <td>{c.verified_at ? 'Verified' : 'Awaiting verification'}</td>
                          <td>{formatDate(c.created_at)}</td>
                          <td>
                            <button onClick={() => go(`/admin/companies/${c._id}`)}>
                              Review company
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} setPage={setPage} total={d.companies.length} />
              </>
            ) : (
              <Empty title="No companies match this view">Try another status or search.</Empty>
            )}
          </Panel>
        )}
      </Resource>
    </>
  );
}
function CompanyReview({ id, go }) {
  const state = useResource(`/admin/companies/${id}`),
    challenges = useResource('/admin/challenges'),
    action = useAction();
  const [decision, setDecision] = useState(''),
    [reason, setReason] = useState(''),
    [confirm, setConfirm] = useState(null);
  const transitions = {
    PENDING_APPROVAL: ['UNDER_REVIEW'],
    UNDER_REVIEW: ['MORE_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED'],
    MORE_INFORMATION_REQUIRED: [],
    APPROVED: ['SUSPENDED'],
    REJECTED: [],
    SUSPENDED: ['APPROVED'],
  };
  async function apply() {
    if (
      ['REJECTED', 'MORE_INFORMATION_REQUIRED', 'SUSPENDED'].includes(decision) &&
      reason.trim().length < 2
    )
      return;
    await action.run(async () => {
      await mutate(`/admin/companies/${id}/approval`, { status: decision, reason });
      state.refresh();
      challenges.refresh();
      setConfirm(null);
      setDecision('');
      setReason('');
    }, 'Company decision recorded.');
  }
  return (
    <>
      <PageTitle
        title={state.data?.company.company_name || 'Company review'}
        description="Email verification confirms mailbox ownership. Your review determines company approval."
        action={
          <button className="ws-button ws-button-secondary" onClick={() => go('/admin/companies')}>
            Back to queue
          </button>
        }
      />
      <Feedback error={action.error} message={action.message} />
      <Resource state={state}>
        {(d) => {
          const c = d.company,
            status = c.approval_status || 'PENDING_APPROVAL';
          return (
            <>
              <div className="ws-detail-grid">
                <Panel title="Application details" action={<Badge value={status} />}>
                  {d.logoUrl && (
                    <img
                      src={d.logoUrl}
                      alt="Registered company logo"
                      style={{ width: 110, maxHeight: 90, objectFit: 'contain', marginBottom: 20 }}
                    />
                  )}
                  <dl className="ws-read-rows">
                    {[
                      ['Company', c.company_name],
                      ['Industry', c.industry === 'Other' ? c.industry_other : c.industry],
                      ['Size', c.company_size],
                      ['Description', c.description],
                      ['Website', c.website],
                      ['LinkedIn', c.linkedin],
                      [
                        'Representative',
                        `${c.contact_name} · ${c.designation || 'Designation missing'}`,
                      ],
                      ['Company email', c.email],
                      ['Phone', c.phone_e164],
                      [
                        'Headquarters',
                        `${c.address1 || ''}, ${c.address2 || ''}, ${c.city}, ${c.state || ''}, ${c.postal || ''}, ${c.country}`,
                      ],
                      ['PAN', c.pan],
                      ['MSME / Udyam', c.msme],
                      [
                        'Policy versions',
                        c.policy_acceptance
                          ? `${c.policy_acceptance.termsVersion} / ${c.policy_acceptance.privacyVersion}`
                          : 'Not recorded',
                      ],
                      ['Policy accepted', formatDate(c.policy_acceptance?.acceptedAt)],
                      ['Email verified', formatDate(c.verified_at)],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v || 'Not provided'}</dd>
                      </div>
                    ))}
                  </dl>
                  {d.possibleDuplicates.length > 0 && (
                    <Feedback
                      error={`Possible similar company names: ${d.possibleDuplicates.map((x) => x.company_name).join(', ')}. This is a review flag, not an automatic rejection.`}
                    />
                  )}
                </Panel>
                <Panel title="Review decision">
                  <p>
                    {c.approval_reason ||
                      'Choose a permitted next step and explain consequential decisions.'}
                  </p>
                  {transitions[status]?.length ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setConfirm('decision');
                      }}
                    >
                      <Select
                        label="Next approval status"
                        required
                        value={decision}
                        onChange={(e) => setDecision(e.target.value)}
                        options={[['', 'Choose action'], ...transitions[status]]}
                      />
                      <Field
                        label="Reason"
                        hint="Required for rejection, more information, and suspension."
                      >
                        <textarea
                          required={['REJECTED', 'MORE_INFORMATION_REQUIRED', 'SUSPENDED'].includes(
                            decision,
                          )}
                          minLength={2}
                          maxLength={2000}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </Field>
                      <button className="ws-button" disabled={action.busy || !decision}>
                        Review & confirm
                      </button>
                    </form>
                  ) : (
                    <p>
                      The company must correct and resubmit its existing application before a new
                      review.
                    </p>
                  )}
                  <h3>Approval history</h3>
                  <ul className="ws-timeline">
                    {d.history.map((h) => (
                      <li key={h._id}>
                        <strong>
                          {label(h.previous_status)} → {label(h.new_status)}
                        </strong>
                        <p>{h.reason}</p>
                        <small>
                          {label(h.actor_role)} · {formatDate(h.created_at)}
                        </small>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
              <Panel title="Company-suspended challenges">
                <p>
                  Reinstating the company does not resume challenges automatically. Restore only
                  those suspended by company-level action.
                </p>
                {(challenges.data?.challenges || [])
                  .filter((ch) => ch.company_id === id && ch.status === 'SUSPENDED')
                  .map((ch) => (
                    <div className="ws-list-item" key={ch._id}>
                      <div>
                        <strong>{ch.role_title}</strong>
                        <p>Previous state: {label(ch.suspended_from)}</p>
                      </div>
                      <button
                        className="ws-button ws-button-secondary"
                        disabled={status !== 'APPROVED' || action.busy}
                        onClick={() => setConfirm(ch._id)}
                      >
                        Authorize resume
                      </button>
                    </div>
                  ))}
              </Panel>
            </>
          );
        }}
      </Resource>
      {confirm && (
        <Confirm
          title={
            confirm === 'decision'
              ? `${label(decision)} this company?`
              : 'Authorize challenge resumption?'
          }
          busy={action.busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            confirm === 'decision'
              ? apply()
              : action.run(async () => {
                  if (reason.trim().length < 2) throw new Error('Provide a resume reason.');
                  await mutate(`/admin/companies/${id}/challenges/${confirm}/resume`, { reason });
                  challenges.refresh();
                  setConfirm(null);
                }, 'Challenge resumed with compensated task time.')
          }
        >
          <p>
            {confirm === 'decision'
              ? decision === 'SUSPENDED'
                ? 'Active challenges will be suspended, operations locked, and participants notified. Their work is preserved.'
                : `Record ${label(decision)} in the approval history.`
              : 'Active participants receive time compensation. Previously closed or archived challenges cannot be resumed.'}
          </p>
          {confirm !== 'decision' && (
            <Field
              label="Authorization reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              minLength={2}
            />
          )}
          <Feedback error={action.error} />
        </Confirm>
      )}
    </>
  );
}
function StudentManagement() {
  const state = useResource('/admin/students'),
    action = useAction();
  const [search, setSearch] = useState(''),
    [confirm, setConfirm] = useState(null),
    [reason, setReason] = useState(''),
    [page, setPage] = useState(0);
  return (
    <>
      <PageTitle
        title="Student accounts"
        description="Manage account access while preserving projects, submissions, and evaluation history."
      />
      <Field
        label="Search email"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(0);
        }}
      />
      <Feedback error={action.error} message={action.message} />
      <Resource state={state}>
        {(d) => {
          const rows = d.students.filter((s) =>
            s.email.toLowerCase().includes(search.toLowerCase()),
          );
          return (
            <Panel title="Account directory">
              <div
                className="ws-table-wrap"
                tabIndex={0}
                role="region"
                aria-label="Scrollable results table"
              >
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th>Student account</th>
                      <th>Status</th>
                      <th>Joined</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(page * 20, page * 20 + 20).map((s) => (
                      <tr key={s._id}>
                        <td>{s.email}</td>
                        <td>
                          <Badge value={s.account_status} />
                        </td>
                        <td>{formatDate(s.created_at)}</td>
                        <td>
                          <button
                            onClick={() => {
                              setConfirm(s);
                              setReason('');
                            }}
                          >
                            {s.account_status === 'SUSPENDED' ? 'Reinstate' : 'Suspend'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.length && <Empty title="No matching student accounts" />}
              <Pagination page={page} setPage={setPage} total={rows.length} />
            </Panel>
          );
        }}
      </Resource>
      {confirm && (
        <Confirm
          title={`${confirm.account_status === 'SUSPENDED' ? 'Reinstate' : 'Suspend'} this account?`}
          busy={action.busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            action.run(async () => {
              if (reason.trim().length < 2) throw new Error('A reason is required.');
              await mutate(`/admin/students/${confirm._id}/status`, {
                status: confirm.account_status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED',
                reason,
              });
              state.refresh();
              setConfirm(null);
            }, 'Student account updated.')
          }
        >
          <p>{confirm.email}. Existing work is preserved; active sessions are revoked.</p>
          <Field
            label="Reason"
            required
            minLength={2}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Feedback error={action.error} />
        </Confirm>
      )}
    </>
  );
}
function ChallengeMonitor() {
  const state = useResource('/admin/challenges');
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(0);
  return (
    <>
      <PageTitle
        title="Challenge monitor"
        description="A platform-wide view for oversight. Companies publish directly after approval; individual challenge suspension is not available."
      />
      <div className="ws-filter-bar">
        <Field
          label="Search title"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <Select
          label="Status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(0);
          }}
          options={[
            ['', 'All statuses'],
            'ACTIVE',
            'EXPIRED',
            'DRAFT',
            'PUBLISHED',
            'PAUSED',
            'CLOSED',
            'SUSPENDED',
            'ARCHIVED',
          ]}
        />
      </div>
      <Resource state={state}>
        {(d) => {
          const rows = d.challenges.filter(
            (c) =>
              (!status ||
                (status === 'ACTIVE'
                  ? c.isActive
                  : status === 'EXPIRED'
                    ? c.isExpired
                    : c.status === status)) &&
              c.role_title.toLowerCase().includes(search.toLowerCase()),
          );
          return (
            <Panel title="Platform challenges">
              <div
                className="ws-table-wrap"
                tabIndex={0}
                role="region"
                aria-label="Scrollable results table"
              >
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th>Title / domain</th>
                      <th>Status</th>
                      <th>Company ID</th>
                      <th>Final deadline</th>
                      <th>Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(page * 20, page * 20 + 20).map((c) => (
                      <tr key={c._id}>
                        <td>
                          <strong>{c.role_title}</strong>
                          <p>{c.domain}</p>
                        </td>
                        <td>
                          <Badge
                            value={c.status === 'PUBLISHED' && c.isExpired ? 'EXPIRED' : c.status}
                          />
                        </td>
                        <td>{c.company_id}</td>
                        <td>{formatDate(c.overall_deadline)}</td>
                        <td>
                          <details>
                            <summary>Requirements</summary>
                            <p>{c.task_description}</p>
                            <p>Deliverables: {c.expected_deliverables}</p>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.length && <Empty title="No matching challenges" />}
              <Pagination page={page} setPage={setPage} total={rows.length} />
            </Panel>
          );
        }}
      </Resource>
    </>
  );
}
function AuditTrail() {
  const state = useResource('/admin/audit-logs'),
    [page, setPage] = useState(0);
  return (
    <>
      <PageTitle
        title="Administrative audit trail"
        description="A durable record of approval, account, and private-data decisions."
      />
      <Resource state={state}>
        {(d) => (
          <Panel title="Recent audit events">
            {d.entries.length ? (
              <>
                <div
                  className="ws-table-wrap"
                  tabIndex={0}
                  role="region"
                  aria-label="Scrollable results table"
                >
                  <table className="ws-table">
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Actor</th>
                        <th>Resource</th>
                        <th>Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.entries.slice(page * 20, page * 20 + 20).map((e) => (
                        <tr key={e._id}>
                          <td>{e.action}</td>
                          <td>
                            {label(e.actor_role)}
                            <p>{e.actor_id}</p>
                          </td>
                          <td>{e.resource_id}</td>
                          <td>{formatDate(e.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} setPage={setPage} total={d.entries.length} />
              </>
            ) : (
              <Empty title="No audit events yet" />
            )}
          </Panel>
        )}
      </Resource>
    </>
  );
}
function Pagination({ page, setPage, total }) {
  return (
    <div className="ws-actions">
      <button
        className="ws-button ws-button-secondary"
        disabled={page === 0}
        onClick={() => setPage((p) => p - 1)}
      >
        Previous
      </button>
      <span>
        Page {page + 1} · {total} records
      </span>
      <button
        className="ws-button ws-button-secondary"
        disabled={(page + 1) * 20 >= total}
        onClick={() => setPage((p) => p + 1)}
      >
        Next
      </button>
    </div>
  );
}
