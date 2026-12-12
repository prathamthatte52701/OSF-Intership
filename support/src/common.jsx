import React, { createContext, useContext } from 'react';
import { formatDate } from '@osf/client/workspace/api.js';

// Navigation inside the panel. Pages call useGo() instead of receiving `go` through every level.
export const NavContext = createContext(() => {});
export const useGo = () => useContext(NavContext);

export function SupportLink({ to, children, ...rest }) {
  const go = useGo();
  return (
    <a href={to} {...rest} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return; event.preventDefault(); go(to); }}>
      {children}
    </a>
  );
}

export const when = (value) => (value && Number.isFinite(Date.parse(value)) ? formatDate(value) : 'Not recorded');
export const typeName = (value) => (value === 'STUDENT' ? 'Student' : value === 'COMPANY' ? 'Company' : value || 'Not recorded');
export const queryString = (params) => {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== '' && value != null) q.set(key, String(value));
  const text = q.toString();
  return text ? `?${text}` : '';
};

// Doc §4: a record that is unavailable, not linked, restricted or not found is told apart, in words.
export const LINK_MESSAGES = Object.freeze({
  NOT_LINKED: 'None was provided with this request.',
  NOT_FOUND: 'This record no longer exists.',
  RESTRICTED: 'This record exists, but it is not visible to this role.',
});
// Where each kind of linked record opens.
export const RECORD_PATHS = Object.freeze({
  student: (id) => `/support/students/${encodeURIComponent(id)}`,
  company: (id) => `/support/companies/${encodeURIComponent(id)}`,
  challenge: (id) => `/support/challenges/${encodeURIComponent(id)}`,
  submission: (id) => `/support/submissions/${encodeURIComponent(id)}`,
});

// One linked ID with the message for its state. `kind` is student, company, challenge or submission.
export function RecordLink({ kind, link }) {
  if (!link) return <span className="ap-muted">{LINK_MESSAGES.NOT_LINKED}</span>;
  if (link.state === 'RESOLVED') {
    return (
      <>
        <SupportLink to={RECORD_PATHS[kind](link.id)}>{link.name || link.id}</SupportLink> <small className="ap-muted">({link.id})</small>
      </>
    );
  }
  return (
    <span className="ap-muted">
      {link.id ? <code>{link.id}</code> : null}{link.id ? ' — ' : ''}{LINK_MESSAGES[link.state] || 'This record could not be checked.'}
    </span>
  );
}

export const LINK_LABELS = Object.freeze({ student: 'Student ID', company: 'Company ID', challenge: 'Challenge ID', submission: 'Submission ID' });
