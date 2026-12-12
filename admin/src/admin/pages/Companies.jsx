import React, { useState } from 'react';
import { useResource, mutate, formatDate, label } from '@osf/client/workspace/api.js';
import { Field, Select, useAction } from '@osf/client/workspace/UI.jsx';
import { FormField, fieldErrors } from '@osf/client/ui/states/index.js';
import {
  Avatar,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  PageHeader,
  Region,
  SeverityBadge,
  StatusPill,
  Toast,
  usePaged,
  StateNoResults,
} from '../ui/kit.jsx';
import { stateOf } from '../ui/severity.js';

const STATUSES = [
  'PENDING_APPROVAL',
  'UNDER_REVIEW',
  'MORE_INFORMATION_REQUIRED',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
];
const statusOf = (c) => c.approval_status || 'PENDING_APPROVAL';

export function CompanyQueue({ go }) {
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState('');
  const query = new URLSearchParams({ ...(search && { search }), ...(status && { status }) });
  const state = useResource(`/admin/companies?${query}`),
    all = useResource('/admin/companies');
  const paged = usePaged(state.data?.companies || [], `${search}|${status}`);
  const count = (v) => all.data?.companies.filter((c) => !v || statusOf(c) === v).length ?? '';
  return (
    <>
      <PageHeader
        title="Company reviews"
        description="Review identity, policies, and history before granting access."
        icon="building"
        accent="#1c7c7d"
      />
      <Card>
        <div className="ap-tabs" role="group" aria-label="Filter by approval status">
          {['', ...STATUSES].map((v) => (
            <button
              type="button"
              key={v || 'all'}
              aria-pressed={status === v}
              onClick={() => setStatus(v)}
            >
              {v ? stateOf('company', v).text : 'All'} <b>{count(v)}</b>
            </button>
          ))}
        </div>
        <div className="ap-filters">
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
              ...STATUSES.map((v) => [v, stateOf('company', v).text]),
            ]}
          />
        </div>
        <Region state={state}>
          {(d) =>
            d.companies.length ? (
              <>
                <DataTable
                  label="Company review queue"
                  rowKey="_id"
                  rows={paged.rows}
                  columns={[
                    {
                      title: 'Company',
                      cell: (c) => (
                        <span className="ap-who">
                          <Avatar name={c.company_name} />
                          <div>
                            <strong>{c.company_name}</strong>
                            <small>{c.email}</small>
                          </div>
                        </span>
                      ),
                    },
                    {
                      title: 'Approval',
                      cell: (c) => <StatusPill kind="company" value={statusOf(c)} />,
                    },
                    {
                      title: 'Email',
                      cell: (c) => (
                        <SeverityBadge
                          level={c.verified_at ? 'success' : 'partial'}
                          text={c.verified_at ? 'Verified' : 'Awaiting verification'}
                        />
                      ),
                    },
                    { title: 'Registered', cell: (c) => formatDate(c.created_at) },
                    {
                      title: 'Action',
                      cell: (c) => (
                        <button
                          type="button"
                          className="ap-btn ap-btn-outline"
                          onClick={() => go(`/admin/companies/${c._id}`)}
                        >
                          Review company
                        </button>
                      ),
                    },
                  ]}
                />
                {paged.pager}
              </>
            ) : search || status ? (
              <StateNoResults
                what="companies"
                search={search}
                filters={[{ label: 'Status', value: status && stateOf('company', status).text }]}
                onClearSearch={() => setSearch('')}
                onClearFilters={() => {
                  setSearch('');
                  setStatus('');
                }}
              />
            ) : (
              <EmptyState title="No companies have registered yet">
                New company applications will appear here for review.
              </EmptyState>
            )
          }
        </Region>
      </Card>
    </>
  );
}

const TRANSITIONS = {
  PENDING_APPROVAL: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['MORE_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED'],
  MORE_INFORMATION_REQUIRED: [],
  APPROVED: ['SUSPENDED'],
  REJECTED: [],
  SUSPENDED: ['APPROVED'],
};
const NEEDS_REASON = ['REJECTED', 'MORE_INFORMATION_REQUIRED', 'SUSPENDED'];

export function CompanyReview({ id, go }) {
  const state = useResource(`/admin/companies/${id}`),
    challenges = useResource('/admin/challenges'),
    action = useAction();
  const [decision, setDecision] = useState(''),
    [reason, setReason] = useState(''),
    [confirm, setConfirm] = useState(null),
    [tried, setTried] = useState(false);
  async function apply() {
    if (NEEDS_REASON.includes(decision) && reason.trim().length < 2) return;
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
      <PageHeader
        title={state.data?.company.company_name || 'Company review'}
        description="Email verification confirms mailbox ownership. Your review determines company approval."
        icon="building"
        accent="#1c7c7d"
        action={
          <button
            type="button"
            className="ap-btn ap-btn-outline"
            onClick={() => go('/admin/companies')}
          >
            Back to queue
          </button>
        }
      />
      <Toast error={action.error} message={action.message} />
      <Region state={state} rows={8}>
        {(d) => {
          const c = d.company,
            status = statusOf(c);
          const suspended = (challenges.data?.challenges || []).filter(
            (ch) => ch.company_id === id && ch.status === 'SUSPENDED',
          );
          return (
            <>
              <div className="ap-two-asymmetric">
                <Card
                  title="Application details"
                  action={<StatusPill kind="company" value={status} />}
                >
                  {d.logoUrl && (
                    <img
                      src={d.logoUrl}
                      alt="Registered company logo"
                      style={{ width: 110, maxHeight: 90, objectFit: 'contain', marginBottom: 12 }}
                    />
                  )}
                  <dl className="ap-facts">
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
                        [c.address1, c.address2, c.city, c.state, c.postal, c.country]
                          .filter(Boolean)
                          .join(', '),
                      ],
                      ['PAN', c.pan],
                      ['MSME / Udyam', c.msme],
                      [
                        'Policy versions',
                        c.policy_acceptance
                          ? `${c.policy_acceptance.termsVersion} / ${c.policy_acceptance.privacyVersion}`
                          : 'Not recorded',
                      ],
                      [
                        'Policy accepted',
                        c.policy_acceptance?.acceptedAt &&
                          formatDate(c.policy_acceptance.acceptedAt),
                      ],
                      ['Email verified', c.verified_at && formatDate(c.verified_at)],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v || 'Not provided'}</dd>
                      </div>
                    ))}
                  </dl>
                  {d.possibleDuplicates.length > 0 && (
                    <p role="alert">
                      <SeverityBadge level="partial" text="Review flag" /> Possible similar company
                      names: {d.possibleDuplicates.map((x) => x.company_name).join(', ')}. This is
                      not an automatic rejection.
                    </p>
                  )}
                </Card>
                <Card title="Review decision">
                  <p>
                    {c.approval_reason ||
                      'Choose a permitted next step and explain consequential decisions.'}
                  </p>
                  {TRANSITIONS[status]?.length ? (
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
                        options={[['', 'Choose action'], ...TRANSITIONS[status]]}
                      />
                      <Field
                        label="Reason"
                        hint="Required for rejection, more information, and suspension."
                      >
                        <textarea
                          required={NEEDS_REASON.includes(decision)}
                          minLength={2}
                          maxLength={2000}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </Field>
                      <button
                        type="submit"
                        className="ap-btn ap-btn-primary"
                        disabled={action.busy || !decision}
                      >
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
                  {d.history.length ? (
                    <ul className="ap-list">
                      {d.history.map((h) => (
                        <li key={h._id}>
                          <span className="ap-grow">
                            <strong>
                              {label(h.previous_status)} → {label(h.new_status)}
                            </strong>
                            <br />
                            {h.reason}
                            <br />
                            <small>
                              {label(h.actor_role)} · {formatDate(h.created_at)}
                            </small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No decisions recorded yet.</p>
                  )}
                </Card>
              </div>
              <Card title="Company-suspended challenges">
                <p>
                  Reinstating the company does not resume challenges automatically. Restore only
                  those suspended by company-level action.
                </p>
                <ul className="ap-list">
                  {suspended.map((ch) => (
                    <li key={ch._id}>
                      <span className="ap-grow">
                        <strong>{ch.role_title}</strong>
                        <br />
                        <small>Previous state: {label(ch.suspended_from)}</small>
                      </span>
                      <button
                        type="button"
                        className="ap-btn ap-btn-outline"
                        disabled={status !== 'APPROVED' || action.busy}
                        onClick={() => setConfirm(ch._id)}
                      >
                        Authorize resume
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          );
        }}
      </Region>
      {confirm && (
        <ConfirmDialog
          title={
            confirm === 'decision'
              ? `${label(decision)} this company?`
              : 'Authorize challenge resumption?'
          }
          busy={action.busy}
          danger={['REJECTED', 'SUSPENDED'].includes(decision) && confirm === 'decision'}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            confirm === 'decision'
              ? apply()
              : (setTried(true), reason.trim().length < 2)
                ? undefined
                : action.run(async () => {
                    await mutate(`/admin/companies/${id}/challenges/${confirm}/resume`, { reason });
                    challenges.refresh();
                    setConfirm(null);
                  }, 'Challenge resumed with compensated task time.')
          }
        >
          <p>
            {confirm !== 'decision'
              ? 'Active participants receive time compensation and are notified. Closed or archived challenges cannot be resumed.'
              : decision === 'SUSPENDED'
                ? 'Active challenges will be suspended, operations locked, and participants notified. Their work is preserved.'
                : `Record ${stateOf('company', decision).text} in the approval history. The company is informed of the decision.`}
          </p>
          {confirm !== 'decision' && (
            <FormField
              label="Authorization reason"
              required
              min={2}
              max={2000}
              focusOnError
              error={
                tried && reason.trim().length < 2
                  ? 'Enter a reason of 2 to 2000 characters.'
                  : fieldErrors(action.error, ['reason']).mine.reason
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          {action.error && <p role="alert">{action.error.message}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}
