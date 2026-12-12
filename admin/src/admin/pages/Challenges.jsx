import React, { useEffect, useState } from 'react';
import { useResource, mutate, formatDate } from '@osf/client/workspace/api.js';
import { Field, Select, useAction } from '@osf/client/workspace/UI.jsx';
import { FormField, fieldErrors } from '@osf/client/ui/states/index.js';
import {
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  PageHeader,
  Region,
  StatusPill,
  Toast,
  StateNoResults,
} from '../ui/kit.jsx';
import { stateOf } from '../ui/severity.js';
import ExportCsv from '../ui/ExportCsv.jsx';

const FILTERS = [
  'ACTIVE',
  'EXPIRED',
  'DRAFT',
  'PUBLISHED',
  'PAUSED',
  'CLOSED',
  'SUSPENDED',
  'ARCHIVED',
];

function Deadline({ challenge }) {
  const left = Date.parse(challenge.overall_deadline) - Date.now();
  if (!Number.isFinite(left)) return 'Not set';
  return (
    <span>
      {formatDate(challenge.overall_deadline)}
      <br />
      {left <= 0 ? (
        <small>Deadline passed</small>
      ) : left < 86400000 ? (
        <small className="ap-soon">⚠ Under 24 hours left</small>
      ) : (
        <small>{Math.floor(left / 86400000)} days left</small>
      )}
    </span>
  );
}

const Requirements = ({ challenge }) => (
  <details>
    <summary>Requirements</summary>
    <p>{challenge.task_description}</p>
    <p>Deliverables: {challenge.expected_deliverables}</p>
    {challenge.closedBy && (
      <p>
        Closed by {challenge.closedBy === 'ADMIN' ? 'OSF administration' : challenge.closedBy}:{' '}
        {challenge.closedReason}
      </p>
    )}
  </details>
);

const shown = (c) => (c.status === 'PUBLISHED' && c.isExpired ? 'EXPIRED' : c.status);

export default function Challenges() {
  const action = useAction();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = useState('table');
  const [closing, setClosing] = useState(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [page, setPage] = useState(1);
  const limit = 30;
  const query = new URLSearchParams({ page: String(page), limit: String(limit), ...(search ? { search } : {}), ...(status ? { status } : {}) });
  const state = useResource(`/admin/challenges?${query}`);
  const total = state.data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  useEffect(() => {
    if (!state.loading && !state.error && state.data && page > totalPages) setPage(totalPages);
  }, [state.data, state.loading, state.error, page, totalPages]);

  const companyName = (c) => c.companyName || `Company …${String(c.company_id).slice(-6)}`;
  const rows = state.data?.challenges || [];
  const exportQuery = new URLSearchParams({
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
  }).toString();

  const canClose = (c) => ['PUBLISHED', 'PAUSED'].includes(c.status);
  const { mine } = fieldErrors(action.error, ['reason']);
  const reasonError =
    mine.reason ||
    (tried && (reason.trim().length < 2 || reason.trim().length > 2000)
      ? 'Enter a reason of 2–2000 characters.'
      : '');

  const askClose = (c) => {
    setReason('');
    setTried(false);
    action.clear();
    setClosing(c);
  };

  const confirmClose = async () => {
    setTried(true);
    if (reason.trim().length < 2 || reason.trim().length > 2000) return;
    await action.run(async () => {
      await mutate(`/admin/challenges/${closing._id}/close`, { reason: reason.trim() });
      setClosing(null);
      state.refresh();
    }, 'Challenge closed. Company and applicants have been notified.');
  };

  return (
    <>
      <PageHeader
        title="Challenge monitor"
        description="A platform-wide view for oversight. Companies publish directly after approval."
        icon="flag"
        accent="#c99a2e"
        action={
          <div className="ap-actions">
            <ExportCsv path={`/admin/export/challenges.csv${exportQuery ? `?${exportQuery}` : ''}`} filename="admin-challenges.csv" />
            <div className="ap-tabs" role="group" aria-label="Layout">
              {['table', 'board'].map((v) => (
                <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                  {v === 'board' ? 'Cards' : 'Table'}
                </button>
              ))}
            </div>
          </div>
        }
      />
      <Toast error={!closing && action.error} message={action.message} />
      <Card className="ap-card-subtle">
        <div className="ap-filter-grid">
          <Field label="Search title" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <Select
            label="Status"
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            options={[
              ['', 'All statuses'],
              ...FILTERS.map((v) => [v, v === 'ACTIVE' ? 'Active' : stateOf('challenge', v).text]),
            ]}
          />
        </div>
      </Card>
      <Region state={state}>
        {() =>
          rows.length ? (
            <>
              {view === 'board' ? (
                <div className="ap-board">
                  {rows.map((c) => (
                    <article className="ap-card" key={c._id}>
                      <StatusPill kind="challenge" value={shown(c)} />
                      <h2>{c.role_title}</h2>
                      <small>
                        {companyName(c)} · {c.domain}
                      </small>
                      <Deadline challenge={c} />
                      <Requirements challenge={c} />
                      {canClose(c) && (
                        <button
                          type="button"
                          className="ap-btn ap-btn-outline"
                          onClick={() => askClose(c)}
                        >
                          Close challenge
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <Card className="ap-card-primary ap-fill">
                  <DataTable
                    label="Platform challenges"
                    rowKey="_id"
                    rows={rows}
                    columns={[
                      {
                        title: 'Title',
                        cell: (c) => (
                          <span>
                            <strong>{c.role_title}</strong>
                            <br />
                            <small>{c.domain}</small>
                          </span>
                        ),
                      },
                      {
                        title: 'Status',
                        cell: (c) => <StatusPill kind="challenge" value={shown(c)} />,
                      },
                      { title: 'Company', cell: (c) => companyName(c) },
                      { title: 'Final deadline', cell: (c) => <Deadline challenge={c} /> },
                      { title: 'Inspect', cell: (c) => <Requirements challenge={c} /> },
                      {
                        title: 'Actions',
                        cell: (c) =>
                          canClose(c) ? (
                            <button
                              type="button"
                              className="ap-btn ap-btn-outline"
                              onClick={() => askClose(c)}
                            >
                              Close challenge
                            </button>
                          ) : (
                            <small className="ap-muted">—</small>
                          ),
                      },
                    ]}
                  />
                </Card>
              )}
              <div className="ap-pager">
                <span>Page {page} of {totalPages} ({total} total)</span>
                <div className="ap-actions">
                  <button type="button" className="ap-btn" disabled={state.loading || page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
                  <button type="button" className="ap-btn" disabled={state.loading || page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
                </div>
              </div>
            </>
          ) : (
            <Card>
              {search || status ? (
                <StateNoResults
                  what="challenges"
                  search={search}
                  filters={[{ label: 'Status', value: status }]}
                  onClearSearch={() => setSearch('')}
                  onClearFilters={() => {
                    setSearch('');
                    setStatus('');
                  }}
                />
              ) : (
                <EmptyState title="No challenges have been created yet">
                  Challenges appear here once companies publish them.
                </EmptyState>
              )}
            </Card>
          )
        }
      </Region>

      {closing && (
        <ConfirmDialog
          title={`Close "${closing.role_title}"?`}
          tone="danger"
          confirmLabel="Close challenge"
          busy={action.busy}
          error={action.error?.message}
          onCancel={() => setClosing(null)}
          onConfirm={confirmClose}
        >
          <p>
            Closing this challenge prevents new starts and notifies the company and all applicants
            immediately. Started participants keep their effective submission window.
          </p>
          <FormField
            label="Closure reason"
            name="reason"
            as="textarea"
            rows={3}
            required
            min={2}
            max={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={reasonError}
            hint="Visible to the company and applicants (2–2000 characters)."
          />
        </ConfirmDialog>
      )}
    </>
  );
}
