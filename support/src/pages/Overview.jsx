import React, { useState } from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { Field } from '@osf/client/workspace/UI.jsx';
import { Card, EmptyState, PageHeader, Region } from '@osf/admin/src/admin/ui/kit.jsx';
import { SupportLink, typeName, useGo, when } from '../common.jsx';

// Doc §3A: the total, the split by student and company, the newest requests and a way into search.
export default function Overview() {
  const go = useGo(), state = useResource('/support/overview'), [q, setQ] = useState('');
  const search = (event) => {
    event.preventDefault();
    if (q.trim()) go(`/support/search?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <>
      <PageHeader title="Overview" description="Requests from students and companies, newest first, and a quick way to find a record." icon="grid" />
      <Card title="Quick search">
        <form className="ap-filters" onSubmit={search}>
          <Field label="Student, company, challenge or Submission ID">
            <input type="search" value={q} maxLength={150} onChange={(event) => setQ(event.target.value)} placeholder="A name, an email or an ID" />
          </Field>
          <button type="submit" className="ap-btn ap-btn-primary" disabled={!q.trim()}>Search</button>
        </form>
      </Card>
      <Region state={state} shape="cards" count={3}>
        {(d) => (
          <>
            <div className="ap-kpis">
              <article className="ap-kpi"><span>Total requests</span><strong>{d.totalRequests}</strong></article>
              <article className="ap-kpi"><span>Student enquiries</span><strong>{d.byRequesterType.STUDENT}</strong></article>
              <article className="ap-kpi"><span>Company enquiries</span><strong>{d.byRequesterType.COMPANY}</strong></article>
            </div>
            <Card title="Recently received" action={<SupportLink className="ap-btn ap-btn-outline" to="/support/requests">All requests</SupportLink>}>
              {d.recentRequests.length ? (
                <ul className="ap-list">
                  {d.recentRequests.map((request) => (
                    <li key={request.id}>
                      <span className="ap-grow">
                        <SupportLink to={`/support/requests/${encodeURIComponent(request.id)}`}><strong>{request.subject}</strong></SupportLink>
                        <br /><small className="ap-muted">{typeName(request.requesterType)} · {request.requesterName || request.requesterEmail}</small>
                      </span>
                      <small className="ap-muted">Submitted {when(request.createdAt)}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No requests yet">Requests sent from the student and company dashboards appear here.</EmptyState>
              )}
            </Card>
          </>
        )}
      </Region>
    </>
  );
}
