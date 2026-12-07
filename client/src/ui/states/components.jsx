import React, { useEffect, useId, useRef, useState } from 'react';
import { toStateError, isAccessState } from './errors.js';
import { useStates } from './StatesProvider.jsx';

const PATHS = {
  inbox: 'M3 13l3-9h12l3 9v7H3zM3 13h5l2 3h4l2-3h5',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  alert: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v6M12 17h.01',
  triangle: 'M12 3 2 21h20zM12 10v5M12 18h.01',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  wifi: 'M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M12 20h.01M3 3l18 18',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  check: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12l3 3 5-6',
  shield: 'M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10zM9 9l6 6M15 9l-6 6',
};
export const StIcon = ({ name, size = 22 }) => (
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
    <path d={PATHS[name] || PATHS.alert} />
  </svg>
);

// Base for every state. size: inline (inside a card) | region (table or list body) | page (a whole route).
export function StateView({
  icon = 'inbox',
  title,
  children,
  action,
  size = 'region',
  level = 'info',
  live = 'polite',
}) {
  return (
    <div
      className={`osf-state osf-state-${size} osf-${level}`}
      role={live === 'assertive' ? 'alert' : 'status'}
    >
      <StIcon name={icon} size={size === 'inline' ? 18 : 26} />
      <h3>{title}</h3>
      {children && <div className="osf-state-body">{children}</div>}
      {action && <div className="osf-state-action">{action}</div>}
    </div>
  );
}
const Btn = ({ onClick, children, kind = 'secondary', ...rest }) => (
  <button type="button" className={`osf-btn osf-btn-${kind}`} onClick={onClick} {...rest}>
    {children}
  </button>
);

export const StateEmpty = ({ title, children, action, size, icon }) => (
  <StateView icon={icon || 'inbox'} title={title} action={action} size={size}>
    {children}
  </StateView>
);

// Names the active filters; never reuses empty-state copy.
export function StateNoResults({
  what = 'results',
  filters = [],
  search,
  onClearSearch,
  onClearFilters,
  size,
}) {
  const active = filters.filter((f) => f.value);
  const parts = [search && `"${search}"`, ...active.map((f) => `${f.label}: ${f.value}`)].filter(
    Boolean,
  );
  return (
    <StateView
      icon="search"
      title={`No ${what} match`}
      size={size}
      action={
        <span className="osf-actions">
          {search && onClearSearch && <Btn onClick={onClearSearch}>Clear search</Btn>}
          {onClearFilters && <Btn onClick={onClearFilters}>Clear filters</Btn>}
        </span>
      }
    >
      {parts.length ? `Nothing matches ${parts.join(', ')}.` : 'Nothing matches your search.'} Try
      fewer words or another filter.
    </StateView>
  );
}

function CopyId({ id }) {
  const [done, setDone] = useState(false);
  return (
    <small className="osf-reqid">
      Request id <code>{id}</code>{' '}
      <button
        type="button"
        className="osf-link"
        onClick={() =>
          navigator.clipboard
            ?.writeText(id)
            .then(() => setDone(true))
            .catch(() => {})
        }
      >
        {done ? 'Copied' : 'Copy'}
      </button>
    </small>
  );
}

export function StateError({ error, retry, size = 'region' }) {
  const s = error?.kind ? error : toStateError(error);
  if (isAccessState(s.kind)) return <StatePermissionDenied error={s} size={size} />;
  return (
    <StateView
      icon={s.kind === 'offline' || s.kind === 'network' ? 'wifi' : 'triangle'}
      title={s.title}
      size={size}
      level={s.level}
      live="assertive"
      action={retry && s.kind !== 'ratelimited' && <Btn onClick={retry}>Try again</Btn>}
    >
      {s.detail && s.detail !== s.title ? s.detail : s.body}
      {s.requestId && <CopyId id={s.requestId} />}
    </StateView>
  );
}

export function StatePermissionDenied({ error, size = 'region', onBack }) {
  const s = error?.kind ? error : toStateError(error);
  return (
    <StateView
      icon={s.kind === 'suspended' ? 'shield' : 'lock'}
      title={s.title}
      size={size}
      level={s.level}
      action={
        s.kind === 'origin' ? (
          <Btn kind="primary" onClick={() => location.reload()}>
            Reload
          </Btn>
        ) : onBack ? (
          <Btn onClick={onBack}>Go back</Btn>
        ) : null
      }
    >
      {s.body} {s.next && s.kind === 'notapproved' ? s.next : ''}
    </StateView>
  );
}

// stage 1: "Still loading…" line under the skeleton; stage 2: the stalled state with Retry and Cancel.
export function StateSlow({ stage, onRetry, onCancel, size = 'region' }) {
  if (stage < 2)
    return (
      <p className="osf-still" role="status">
        Still loading…
      </p>
    );
  return (
    <StateView
      icon="clock"
      title="This is taking longer than usual"
      size={size}
      level="warning"
      action={
        <span className="osf-actions">
          <Btn onClick={onRetry}>Retry</Btn>
          <Btn onClick={onCancel}>Cancel</Btn>
        </span>
      }
    >
      The server has not answered yet.
    </StateView>
  );
}

// One in-flight upload: native progress, a slow notice after 8s and a Cancel that returns the control to a clean state.
export function UploadStatus({ upload, label = 'Upload' }) {
  const id = useId();
  if (!upload.busy) return null;
  return (
    <div className="osf-upload" role="status" aria-live="polite">
      <label htmlFor={id}>
        {label}: {upload.progress ?? 0}%
      </label>
      <progress id={id} max={100} value={upload.progress ?? 0} />
      {upload.slow && <span className="osf-still">Still uploading… large files can take a while.</span>}
      <Btn onClick={upload.cancel}>Cancel upload</Btn>
    </div>
  );
}

export const Skeleton = ({ w = '100%', h = 14, round, className = '' }) => (
  <span
    className={`osf-sk ${className}`}
    style={{ width: w, height: h, borderRadius: round ? '50%' : 6 }}
  />
);
export function SkeletonTable({ rows = 5, cols = 5 }) {
  return (
    <div className="osf-sk-table" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, r) => (
        <div
          key={r}
          className="osf-sk-row"
          style={{ gridTemplateColumns: `2fr ${'1fr '.repeat(cols - 1)}` }}
        >
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} w={c ? '70%' : '90%'} />
          ))}
        </div>
      ))}
    </div>
  );
}
export const SkeletonCards = ({ count = 6 }) => (
  <div className="osf-sk-cards" role="status" aria-label="Loading">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="osf-sk-card">
        <Skeleton w="40%" />
        <Skeleton h={18} />
        <Skeleton w="80%" />
        <Skeleton w="60%" />
      </div>
    ))}
  </div>
);
export const SkeletonChart = ({ height = 180 }) => (
  <div className="osf-sk-chart" style={{ height }} role="status" aria-label="Loading">
    <Skeleton h="100%" />
  </div>
);
export const SkeletonForm = ({ fields = 4 }) => (
  <div className="osf-sk-form" role="status" aria-label="Loading">
    {Array.from({ length: fields }, (_, i) => (
      <div key={i}>
        <Skeleton w="30%" h={12} />
        <Skeleton h={40} />
      </div>
    ))}
  </div>
);

// Data region: gated skeleton (150ms in, 300ms minimum), slow and stalled lines, error, offline-aware.
export function Region({
  state,
  shape = 'table',
  rows = 5,
  cols = 5,
  count = 6,
  height,
  children,
  onBack,
}) {
  const { online, session } = useStates();
  // The global recovery dialog masks this data; retain the mounted form underneath it.
  if (state.data && session && state.error?.status === 401) return children(state.data);
  if (state.error && state.error.code !== 'CANCELLED') {
    return <StateError error={state.error} retry={state.retry || state.refresh} />;
  }
  if (state.error)
    return <StateSlow stage={2} onRetry={state.retry || state.refresh} onCancel={() => {}} />;
  const gate = state.showSkeleton ?? true;
  if (!state.data || (state.showSkeleton && state.loading)) {
    if (state.slow === 2)
      return <StateSlow stage={2} onRetry={state.retry || state.refresh} onCancel={state.cancel} />;
    if (!state.showSkeleton && !state.data)
      return <div style={{ minHeight: height || rows * 44 }} aria-busy="true" />;
    return (
      <div aria-busy="true">
        {shape === 'cards' ? (
          <SkeletonCards count={count} />
        ) : shape === 'chart' ? (
          <SkeletonChart height={height} />
        ) : shape === 'form' ? (
          <SkeletonForm fields={rows} />
        ) : (
          <SkeletonTable rows={rows} cols={cols} />
        )}
        {state.slow === 1 && <StateSlow stage={1} />}
      </div>
    );
  }
  return (
    <>
      {!online && state.updatedAt && (
        <small className="osf-stale">
          Last updated{' '}
          {new Date(state.updatedAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </small>
      )}
      {children(state.data)}
    </>
  );
}

// ---- forms ----
// Server `fields` map onto inputs by name; unknown keys come back in `rest` for the error summary.
export function fieldErrors(error, known = []) {
  const all = error?.fields || {};
  const mine = {},
    rest = {};
  for (const [k, v] of Object.entries(all)) (known.includes(k) ? mine : rest)[k] = v;
  return { mine, rest };
}

export function FormField({
  label,
  name,
  value,
  onChange,
  error: serverError,
  hint,
  max,
  min,
  required,
  validate,
  as = 'input',
  type = 'text',
  focusOnError,
  children,
  ...rest
}) {
  const gen = useId(),
    id = rest.id || `${gen}-${name || 'f'}`;
  const [touched, setTouched] = useState(false),
    [local, setLocal] = useState('');
  const run = (v) =>
    setLocal(
      validate
        ? validate(v) || ''
        : required && !String(v ?? '').trim()
          ? `${label} is required.`
          : min && String(v).trim().length < min
            ? `${label} needs at least ${min} characters.`
            : '',
    );
  const error = serverError || local;
  useEffect(() => {
    if (serverError && focusOnError) document.getElementById(id)?.focus();
  }, [serverError]);
  const len = String(value ?? '').length,
    near = max && len >= max * 0.9;
  const Tag = as;
  const props = {
    id,
    name,
    value,
    'aria-invalid': Boolean(error) || undefined,
    'aria-describedby': `${id}-d`,
    required: required || undefined,
    ...(max ? { maxLength: max } : {}),
    onBlur: () => {
      setTouched(true);
      run(value);
    },
    onChange: (e) => {
      onChange?.(e);
      if (touched || local) run(e.target.value);
    },
    ...(as === 'input' ? { type } : {}),
    ...rest,
  };
  return (
    <div className={`osf-field ${error ? 'osf-field-error' : ''}`}>
      <label htmlFor={id} className={required ? 'osf-required' : undefined}>
        {label}
      </label>
      {children ? React.cloneElement(children, props) : <Tag {...props} />}
      <div id={`${id}-d`} className="osf-field-foot">
        <span
          className={error ? 'osf-inline-error' : 'osf-hint'}
          role={error ? 'alert' : undefined}
        >
          {error || hint || ''}
        </span>
        {max && (
          <span className={`osf-counter ${near ? 'osf-counter-warn' : ''}`} aria-live="off">
            {len} / {max}
          </span>
        )}
      </div>
    </div>
  );
}

export function ErrorSummary({ errors, ids = {} }) {
  const ref = useRef(null);
  const list = Object.entries(errors || {}).filter(([, m]) => m);
  useEffect(() => {
    if (list.length) ref.current?.focus();
  }, [list.length]);
  if (!list.length) return null;
  return (
    <div className="osf-summary" role="alert" tabIndex={-1} ref={ref}>
      <strong>Fix {list.length === 1 ? 'this' : `these ${list.length}`} before continuing</strong>
      <ul>
        {list.map(([k, m]) => (
          <li key={k}>
            {ids[k] ? (
              <a
                href={`#${ids[k]}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(ids[k])?.focus();
                }}
              >
                {m}
              </a>
            ) : (
              m
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Success: toast (small) via useToast; inline panel (medium); full screen (big or irreversible).
export const SuccessPanel = ({ title, children }) => (
  <div className="osf-success" role="status">
    <StIcon name="check" size={18} />
    <div>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  </div>
);
export const SuccessScreen = ({ title, children, action }) => (
  <StateView icon="check" title={title} size="page" level="success" action={action}>
    {children}
  </StateView>
);

export class RouteErrorBoundary extends React.Component {
  state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  componentDidCatch(error) {
    console.error('Route render crash:', error?.message);
  }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.crashed)
      this.setState({ crashed: false });
  }
  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <StateView
        icon="triangle"
        size="page"
        level="high"
        live="assertive"
        title="This page hit a problem"
        action={
          <Btn kind="primary" onClick={() => location.reload()}>
            Reload this page
          </Btn>
        }
      >
        The menu still works. Your data is safe.
      </StateView>
    );
  }
}
