import React, { useState } from 'react';
import { useResource, formatDate } from '@osf/client/workspace/api.js';
import { Field, Select } from '@osf/client/workspace/UI.jsx';
import ExportCsv from '../ui/ExportCsv.jsx';
import { APPLICATION_STATUSES } from '@osf/client/ui/applicationStatus.js';
import {
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Region,
  StateNoResults,
  StatusPill,
} from '../ui/kit.jsx';

const STATUSES = APPLICATION_STATUSES;
const OUTCOMES = ['SHORTLISTED', 'SELECTED', 'NOT_SELECTED'];

function buildQuery(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== '' && v != null) q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function AdminApplicationDetail({ id, go }) {
  const state = useResource(`/admin/applications/${encodeURIComponent(id)}`);
  return (
    <>
      <PageHeader
        title="Application oversight"
        description="Read-only record of participation, submission metadata, and published evaluation. Company internal notes are never exposed."
        icon="list"
        action={
          <button type="button" className="ap-btn" onClick={() => go('/admin/applications')}>
            Back to applications
          </button>
        }
      />
      <Region state={state} shape="form" rows={6}>
        {(d) => {
          const a = d.application;
          return (
            <div className="ap-grid-2">
              <Card title="Participation summary">
                <dl className="ap-dl">
                  <div>
                    <dt>Application ID</dt>
                    <dd>
                      <code>{a.id}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Student</dt>
                    <dd>
                      <strong>{a.student?.fullName || '—'}</strong>{' '}
                      <small className="ap-muted">({a.student?.id})</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Challenge</dt>
                    <dd>{a.challenge?.title || '—'} <small className="ap-muted">({a.challenge?.id})</small></dd>
                  </div>
                  <div>
                    <dt>Company</dt>
                    <dd>{a.company?.name || '—'} <small className="ap-muted">({a.company?.id})</small></dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>
                      <StatusPill kind="application" value={a.status} />
                    </dd>
                  </div>
                  <div>
                    <dt>Outcome</dt>
                    <dd>{a.outcome || 'Pending'}</dd>
                  </div>
                </dl>
              </Card>

              <Card title="Timeline & submission metadata">
                <dl className="ap-dl">
                  <div>
                    <dt>Applied</dt>
                    <dd>{formatDate(a.appliedAt)}</dd>
                  </div>
                  <div>
                    <dt>Accepted</dt>
                    <dd>{a.acceptedAt ? formatDate(a.acceptedAt) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Started</dt>
                    <dd>{a.startedAt ? formatDate(a.startedAt) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Effective deadline</dt>
                    <dd>{a.individualDeadline ? formatDate(a.individualDeadline) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Submitted</dt>
                    <dd>{a.submission?.submittedAt ? formatDate(a.submission.submittedAt) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Decided</dt>
                    <dd>{a.decidedAt ? formatDate(a.decidedAt) : '—'}</dd>
                  </div>
                  {a.submission?.file && (
                    <div>
                      <dt>Uploaded file metadata</dt>
                      <dd>
                        {a.submission.file.mimeType} ·{' '}
                        {Math.max(1, Math.round((a.submission.file.sizeBytes || 0) / 1024))} KB
                      </dd>
                    </div>
                  )}
                </dl>
              </Card>

              <Card title="Published evaluation" className="ap-span-2">
                {a.evaluation ? (
                  <div className="ap-eval-readonly">
                    <p>
                      <strong>Weighted total:</strong> {a.evaluation.weightedTotal} ·{' '}
                      <small className="ap-muted">
                        Published {formatDate(a.evaluation.evaluatedAt)}
                      </small>
                    </p>
                    {a.evaluation.feedback && (
                      <p>
                        <strong>Student-visible feedback:</strong> {a.evaluation.feedback}
                      </p>
                    )}
                    {a.evaluation.scores?.length > 0 && (
                      <ul className="ap-score-list">
                        {a.evaluation.scores.map((s) => (
                          <li key={s.criterionId}>
                            <span>{s.criterionId}</span>
                            <strong>{s.marks}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <EmptyState title="No published evaluation yet">
                    Draft evaluations and internal company notes are never visible to administrators.
                  </EmptyState>
                )}
              </Card>
            </div>
          );
        }}
      </Region>
    </>
  );
}

export default function Applications({ go }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [outcome, setOutcome] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const limit = 25;

  const query = buildQuery({ search, status, outcome, from, to, page, limit });
  const exportQuery = buildQuery({ search, status, outcome, from, to });
  const state = useResource(`/admin/applications${query}`);

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setOutcome('');
    setFrom('');
    setTo('');
    setPage(1);
  };

  const hasFilters = Boolean(search || status || outcome || from || to);

  return (
    <>
      <PageHeader
        title="Applications oversight"
        description="Read-only platform-wide application records. Private company notes and raw submission links remain restricted."
        icon="list"
        action={
          <ExportCsv path={`/admin/export/applications.csv${exportQuery}`} filename="admin-applications.csv" />
        }
      />
      <Card className="ap-card-subtle">
        <div className="ap-filter-grid">
          <Field
            label="Search student name"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            options={[['', 'All statuses'], ...STATUSES.map((s) => [s, s])]}
          />
          <Select
            label="Outcome"
            value={outcome}
            onChange={(e) => {
              setOutcome(e.target.value);
              setPage(1);
            }}
            options={[['', 'All outcomes'], ...OUTCOMES.map((o) => [o, o])]}
          />
          <Field
            label="From date"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
          <Field
            label="To date"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </Card>

      <Region state={state}>
        {(d) => {
          const rows = d.applications || [];
          const total = d.total || 0;
          const totalPages = Math.max(1, Math.ceil(total / limit));
          if (!rows.length) {
            return (
              <Card>
                {hasFilters ? (
                  <StateNoResults
                    what="applications"
                    search={search}
                    filters={[
                      { label: 'Status', value: status },
                      { label: 'Outcome', value: outcome },
                    ]}
                    onClearSearch={() => {
                      setSearch('');
                      setPage(1);
                    }}
                    onClearFilters={clearFilters}
                  />
                ) : (
                  <EmptyState title="No applications recorded yet">
                    Student applications will appear here as candidates apply to challenges.
                  </EmptyState>
                )}
              </Card>
            );
          }
          return (
            <Card className="ap-card-primary ap-fill">
              <DataTable
                label="Platform applications"
                rowKey="id"
                rows={rows}
                columns={[
                  {
                    title: 'Student',
                    cell: (a) => (
                      <span>
                        <strong>{a.student?.fullName || '—'}</strong>
                        <br />
                        <small className="ap-muted">{a.student?.id}</small>
                      </span>
                    ),
                  },
                  {
                    title: 'Challenge & company',
                    cell: (a) => (
                      <span>
                        <strong>{a.challenge?.title || '—'}</strong>
                        <br />
                        <small className="ap-muted">{a.company?.name || '—'}</small>
                      </span>
                    ),
                  },
                  {
                    title: 'Status',
                    cell: (a) => <StatusPill kind="application" value={a.status} />,
                  },
                  {
                    title: 'Outcome',
                    cell: (a) => a.outcome || 'Pending',
                  },
                  {
                    title: 'Score',
                    cell: (a) => (a.evaluation ? a.evaluation.weightedTotal : '—'),
                  },
                  {
                    title: 'Applied',
                    cell: (a) => formatDate(a.appliedAt),
                  },
                  {
                    title: 'Inspect',
                    cell: (a) => (
                      <button
                        type="button"
                        className="ap-btn"
                        onClick={() => go(`/admin/applications/${a.id}`)}
                      >
                        Details
                      </button>
                    ),
                  },
                ]}
              />
              {totalPages > 1 && (
                <div className="ap-pager">
                  <span>
                    Page {page} of {totalPages} ({total} total)
                  </span>
                  <div className="ap-actions">
                    <button
                      type="button"
                      className="ap-btn"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="ap-btn"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </Card>
          );
        }}
      </Region>
    </>
  );
}
