import React, { useEffect, useState } from 'react';
import { useResource, formatDate, label } from '@osf/client/workspace/api.js';
import { Field } from '@osf/client/workspace/UI.jsx';
import {
  Card,
  EmptyState,
  PageHeader,
  Region,
  SeverityBadge,
  StateNoResults,
} from '../ui/kit.jsx';
import { auditLevel } from '../ui/severity.js';

export default function Audit({ role }) {
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [cursor, setCursor] = useState('');
  const [history, setHistory] = useState([]);

  useEffect(() => {
    setCursor('');
    setHistory([]);
  }, [search, action, actor, from, to]);

  const params = new URLSearchParams({
    limit: '50',
    ...(search ? { search } : {}),
    ...(action ? { action } : {}),
    ...(actor ? { actor } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(cursor ? { before: cursor } : {}),
  });
  const state = useResource(`/admin/audit-logs?${params}`);
  const all = state.data?.entries || [];
  const exportFilters = new URLSearchParams({
    ...(search ? { search } : {}),
    ...(action ? { action } : {}),
    ...(actor ? { actor } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
  const exportUrl = `/api/admin/audit-logs/export.csv?${exportFilters}`;
  const hasFilters = Boolean(search || action || actor || from || to);

  return (
    <>
      <PageHeader
        title="Audit trail"
        description="Who changed what, the previous and new values, and when."
        icon="list"
        action={
          role === 'SUPER_ADMIN' ? (
            <a className="ap-btn ap-btn-outline" href={exportUrl} download>
              Export CSV
            </a>
          ) : null
        }
      />
      <Card className="ap-card-subtle">
        <div className="ap-filter-grid">
          <Field
            label="Search action, actor, resource or reason"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Field label="Action" value={action} onChange={(e) => setAction(e.target.value)} />
          <Field label="Actor ID or role" value={actor} onChange={(e) => setActor(e.target.value)} />
          <Field label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Field label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {from && to && from > to && <p role="alert">“From” must be on or before “To”.</p>}
      </Card>
      <Card title="Events" className="ap-card-primary ap-fill">
        <Region state={state}>
          {() =>
            all.length ? (
              <>
                <ul className="ap-list">
                  {all.map((event) => (
                    <li
                      key={event._id}
                      className={`ap-rail ap-${auditLevel(event)}`}
                    >
                      <SeverityBadge level={auditLevel(event)} />
                      <span className="ap-grow">
                        <strong>{event.action}</strong>
                        <br />
                        <small>
                          {label(event.actor_role)} {event.actor_id} · target {event.resource_id}
                        </small>
                        <br />
                        <small>
                          Previous: {JSON.stringify(event.previous_value ?? 'Not recorded')}
                        </small>
                        <br />
                        <small>New: {JSON.stringify(event.new_value ?? 'Not recorded')}</small>
                        {event.reason && (
                          <>
                            <br />
                            <small>Reason: {event.reason}</small>
                          </>
                        )}
                      </span>
                      <time dateTime={event.created_at}>
                        <small>{formatDate(event.created_at)}</small>
                      </time>
                    </li>
                  ))}
                </ul>
                <div className="ap-pager">
                  <button
                    className="ap-btn ap-btn-outline"
                    disabled={!history.length}
                    onClick={() => {
                      const previous = [...history];
                      setCursor(previous.pop() || '');
                      setHistory(previous);
                    }}
                  >
                    Previous
                  </button>
                  <span>50 events per page</span>
                  <button
                    className="ap-btn ap-btn-outline"
                    disabled={!state.data?.nextCursor}
                    onClick={() => {
                      setHistory([...history, cursor]);
                      setCursor(state.data.nextCursor);
                    }}
                  >
                    Next
                  </button>
                </div>
              </>
            ) : hasFilters ? (
              <StateNoResults
                what="audit events"
                search={search}
                filters={[
                  { label: 'Action', value: action },
                  { label: 'Actor', value: actor },
                  { label: 'From', value: from },
                  { label: 'To', value: to },
                ]}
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
