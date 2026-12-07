import React, { forwardRef, useEffect, useId, useState } from 'react';
import './password-input.css';

const PasswordInput = forwardRef(function PasswordInput({ id, visibilityLabel = 'password', disabled, ...props }, ref) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const hide = () => setVisible(false);
    window.addEventListener('osf:session-expired', hide);
    return () => window.removeEventListener('osf:session-expired', hide);
  }, []);
  const hideOnEscape = event => {
    if (event.key === 'Escape' && visible) {
      event.preventDefault();
      event.stopPropagation();
      setVisible(false);
    }
  };
  return <span className="osf-password-control">
    <input {...props} id={inputId} ref={ref} disabled={disabled} type={visible ? 'text' : 'password'} onKeyDown={event => { props.onKeyDown?.(event); if (!event.defaultPrevented) hideOnEscape(event); }} />
    <button type="button" className="osf-password-toggle" disabled={disabled} aria-label={`${visible ? 'Hide' : 'Show'} ${visibilityLabel}`} aria-pressed={visible} aria-controls={inputId} onMouseDown={event => event.preventDefault()} onClick={() => setVisible(value => !value)} onKeyDown={hideOnEscape}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {visible ? <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A11 11 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.8M6.3 6.3A19 19 0 0 0 2 12s4 7 10 7a12 12 0 0 0 5.7-1.7" /></> : <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}
      </svg>
    </button>
  </span>;
});
export default PasswordInput;
