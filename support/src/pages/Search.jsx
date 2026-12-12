import React, { useState } from 'react';
import { request } from '@osf/client/workspace/api.js';
import { Field } from '@osf/client/workspace/UI.jsx';
import { useRequest } from '@osf/client/ui/states/index.js';
import { Card, EmptyState, PageHeader, Region, StateNoResults } from '@osf/admin/src/admin/ui/kit.jsx';
import { LINK_MESSAGES, RECORD_PATHS, SupportLink, queryString, useGo } from '../common.jsx';

// Where a hit opens. A restricted record has no address: it is named only as restricted.
const OPENS = {
  STUDENT: RECORD_PATHS.student,
  COMPANY: RECORD_PATHS.company,
  CHALLENGE: RECORD_PATHS.challenge,
  SUBMISSION: RECORD_PATHS.submission,
  CONTACT_REQUEST: (id) => `/support/requests/${encodeURIComponent(id)}`,
};
const GROUPS = [
  ['students', 'Students', 'Student ID'],
  ['companies', 'Companies', 'Company ID'],
  ['challenges', 'Challenges', 'Challenge ID'],
  ['submissions', 'Submissions', 'Submission ID'],
  ['contactRequests', 'Contact requests', 'Request ID'],
];

// Doc §4. One box finds a record by name, ID or registered email; results are grouped by what they are.
export default function Search({ query }) {
  const go = useGo(), [text, setText] = useState(query);
  const state = useRequest(`/support/search${queryString({ q: query })}`, request, { enabled: Boolean(query) });
  const submit = (event) => {
    event.preventDefault();
    if (text.trim()) go(`/support/search${queryString({ q: text.trim() })}`);
  };
  return (
    <>
      <PageHeader title="Search" description="Find a student, company, challenge, submission or request by name, ID or registered email." icon="list" />
      <Card>
        <form className="ap-filters" onSubmit={submit}>
          <Field label="Name, registered email or ID">
            <input type="search" value={text} maxLength={150} onChange={(event) => setText(event.target.value)} />
          </Field>
          <button type="submit" className="ap-btn ap-btn-primary" disabled={!text.trim()}>Search</button>
        </form>
      </Card>
      {!query ? (
        <EmptyState title="Search for a record">Enter a student or company name, a registered email, or a student, company, challenge, request or Submission ID.</EmptyState>
      ) : (
        <Region state={state} rows={5}>
          {(d) => {
            const shown = GROUPS.filter(([key]) => d.results[key].length);
            if (!shown.length) return <StateNoResults what="records" search={d.query} onClearSearch={() => go('/support/search')} />;
            return shown.map(([key, title, idName]) => (
              <Card key={key} title={`${title} (${d.results[key].length}${d.truncated[key] ? '+' : ''})`}>
                <ul className="ap-list">
                  {d.results[key].map((hit) => (
                    <li key={`${hit.type}:${hit.id}`}>
                      <span className="ap-grow">
                        {hit.state === 'RESTRICTED'
                          ? <span className="ap-muted">{LINK_MESSAGES.RESTRICTED}</span>
                          : <SupportLink to={OPENS[hit.type](hit.id)}><strong>{hit.label || hit.id}</strong></SupportLink>}
                        <br /><small className="ap-muted">{idName}: <code>{hit.id}</code></small>
                      </span>
                    </li>
                  ))}
                </ul>
                {d.truncated[key] && <small className="ap-muted">Only the first {d.limitPerType} {title.toLowerCase()} are shown; more match. Search for something more specific to narrow them.</small>}
              </Card>
            ));
          }}
        </Region>
      )}
    </>
  );
}
