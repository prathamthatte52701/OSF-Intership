import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';
import { severity, stateOf } from './data.mjs';
export function SeverityBadge({ level = 'info', children }) {
  const state = severity[level] || severity.info;
  return (
    <span
      className={`spm-badge spm-${level}`}
      style={{
        '--state-ink': state.ink,
        '--state-bg': state.background,
        '--state-border': state.border,
      }}
    >
      <Icon name={state.icon} size={16} />
      <span>{children || state.label}</span>
    </span>
  );
}
export function StatusBadge({ value }) {
  const state = stateOf(value);
  return <SeverityBadge level={state.level}>{state.label}</SeverityBadge>;
}
export function SkeletonRegion({ label = 'Loading your workspaceâ€¦', shape = 'cards' }) {
  return (
    <div className={`spm-skeleton-region spm-skeleton-${shape}`} role="status" aria-label={label}>
      <span className="spm-sr-only">{label}</span>
      {[0, 1, 2].map((i) => (
        <div className="spm-skeleton-card" key={i}>
          <i />
          <span />
          <span />
          <b />
        </div>
      ))}
    </div>
  );
}
export function EmptyState({ title, children, icon = 'briefcase', action }) {
  return (
    <div className="spm-empty">
      <span className="spm-empty-icon">
        <Icon name={icon} size={24} />
      </span>
      <div>
        <h3>{title}</h3>
        {children && <p>{children}</p>}
        {action && <div className="spm-state-action">{action}</div>}
      </div>
    </div>
  );
}
export function ErrorState({
  title = 'This information could not be loaded',
  children,
  retry,
  action,
}) {
  return (
    <div className="spm-error" role="alert">
      <Icon name="alert-circle" size={24} />
      <div>
        <h3>{title}</h3>
        {children && <p>{children}</p>}
        {retry ? (
          <button className="sp-button sp-button-secondary" onClick={retry}>
            Try again
          </button>
        ) : (
          action
        )}
      </div>
    </div>
  );
}
export function PageHeading({ eyebrow, title, description, action, icon = 'dashboard' }) {
  return (
    <header className="sp-page-title spm-page-header">
      <div className="spm-heading-copy">
        <span className="spm-header-icon">
          <Icon name={icon} size={23} />
        </span>
        <div>
          {eyebrow && <span className="sp-eyebrow">{eyebrow}</span>}
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
      </div>
      {action && <div className="sp-title-action">{action}</div>}
    </header>
  );
}
export function Avatar({ name = 'Student', image, large = false }) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  useEffect(() => setFailed(false), [image]);
  return (
    <span className={`spm-avatar${large ? ' spm-avatar-large' : ''}`}>
      {image && !failed ? (
        <img src={image} alt="" onError={() => setFailed(true)} />
      ) : (
        initials || 'S'
      )}
    </span>
  );
}
export function Toast({ notice, onDismiss }) {
  const [hover, setHover] = useState(false),
    [focus, setFocus] = useState(false);
  const remaining = useRef(5000),
    started = useRef(0);
  useEffect(() => {
    remaining.current = 5000;
  }, [notice]);
  useEffect(() => {
    if (hover || focus) return;
    started.current = performance.now();
    const timer = setTimeout(onDismiss, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - started.current));
    };
  }, [notice, hover, focus]);
  const level =
    notice.tone === 'error' ? 'critical' : notice.tone === 'success' ? 'success' : 'info';
  return (
    <div
      className={`spm-toast spm-${level}`}
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocusCapture={() => setFocus(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false);
      }}
    >
      <Icon name={severity[level].icon} />
      <span>{notice.message}</span>
      <button aria-label="Dismiss notification" onClick={onDismiss}>
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
