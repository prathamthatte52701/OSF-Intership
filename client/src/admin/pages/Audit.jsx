import React, { useState } from 'react';
import { useResource, formatDate, label } from '../../workspace/api.js';
import { Field, Select } from '../../workspace/UI.jsx';
import {
  Card,
  EmptyState,
  PageHeader,
  Region,
  SeverityBadge,
  usePaged,
  StateNoResults,
} from '../ui/kit.jsx';
import { LEVELS, auditLevel } from '../ui/severity.js';

const ORDER = ['critical', 'high', 'warning', 'partial', 'info', 'success'];

export default function Audit() {
  const state = useResource('/admin/audit-logs');
  const [search, setSearch] = useState(''),
    [level, setLevel] = useState(''),
    [action, setAction] = useState(''),
    [actor, setActor] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const entries = state.data?.entries || [];
  const unique = (key) => [...new Set(entries.map((e) => e[key]).filter(Boolean))].sort();
  const day = (e) => String(e.created_at).slice(0, 10);
  const rows = entries.filter(
    (e) =>
      (!level || auditLevel(e) === level) &&
      (!action || e.action === action) &&
      (!actor || e.actor_role === actor) &&
      (!from || day(e) >= from) &&
      (!to || day(e) <= to) &&
      `${e.action} ${e.actor_id} ${e.resource_id} ${e.reason || ''}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const paged = usePaged(rows, [search, level, action, actor, from, to].join('|'));
  return (
    <>
      <PageHeader
        title="Audit trail"
        description="A durable record of approval, account, and private-data decisions. Latest 100 events."
        icon="list"
        accent="#3f4b52"
      />
      <Card>
        <div className="ap-tabs" role="group" aria-label="Filter by severity">
          {['', ...ORDER].map((v) => (
            <button
              type="button"
              key={v || 'all'}
              aria-pressed={level === v}
              onClick={() => setLevel(v)}
            >
              {v ? LEVELS[v].name : 'All'}{' '}
              <b>{entries.filter((e) => !v || auditLevel(e) === v).length}</b>
            </button>
          ))}
        </div>
        <div className="ap-filters">
          <Field label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select
            label="Action"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            options={[['', 'All actions'], ...unique('action').map((v) => [v, v])]}
          />
          <Select
            label="Actor"
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            options={[['', 'All actors'], ...unique('actor_role')]}
          />
          <Field label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Field label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {from && to && from > to && <p role="alert">“From” must be on or before “To”.</p>}
      </Card>
      <Card title="Events">
        <Region state={state}>
          {() =>
            rows.length ? (
              <>
                <ul className="ap-list">
                  {paged.rows.map((e) => (
                    <li
                      key={e._id}
                      className={`ap-rail ap-${auditLevel(e)}`}
                      style={{ background: 'none' }}
                    >
                      <SeverityBadge level={auditLevel(e)} />
                      <span className="ap-grow">
                        <strong>{e.action}</strong>
                        {(e.new_status || e.status) && ` · ${label(e.new_status || e.status)}`}
                        <br />
                        <small>
                          {label(e.actor_role)} {e.actor_id} · target {e.resource_id}
                        </small>
                        {e.reason && (
                          <>
                            <br />
                            <small>Reason: {e.reason}</small>
                          </>
                        )}
                      </span>
                      <time dateTime={e.created_at}>
                        <small>{formatDate(e.created_at)}</small>
                      </time>
                    </li>
                  ))}
                </ul>
                {paged.pager}
              </>
            ) : entries.length ? (
              <StateNoResults
                what="events"
                search={search}
                filters={[
                  { label: 'Severity', value: level && LEVELS[level].name },
                  { label: 'Action', value: action },
                  { label: 'Actor', value: actor },
                  { label: 'From', value: from },
                  { label: 'To', value: to },
                ]}
                onClearSearch={() => setSearch('')}
                onClearFilters={() => {
                  setSearch('');
                  setLevel('');
                  setAction('');
                  setActor('');
                  setFrom('');
                  setTo('');
                }}
              />
            ) : (
              <EmptyState title="No audit events yet">
                Decisions and account changes are recorded here.
              </EmptyState>
            )
          }
        </Region>
      </Card>
    </>
  );
}
