import React, { createContext, useContext } from 'react';
import { formatDate } from '@osf/client/workspace/api.js';

// Navigation inside the panel. Pages call useGo() instead of receiving `go` through every level.
export const NavContext = createContext(() => {});
export const useGo = () => useContext(NavContext);
// Back to the page before this one; a record opened on its own (a new tab) has none, so it goes to the overview.
export function useBack() {
  const go = useGo();
  return () => (window.history.length > 1 ? window.history.back() : go('/support'));
}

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

export const row = (name, value) => <div key={name}><dt>{name}</dt><dd>{value ?? '—'}</dd></div>;
export const yesNo = (value) => (value ? 'Yes' : 'No');
export const words = (value) => String(value || '').replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const show = (value) => (value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value));
// "key: old → new" for what an entry changed.
export const FEEDBACK = Object.freeze({
  NOT_WRITTEN: 'No feedback has been written for the student.',
  DRAFT_NOT_PUBLISHED: 'Feedback has been written but has not been published to the student.',
  PUBLISHED: 'Feedback was published to the student.',
});
export const changes = (entry) => {
  const next = entry.newValue && typeof entry.newValue === 'object' ? entry.newValue : {};
  const old = entry.previousValue && typeof entry.previousValue === 'object' ? entry.previousValue : {};
  return Object.keys(next).map((key) => `${words(key.replace(/([A-Z])/g, ' $1'))}: ${show(old[key])} → ${show(next[key])}`);
};

// Doc §3F: when something changed and which role did it, as the server recorded it.
export function HistoryList({ entries, empty = 'No changes have been recorded.' }) {
  if (!entries.length) return <p className="ap-muted">{empty}</p>;
  return (
    <ul className="ap-list">
      {entries.map((entry) => (
        <li key={entry.id}>
          <span className="ap-grow">
            <strong>{entry.action}</strong>
            <br /><small className="ap-muted">By {entry.adminRole ? `${words(entry.adminRole)} (admin)` : words(entry.actorRole)} · {when(entry.at)}</small>
            {changes(entry).map((line) => <div key={line}><small>{line}</small></div>)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Notifications({ items }) {
  if (!items.length) return <p className="ap-muted">No notifications were stored for this account.</p>;
  return (
    <ul className="ap-list">
      {items.map((n) => (
        <li key={n.id}>
          <span className="ap-grow">{n.message}<br /><small className="ap-muted">{words(n.event)} · {when(n.createdAt)} · {n.readAt ? `read ${when(n.readAt)}` : 'not read'}</small></span>
        </li>
      ))}
    </ul>
  );
}
