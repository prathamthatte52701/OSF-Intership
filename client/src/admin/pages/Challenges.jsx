import React, { useState } from 'react';
import { useResource, formatDate } from '../../workspace/api.js';
import { Field, Select } from '../../workspace/UI.jsx';
import {
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Region,
  StatusPill,
  usePaged,
  StateNoResults,
} from '../ui/kit.jsx';
import { stateOf } from '../ui/severity.js';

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
  const state = useResource('/admin/challenges'),
    companies = useResource('/admin/companies');
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [view, setView] = useState('board');
  // The challenge response has no company name, so it is looked up in the company list.
  const companyName = (id) =>
    companies.data?.companies.find((c) => c._id === id)?.company_name ||
    `Company …${String(id).slice(-6)}`;
  const rows = (state.data?.challenges || []).filter(
    (c) =>
      (!status ||
        (status === 'ACTIVE'
          ? c.isActive
          : status === 'EXPIRED'
            ? c.isExpired
            : c.status === status)) &&
      String(c.role_title || '')
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const paged = usePaged(rows, `${search}|${status}`);
  return (
    <>
      <PageHeader
        title="Challenge monitor"
        description="A platform-wide view for oversight. Companies publish directly after approval."
        icon="flag"
        accent="#c99a2e"
        action={
          <div className="ap-tabs" role="group" aria-label="Layout">
            {['board', 'table'].map((v) => (
              <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                {v === 'board' ? 'Cards' : 'Table'}
              </button>
            ))}
          </div>
        }
      />
      <Card>
        <div className="ap-filters">
          <Field label="Search title" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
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
                  {paged.rows.map((c) => (
                    <article className="ap-card" key={c._id}>
                      <StatusPill kind="challenge" value={shown(c)} />
                      <h2>{c.role_title}</h2>
                      <small>
                        {companyName(c.company_id)} · {c.domain}
                      </small>
                      <Deadline challenge={c} />
                      <Requirements challenge={c} />
                    </article>
                  ))}
                </div>
              ) : (
                <Card>
                  <DataTable
                    label="Platform challenges"
                    rowKey="_id"
                    rows={paged.rows}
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
                      { title: 'Company', cell: (c) => companyName(c.company_id) },
                      { title: 'Final deadline', cell: (c) => <Deadline challenge={c} /> },
                      { title: 'Inspect', cell: (c) => <Requirements challenge={c} /> },
                    ]}
                  />
                </Card>
              )}
              {paged.pager}
            </>
          ) : (
            <Card>
              search || status ? (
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
              )
            </Card>
          )
        }
      </Region>
    </>
  );
}
