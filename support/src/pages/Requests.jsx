import React, { useState } from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { Field, Select } from '@osf/client/workspace/UI.jsx';
import { Card, DataTable, EmptyState, PageHeader, Region, StateNoResults } from '@osf/admin/src/admin/ui/kit.jsx';
import { LINK_LABELS, RecordLink, SupportLink, queryString, typeName, useGo, when } from '../common.jsx';

const PAGE_SIZE = 25;
const NO_FILTERS = { requesterType: '', from: '', to: '', challengeId: '', submissionId: '' };

// Doc §3B. There is no status, edit or delete control: a request is only read.
export function RequestList() {
  const [filters, setFilters] = useState(NO_FILTERS), [page, setPage] = useState(1);
  const reversed = Boolean(filters.from && filters.to && filters.from > filters.to);
  const path = `/support/contact-requests${reversed ? '' : queryString({ ...filters, page, limit: PAGE_SIZE })}`;
  const state = useResource(path);
  const set = (key) => (event) => { setPage(1); setFilters({ ...filters, [key]: event.target.value }); };
  const active = Object.values(filters).some(Boolean);
  const names = { requesterType: 'Requester type', from: 'From', to: 'To', challengeId: 'Challenge', submissionId: 'Submission ID' };
  return (
    <>
      <PageHeader title="Contact requests" description="Requests sent from the Student and Company dashboards. Open one to see its details and attachments." icon="inbox" />
      <Card title="Filter">
        <div className="ap-filters">
          <Select label="Requester type" value={filters.requesterType} onChange={set('requesterType')} options={[['', 'All'], ['STUDENT', 'Student'], ['COMPANY', 'Company']]} />
          <Field label="From" type="date" value={filters.from} onChange={set('from')} />
          <Field label="To" type="date" value={filters.to} onChange={set('to')} error={reversed ? 'The end date must be on or after the start date.' : undefined} />
          <Field label="Challenge ID" value={filters.challengeId} maxLength={150} onChange={set('challengeId')} />
          <Field label="Submission ID" value={filters.submissionId} maxLength={150} onChange={set('submissionId')} />
        </div>
      </Card>
      <Card>
        {reversed ? <EmptyState title="Check the dates">Choose an end date on or after the start date.</EmptyState> : (
          <Region state={state} rows={6}>
            {(d) => {
              const last = Math.max(1, Math.ceil(d.total / d.limit));
              if (!d.requests.length) {
                return active
                  ? <StateNoResults what="requests" filters={Object.entries(filters).map(([key, value]) => ({ label: names[key], value }))} onClearFilters={() => { setPage(1); setFilters(NO_FILTERS); }} />
                  : <EmptyState title="No contact requests yet">Requests sent from the student and company dashboards appear here.</EmptyState>;
              }
              return (
                <>
                  <DataTable label="Contact requests" rowKey="id" rows={d.requests} columns={[
                    { title: 'Request ID', cell: (r) => <SupportLink to={`/support/requests/${encodeURIComponent(r.id)}`}><code>{r.id}</code></SupportLink> },
                    { title: 'Requester type', cell: (r) => typeName(r.requesterType) },
                    { title: 'Requester name', cell: (r) => r.requesterName || 'Not recorded' },
                    { title: 'Registered email', cell: (r) => r.requesterEmail },
                    { title: 'Subject', cell: (r) => r.subject },
                    { title: 'Submitted', cell: (r) => when(r.createdAt) },
                    { title: 'Related records', cell: (r) => {
                      const shown = Object.keys(LINK_LABELS).filter((kind) => r.links[kind].state !== 'NOT_LINKED');
                      return shown.length ? shown.map((kind) => <div key={kind}><small className="ap-muted">{LINK_LABELS[kind]}: </small><RecordLink kind={kind} link={r.links[kind]} /></div>) : <span className="ap-muted">None provided</span>;
                    } },
                  ]} />
                  <div className="ap-pager">
                    <span>Page {d.page} of {last} · {d.total} requests</span>
                    <button type="button" className="ap-btn ap-btn-outline" disabled={d.page <= 1} onClick={() => setPage(d.page - 1)}>Previous</button>
                    <button type="button" className="ap-btn ap-btn-outline" disabled={d.page >= last} onClick={() => setPage(d.page + 1)}>Next</button>
                  </div>
                </>
              );
            }}
          </Region>
        )}
      </Card>
    </>
  );
}

const row = (name, value) => <div><dt>{name}</dt><dd>{value}</dd></div>;

export function RequestDetail({ id }) {
  const go = useGo(), state = useResource(`/support/contact-requests/${encodeURIComponent(id)}`);
  return (
    <>
      <PageHeader title="Contact request" description="What the requester sent, the records it names and any attachment." icon="inbox"
        action={<><button type="button" className="ap-btn ap-btn-primary" onClick={() => go(`/support/investigations/${encodeURIComponent(id)}`)}>Investigate</button> <button type="button" className="ap-btn" onClick={() => go('/support/requests')}>Back to requests</button></>} />
      <Region state={state} shape="form" rows={6}>
        {({ request: r }) => (
          <div className="ap-grid-2">
            <Card title="Request">
              <dl className="ap-dl">
                {row('Request ID', <code>{r.id}</code>)}
                {row('Requester type', typeName(r.requesterType))}
                {row('Requester name', r.requesterName || 'Not recorded')}
                {row('Registered email', r.requesterEmail)}
                {row('Submitted', when(r.createdAt))}
                {row('Subject', r.subject)}
                {row('Description', <span style={{ whiteSpace: 'pre-wrap' }}>{r.description}</span>)}
              </dl>
            </Card>
            <Card title="Related records">
              <dl className="ap-dl">
                {row('Requester', r.links.requester.state === 'RESOLVED' ? <RecordLink kind={r.requesterType === 'COMPANY' ? 'company' : 'student'} link={r.links.requester} /> : <span className="ap-muted">No record was found for this requester.</span>)}
                {Object.keys(LINK_LABELS).map((kind) => row(LINK_LABELS[kind], <RecordLink kind={kind} link={r.links[kind]} />))}
              </dl>
            </Card>
            <Card title="Supporting attachments">
              {r.attachments.length ? (
                <ul className="ap-list">
                  {r.attachments.map((a) => (
                    <li key={a.id}>
                      <span className="ap-grow"><strong>{a.name}</strong><br /><small className="ap-muted">{a.mimeType} · {Math.max(1, Math.round(a.sizeBytes / 1024))} KB · uploaded {when(a.uploadedAt)}</small></span>
                      <a className="ap-btn ap-btn-outline" href={`/api/support/contact-requests/${encodeURIComponent(r.id)}/attachments/${encodeURIComponent(a.id)}`} download={a.name}>Download</a>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="No attachments">The requester did not attach a file.</EmptyState>}
            </Card>
          </div>
        )}
      </Region>
    </>
  );
}
