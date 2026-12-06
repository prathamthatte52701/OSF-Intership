import React, { useRef, useState } from 'react';
import { useResource, mutate, formatDate, label } from '../../workspace/api.js';
import { Field, useAction } from '../../workspace/UI.jsx';
import {
  ConfirmDialog,
  EmptyState,
  PageStrip,
  Region,
  SeverityBadge,
  Toast,
  rowKeys,
  useSlashSearch,
  StateNoResults,
} from '../ui/kit.jsx';

const STATUS = {
  PENDING: ['warning', 'Pending'],
  ACCEPTED: ['info', 'Accepted'],
  IN_PROGRESS: ['info', 'In progress'],
  SUBMITTED: ['success', 'Submitted'],
  REJECTED: ['high', 'Rejected'],
  WITHDRAWN: ['partial', 'Withdrawn'],
  EXPIRED: ['warning', 'Expired'],
};
const OUTCOME = {
  SHORTLISTED: ['info', 'Shortlisted'],
  SELECTED: ['success', 'Selected'],
  NOT_SELECTED: ['high', 'Not selected'],
};
const pill = (map, value) =>
  value ? (
    <SeverityBadge level={map[value]?.[0] || 'info'} text={map[value]?.[1] || label(value)} />
  ) : (
    <span className="cp-cell-sub">No decision</span>
  );

export default function Applicants({ id, go }) {
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [evaluated, setEvaluated] = useState(''),
    [sort, setSort] = useState('applied'),
    [reason, setReason] = useState(''),
    [confirm, setConfirm] = useState(null);
  const box = useRef(null);
  useSlashSearch(box);
  const query = new URLSearchParams({
    ...(search && { search }),
    ...(status && { status }),
    ...(evaluated && { evaluated }),
  });
  const state = useResource(`/company/challenges/${id}/applications?${query}`),
    challenge = useResource(`/company/challenges/${id}`),
    ranking = useResource(`/company/challenges/${id}/rankings`),
    action = useAction();
  const ranks = new Map(ranking.data?.rankings.map((r) => [r.application_id, r.rank]) || []);
  const c = challenge.data?.challenge;
  const list = [...(state.data?.applications || [])];
  if (sort === 'name') list.sort((a, b) => a.fullName.localeCompare(b.fullName));
  if (sort === 'score') list.sort((a, b) => (b.weightedTotal ?? -1) - (a.weightedTotal ?? -1));
  const filtered = Boolean(search || status || evaluated);
  async function decide() {
    await action.run(
      async () => {
        await mutate(`/company/applications/${confirm.id}/${confirm.action}`, { reason });
        setConfirm(null);
        setReason('');
        state.refresh();
        challenge.refresh();
      },
      confirm.action === 'accept'
        ? `${confirm.name} accepted. They are notified.`
        : `${confirm.name} rejected. They are notified.`,
    );
  }
  const open = (a) => go(`/dashboard/applications/${a.id}`);
  return (
    <>
      <PageStrip
        title={c?.roleTitle || 'Challenge applicants'}
        description="Acceptance reserves a participant slot. Public profile only: name, skills and projects."
        accent="#1c7c7d"
        counters={[
          ['Applications', state.data ? list.length : '…'],
          ['Accepted', `${c?.acceptedCount || 0} / ${c?.candidateCount || '…'}`],
        ]}
        action={
          <button
            type="button"
            className="cp-btn cp-btn-secondary"
            onClick={() => go('/dashboard/challenges')}
          >
            All challenges
          </button>
        }
      />
      <Toast error={!confirm && action.error} message={action.message} clear={action.clear} />
      <div>
        <div className="cp-toolbar" role="search">
          <div className="cp-fieldwrap" ref={box}>
            <Field
              label="Search student name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <label>
            Application status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {Object.keys(STATUS).map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Evaluation
            <select value={evaluated} onChange={(e) => setEvaluated(e.target.value)}>
              <option value="">All submissions</option>
              <option value="true">Evaluated</option>
              <option value="false">Unevaluated</option>
            </select>
          </label>
          <label>
            Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="applied">Applied order</option>
              <option value="name">Name A to Z</option>
              <option value="score">Highest score</option>
            </select>
          </label>
          <span className="cp-count" aria-live="polite">
            {state.data ? `${list.length} applications` : ''}
          </span>
        </div>
        <div className="cp-tablebox">
          <Region state={state}>
            {() =>
              list.length ? (
                <div className="cp-table-wrap">
                  <table className="cp-table ws-table">
                    <caption className="cp-sr">
                      Applicants. Arrow keys move between rows, Enter opens the review.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Student</th>
                        <th scope="col">Status</th>
                        <th scope="col">Deadline</th>
                        <th scope="col">Score / rank</th>
                        <th scope="col">Decision</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((a, i) => (
                        <tr
                          key={a.id}
                          data-row
                          tabIndex={i === 0 ? 0 : -1}
                          onClick={() => open(a)}
                          onKeyDown={rowKeys(() => open(a))}
                          onFocus={(e) => e.currentTarget.setAttribute('tabindex', '0')}
                          onBlur={(e) => i && e.currentTarget.setAttribute('tabindex', '-1')}
                        >
                          <td data-label="Student">
                            <strong>{a.fullName}</strong>
                            <span className="cp-chips">
                              {a.skills.slice(0, 4).map((s) => (
                                <span className="cp-chip" key={s}>
                                  {s}
                                </span>
                              ))}
                            </span>
                          </td>
                          <td data-label="Status">{pill(STATUS, a.status)}</td>
                          <td data-label="Deadline">{formatDate(a.individualDeadline)}</td>
                          <td data-label="Score">
                            {a.weightedTotal != null
                              ? `${a.weightedTotal}/100 · #${ranks.get(a.id) || '—'}`
                              : label(a.evaluationStatus) || 'Not evaluated'}
                          </td>
                          <td data-label="Decision">{pill(OUTCOME, a.outcome)}</td>
                          <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
                            <span className="cp-rowactions">
                              <button
                                type="button"
                                className="cp-btn cp-btn-secondary cp-btn-sm"
                                onClick={() => open(a)}
                              >
                                Review application
                              </button>
                              {a.status === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    className="cp-btn cp-btn-primary cp-btn-sm"
                                    disabled={action.busy}
                                    onClick={() =>
                                      setConfirm({ id: a.id, action: 'accept', name: a.fullName })
                                    }
                                  >
                                    Accept
                                  </button>
                                  <button
                                    type="button"
                                    className="cp-btn cp-btn-danger-outline cp-btn-sm"
                                    disabled={action.busy}
                                    onClick={() =>
                                      setConfirm({ id: a.id, action: 'reject', name: a.fullName })
                                    }
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : filtered ? (
                <StateNoResults
                  what="applications"
                  search={search}
                  filters={[
                    { label: 'Status', value: status && label(status) },
                    {
                      label: 'Evaluation',
                      value: evaluated && (evaluated === 'true' ? 'Evaluated' : 'Unevaluated'),
                    },
                  ]}
                  onClearSearch={() => setSearch('')}
                  onClearFilters={() => {
                    setSearch('');
                    setStatus('');
                    setEvaluated('');
                  }}
                />
              ) : (
                <EmptyState title="No applications yet">
                  Students who apply will appear here.
                </EmptyState>
              )
            }
          </Region>
        </div>
      </div>
      {confirm && (
        <ConfirmDialog
          title={`${label(confirm.action)} ${confirm.name}?`}
          busy={action.busy}
          danger={confirm.action === 'reject'}
          onCancel={() => setConfirm(null)}
          onConfirm={decide}
        >
          {confirm.action === 'accept' ? (
            <p>
              This reserves one accepted participant slot. The student is notified, and their timer
              starts only when they choose to start.
            </p>
          ) : (
            <Field label="Rejection reason (optional)">
              <textarea
                maxLength={2000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
          )}
          {confirm.action === 'reject' && (
            <small className="cp-hint">{reason.length} / 2000. The student is notified.</small>
          )}
          {action.error && <p role="alert">{action.error.message}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}
