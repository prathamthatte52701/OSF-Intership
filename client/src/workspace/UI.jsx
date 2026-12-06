import PasswordInput from '../ui/PasswordInput.jsx';
import React, { useId, useState } from 'react';
import { useDialog } from '../ui/useDialog.js';
import { label } from './api.js';
export function Field({ label: title, error, children, hint, ...props }) {
  const generated = useId(),
    id = children?.props?.id || generated;
  const accessibility = {
    id,
    'aria-labelledby': `${id}-label`,
    'aria-invalid': Boolean(error),
    'aria-describedby': error || hint ? `${id}-help` : undefined,
  };
  return (
    <label className="ws-field" htmlFor={id}>
      <span id={`${id}-label`}>{title}</span>
      {children ? (
        React.isValidElement(children) ? (
          React.cloneElement(children, accessibility)
        ) : (
          children
        )
      ) : props.type === 'password' ? (
        <PasswordInput
          {...accessibility}
          {...props}
          visibilityLabel={String(title).toLowerCase()}
        />
      ) : (
        <input {...accessibility} {...props} />
      )}
      {(error || hint) && (
        <small id={`${id}-help`} className={error ? 'ws-danger' : ''}>
          {error || hint}
        </small>
      )}
    </label>
  );
}
export function Select({ label: title, options, ...props }) {
  return (
    <Field label={title}>
      <select {...props}>
        {options.map((o) => (
          <option key={Array.isArray(o) ? o[0] : o} value={Array.isArray(o) ? o[0] : o}>
            {Array.isArray(o) ? o[1] : label(o)}
          </option>
        ))}
      </select>
    </Field>
  );
}
export function Badge({ value }) {
  return (
    <span className={`ws-badge ws-status-${String(value || '').toLowerCase()}`}>
      {label(value) || 'Not set'}
    </span>
  );
}
export function Feedback({ error, message }) {
  return error ? (
    <div className="ws-feedback ws-danger" role="alert">
      {error.message || error}
    </div>
  ) : message ? (
    <div className="ws-feedback" role="status">
      {message}
    </div>
  ) : null;
}
export function Empty({ title = 'Nothing here yet', children }) {
  return (
    <div className="ws-empty">
      <span className="ws-empty-symbol" aria-hidden="true">
        ◇
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
export function Resource({ state, children }) {
  if (state.error)
    return (
      <div>
        <Feedback error={state.error} />
        <button className="ws-button" onClick={state.refresh}>
          Try again
        </button>
      </div>
    );
  if (state.loading && !state.data)
    return (
      <div className="ws-skeleton" role="status">
        Loading your workspace…
      </div>
    );
  return children(state.data);
}
export function Panel({ title, eyebrow, action, children }) {
  return (
    <section className="ws-panel">
      <div className="ws-panel-heading">
        <div>
          {eyebrow && <span className="ws-eyebrow">{eyebrow}</span>}
          {title && <h2>{title}</h2>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function PageTitle({ title, description, action }) {
  return (
    <div className="ws-page-heading">
      <div>
        <span className="ws-eyebrow">OUR STARTUP FREELANCER</span>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function Confirm({ title, children, busy, confirmDisabled = false, onCancel, onConfirm }) {
  const ref = useDialog({ onCancel, busy, initialFocus: '[data-cancel]' });
  return (
    <div className="ws-backdrop">
      <section className="ws-dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        <div>{children}</div>
        <div className="ws-actions">
          <button
            data-cancel
            className="ws-button ws-button-secondary"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button className="ws-button" disabled={busy || confirmDisabled} onClick={onConfirm}>
            {busy ? 'Working…' : 'Confirm'}
          </button>
        </div>
      </section>
    </div>
  );
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [message, setMessage] = useState('');
  async function run(fn, success = 'Saved successfully.') {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const result = await fn();
      setMessage(success);
      return result;
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    message,
    run,
    clear: () => {
      setError(null);
      setMessage('');
    },
  };
}
export function Kpis({ items }) {
  return (
    <div className="ws-kpis">
      {items.map(([name, value, detail]) => (
        <article className="ws-kpi" key={name}>
          <span>{name}</span>
          <strong>{value ?? 0}</strong>
          {detail && <small>{detail}</small>}
        </article>
      ))}
    </div>
  );
}
export function Bars({ title, items, maxValue }) {
  const max = maxValue || Math.max(1, ...items.map((i) => Number(i[1]) || 0));
  return (
    <div
      className="ws-chart"
      role="img"
      aria-label={`${title}. ${items.map((i) => `${i[0]}: ${i[1]}`).join('. ')}`}
    >
      <h3>{title}</h3>
      {items.length ? (
        items.map(([name, value]) => (
          <div className="ws-bar" key={name}>
            <span>{name}</span>
            <div>
              <i style={{ width: `${(Math.max(0, Number(value) || 0) / max) * 100}%` }} />
            </div>
            <strong>{value}</strong>
          </div>
        ))
      ) : (
        <Empty title="No activity in this period">
          Your chart will reflect actual platform activity.
        </Empty>
      )}
    </div>
  );
}
