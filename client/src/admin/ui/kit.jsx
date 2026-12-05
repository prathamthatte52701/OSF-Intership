import React, { useEffect, useState } from 'react';
import { useDialog } from '../../ui/useDialog.js';
import { LEVELS, stateOf } from './severity.js';

const PATHS = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  building: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  users:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 7M19 15c2 1 3 3 3 6',
  flag: 'M5 22V3M5 4h12l-2 4 2 4H5',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 3 7 3 8H3c0-1 3-2 3-8M10 21h4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  check: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12l3 3 5-6',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7h.01',
  alert: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v6M12 17h.01',
  triangle: 'M12 3 2 21h20zM12 10v5M12 18h.01',
  octagon: 'M8 2h8l6 6v8l-6 6H8l-6-6V8zM12 7v6M12 17h.01',
  shield: 'M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10zM9 9l6 6M15 9l-6 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chevron: 'm6 9 6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  inbox: 'M3 13l3-9h12l3 9v7H3zM3 13h5l2 3h4l2-3h5',
};

export function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name] || PATHS.info} />
    </svg>
  );
}

export function SeverityBadge({ level, text }) {
  return (
    <span className={`ap-badge ap-${level}`}>
      <Icon name={LEVELS[level].icon} size={14} />
      <span>{text || LEVELS[level].name}</span>
    </span>
  );
}

export const StatusPill = ({ kind, value }) => <SeverityBadge {...stateOf(kind, value)} />;

export const initials = (value) =>
  String(value || '?')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || '?';

export const Avatar = ({ name }) => (
  <span className="ap-avatar" aria-hidden="true">
    {initials(name)}
  </span>
);

export function PageHeader({ title, description, icon, accent, action }) {
  return (
    <header className="ap-header" style={{ '--accent': accent }}>
      <span className="ap-header-icon">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && <div className="ap-header-action">{action}</div>}
    </header>
  );
}

export function Card({ title, action, children, className = '' }) {
  return (
    <section className={`ap-card ${className}`}>
      {(title || action) && (
        <div className="ap-card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="ap-empty">
      <Icon name="inbox" size={28} />
      <h3>{title}</h3>
      {children && <div>{children}</div>}
    </div>
  );
}

export function Skeleton({ rows = 4 }) {
  return (
    <div className="ap-skeleton" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

// Loading, error and data in one place, so offline / permission states can be added here later.
export function Region({ state, rows, children }) {
  if (state.error)
    return (
      <div className="ap-error" role="alert">
        <Icon name="triangle" size={22} />
        <p>{state.error.message || 'This section could not be loaded.'}</p>
        <button type="button" className="ap-btn ap-btn-outline" onClick={state.refresh}>
          Try again
        </button>
      </div>
    );
  if (!state.data) return <Skeleton rows={rows} />;
  return children(state.data);
}

export function Toast({ error, message }) {
  return (
    <div className="ap-toasts" aria-live="polite">
      {error ? (
        <div className="ap-toast ap-critical" role="alert">
          <Icon name="shield" />
          {error.message || error}
        </div>
      ) : message ? (
        <div className="ap-toast ap-success" role="status">
          <Icon name="check" />
          {message}
        </div>
      ) : null}
    </div>
  );
}

export function ConfirmDialog({ title, children, busy, danger, onCancel, onConfirm }) {
  const ref = useDialog({ onCancel, busy, initialFocus: '[data-cancel]' });
  return (
    <div className="ap-backdrop">
      <section className="ap-dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        <div>{children}</div>
        <div className="ap-actions ap-end">
          <button
            type="button"
            data-cancel
            className="ap-btn ap-btn-outline"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`ap-btn ${danger ? 'ap-btn-danger' : 'ap-btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Working…' : 'Confirm'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function Drawer({ title, onClose, children }) {
  const ref = useDialog({ onCancel: onClose, initialFocus: '[data-close]' });
  return (
    <div
      className="ap-backdrop ap-backdrop-side"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="ap-drawer" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="ap-card-head">
          <h2>{title}</h2>
          <button
            type="button"
            data-close
            className="ap-icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export function usePaged(rows, resetKey) {
  const [page, setPage] = useState(0),
    [size, setSize] = useState(20);
  useEffect(() => setPage(0), [resetKey, size]);
  const last = Math.max(0, Math.ceil(rows.length / size) - 1),
    current = Math.min(page, last);
  return {
    rows: rows.slice(current * size, current * size + size),
    pager: (
      <div className="ap-pager">
        <span>
          Page {current + 1} of {last + 1} · {rows.length} records
        </span>
        <label>
          Rows
          <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {[10, 20, 50].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="ap-btn ap-btn-outline"
          disabled={current === 0}
          onClick={() => setPage(current - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="ap-btn ap-btn-outline"
          disabled={current >= last}
          onClick={() => setPage(current + 1)}
        >
          Next
        </button>
      </div>
    ),
  };
}

// Stacked cards on narrow screens use data-label, so no page ever scrolls sideways.
export function DataTable({ label, columns, rows, rowKey }) {
  return (
    <div className="ap-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="ws-table ap-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.title} scope="col">
                {c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[rowKey]}>
              {columns.map((c) => (
                <td key={c.title} data-label={c.title}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function timeAgo(value) {
  const ms = Date.now() - Date.parse(value);
  if (!Number.isFinite(ms)) return 'Time not recorded';
  const format = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
  if (ms < 3600000) return format.format(-Math.max(0, Math.round(ms / 60000)), 'minute');
  if (ms < 86400000) return format.format(-Math.round(ms / 3600000), 'hour');
  return format.format(-Math.round(ms / 86400000), 'day');
}
