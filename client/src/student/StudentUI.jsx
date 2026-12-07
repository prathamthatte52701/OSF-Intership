import PasswordInput from '../ui/PasswordInput.jsx';
import React, { useState } from 'react';

import {
  PageHeading,
  SeverityBadge,
} from './ui/Primitives.jsx';
import { SkeletonCards, StateEmpty, StateError } from '../ui/states/index.js';
import { stateOf, statusMap } from './ui/data.mjs';
export { Icon as StudentIcon } from './ui/Icon.jsx';

export function PageTitle(props) {
  const icons = {
    'My profile': 'user',
    'Explore challenges': 'search',
    'My applications': 'briefcase',
    'Skill verification': 'medal',
    Settings: 'settings',
  };
  return <PageHeading {...props} icon={icons[props.title] || 'dashboard'} />;
}
export function StateBlock({ title, children, tone, action, error }) {
  if (tone === 'error') {
    return (
      <StateError
        error={error || { message: typeof children === 'string' ? children : title }}
        title={title}
        action={action}
      />
    );
  }
  return (
    <StateEmpty title={title} action={action}>
      {children}
    </StateEmpty>
  );
}
export function LoadingState({ label }) {
  return (
    <div aria-label={label || 'Loading'} aria-busy="true">
      <SkeletonCards count={3} />
    </div>
  );
}
export function StatusPill({ children, tone = 'neutral' }) {
  const key = typeof children === 'string' ? children.toUpperCase().replaceAll(' ', '_') : '';
  const state = statusMap[key] ? stateOf(key) : null;
  return (
    <SeverityBadge
      level={
        state?.level ||
        {
          green: 'success',
          success: 'success',
          red: 'high',
          error: 'critical',
          gold: 'partial',
          amber: 'warning',
          warning: 'warning',
        }[tone] ||
        'info'
      }
    >
      {state?.label || children}
    </SeverityBadge>
  );
}

export function formatDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(
    'en-IN',
    withTime
      ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { day: 'numeric', month: 'short', year: 'numeric' },
  ).format(date);
}

export function Field({ label, hint, error, className = '', as: Component = 'input', ...props }) {
  const [nativeError, setNativeError] = useState('');
  const id = props.id || `sp-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const invalid = error || nativeError;
  const describedBy =
    [props['aria-describedby'], hint && `${id}-hint`, invalid && `${id}-error`]
      .filter(Boolean)
      .join(' ') || undefined;
  const fieldProps = {
    ...props,
    'aria-invalid': invalid ? true : undefined,
    'aria-describedby': describedBy,
    onInvalid: (e) => {
      setNativeError(e.target.validationMessage);
      props.onInvalid?.(e);
    },
    onChange: (e) => {
      setNativeError('');
      props.onChange?.(e);
    },
  };
  return (
    <label className={`sp-field ${className}`} htmlFor={id}>
      <span>{label}</span>
      {Component === 'textarea' ? (
        <textarea id={id} {...fieldProps} />
      ) : Component === 'select' ? (
        <select id={id} {...fieldProps} />
      ) : props.type === 'password' ? (
        <PasswordInput id={id} {...fieldProps} visibilityLabel={label.toLowerCase()} />
      ) : (
        <input id={id} {...fieldProps} />
      )}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
      {invalid && (
        <small id={`${id}-error`} className="sp-field-error">
          {invalid}
        </small>
      )}
    </label>
  );
}

export function errorMessage(error) {
  if (error?.status === 401) return 'Your session expired. Sign in again to continue.';
  return error?.message || 'Something went wrong. Please try again.';
}
