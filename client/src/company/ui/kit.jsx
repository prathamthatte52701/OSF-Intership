import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDialog } from '../../ui/useDialog.js';
import { LEVELS, stateOf } from './severity.js';

const PATHS = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  flag: 'M5 22V3M5 4h12l-2 4 2 4H5',
  shieldcheck: 'M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10zM9 12l2 2 4-4',
  users:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 7M19 15c2 1 3 3 3 6',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  building: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 3 7 3 8H3c0-1 3-2 3-8M10 21h4',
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
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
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
    <span className={`cp-badge cp-${level}`}>
      <Icon name={LEVELS[level].icon} size={14} />
      <span>{text || LEVELS[level].name}</span>
    </span>
  );
}
export const StatusPill = ({ kind, value }) => <SeverityBadge {...stateOf(kind, value)} />;

export const initials = (v) =>
  String(v || '?')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || '?';
export const Avatar = ({ name }) => (
  <span className="cp-avatar" aria-hidden="true">
    {initials(name)}
  </span>
);

// Compact strip: 3px accent bar, title, purpose, inline counters, primary action.
export function PageStrip({ title, description, accent, counters = [], action }) {
  return (
    <header className="cp-strip" style={{ '--accent': accent }}>
      <div className="cp-strip-main">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {counters.length > 0 && (
        <dl className="cp-counters ws-kpis">
          {counters.map(([name, value]) => (
            <div key={name}>
              <dd>{value}</dd>
              <dt>{name}</dt>
            </div>
          ))}
        </dl>
      )}
      {action && <div className="cp-strip-action">{action}</div>}
    </header>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="cp-empty">
      <Icon name="inbox" size={26} />
      <h3>{title}</h3>
      {children && <div>{children}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="cp-skeleton" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

export function ErrorState({ error, retry }) {
  return (
    <div className="cp-error" role="alert">
      <Icon name="triangle" size={22} />
      <p>{error?.message || 'This section could not be loaded.'}</p>
      <button type="button" className="cp-btn cp-btn-secondary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export function Region({ state, rows, children }) {
  if (state.error) return <ErrorState error={state.error} retry={state.refresh} />;
  if (!state.data) return <TableSkeleton rows={rows} />;
  return children(state.data);
}

export function Toast({ error, message, clear }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!message || paused) return;
    const timer = setTimeout(() => clear?.(), 5000);
    return () => clearTimeout(timer);
  }, [message, paused]);
  return (
    <div
      className="cp-toasts"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {error ? (
        <div className="cp-toast cp-critical" role="alert">
          <Icon name="shield" />
          <span>{error.message || error}</span>
          <button type="button" className="cp-icon-btn" aria-label="Dismiss" onClick={clear}>
            <Icon name="close" size={16} />
          </button>
        </div>
      ) : message ? (
        <div className="cp-toast cp-success" role="status">
          <Icon name="check" />
          <span>{message}</span>
          <button type="button" className="cp-icon-btn" aria-label="Dismiss" onClick={clear}>
            <Icon name="close" size={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function ConfirmDialog({
  title,
  children,
  busy,
  danger,
  confirmLabel = 'Confirm',
  onCancel,
  onConfirm,
}) {
  const ref = useDialog({ onCancel, busy, initialFocus: '[data-cancel]' });
  return (
    <div className="cp-backdrop">
      <section className="cp-dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        <div>{children}</div>
        <div className="cp-actions cp-end">
          <button
            type="button"
            data-cancel
            className="cp-btn cp-btn-secondary"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`cp-btn ${danger ? 'cp-btn-danger' : 'cp-btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Working…' : confirmLabel}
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
      className="cp-backdrop cp-backdrop-side"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="cp-drawer" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="cp-drawer-head">
          <h2>{title}</h2>
          <button
            type="button"
            data-close
            className="cp-icon-btn"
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

// "⋯ Actions": a native disclosure (details/summary) holding plain buttons. Disabled items stay focusable and say why.
export function ActionsMenu({ label = 'Actions', items }) {
  const root = useRef(null),
    [pos, setPos] = useState({ top: 0, right: 0 });
  const close = useCallback((focus) => {
    if (!root.current?.open) return;
    root.current.open = false;
    if (focus) root.current.querySelector('summary').focus();
  }, []);
  useEffect(() => {
    const away = (e) => {
      if (!root.current?.open) return;
      if (e.type === 'pointerdown' && !root.current.contains(e.target)) close(false);
      if (e.type === 'keydown' && e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', away, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', away, true);
    };
  }, [close]);
  const onToggle = (e) => {
    if (!e.currentTarget.open) return;
    const r = e.currentTarget.querySelector('summary').getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
  };
  const onKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const list = [...root.current.querySelectorAll('.cp-menu button')],
      at = list.indexOf(document.activeElement);
    e.preventDefault();
    list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
  };
  return (
    <details className="cp-actionsmenu" ref={root} onToggle={onToggle} onKeyDown={onKey}>
      <summary className="cp-btn cp-btn-secondary cp-btn-sm" aria-label={`${label} menu`}>
        <Icon name="more" size={16} />
        <span>{label}</span>
      </summary>
      <div className="cp-menu" style={{ top: pos.top, right: pos.right }}>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-disabled={!item.ok || undefined}
            title={item.ok ? undefined : item.why}
            onClick={() => {
              if (!item.ok) return;
              close(false);
              item.run();
            }}
          >
            <span>{item.label}</span>
            {!item.ok && <small>{item.why}</small>}
          </button>
        ))}
      </div>
    </details>
  );
}

// Layout preferences, persisted inside try/catch so private browsing never breaks the page.
export function usePref(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(`osf-company-${key}`) || fallback;
    } catch {
      return fallback;
    }
  });
  const set = useCallback(
    (next) => {
      setValue(next);
      try {
        localStorage.setItem(`osf-company-${key}`, next);
      } catch {
        /* storage unavailable: keep the in-memory value */
      }
    },
    [key],
  );
  return [value, set];
}

// "/" focuses the first toolbar search on list pages.
export function useSlashSearch(ref) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) ||
        document.querySelector('[role=dialog]')
      )
        return;
      e.preventDefault();
      const el = ref.current;
      (el?.matches?.('input') ? el : el?.querySelector('input'))?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ref]);
}

// Up/Down move between rows, Enter opens. Rows use roving tabindex.
export function rowKeys(open) {
  return (e) => {
    const rows = [...e.currentTarget.closest('tbody').querySelectorAll('tr[data-row]')],
      at = rows.indexOf(e.currentTarget);
    if (e.key === 'ArrowDown') rows[Math.min(rows.length - 1, at + 1)]?.focus();
    else if (e.key === 'ArrowUp') rows[Math.max(0, at - 1)]?.focus();
    else if (e.key === 'Enter' && e.target === e.currentTarget) open();
    else return;
    e.preventDefault();
  };
}

export function timeLeft(value) {
  const ms = Date.parse(value) - Date.now();
  if (!Number.isFinite(ms)) return { text: 'Not set', level: null };
  if (ms <= 0) return { text: 'Deadline passed', level: 'warning' };
  if (ms < 86400000)
    return { text: `${Math.max(1, Math.round(ms / 3600000))}h left`, level: 'high' };
  if (ms < 3 * 86400000) return { text: `${Math.round(ms / 86400000)}d left`, level: 'warning' };
  return { text: `${Math.round(ms / 86400000)}d left`, level: null };
}
