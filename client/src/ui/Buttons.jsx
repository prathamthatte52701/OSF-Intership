import React from 'react';
import './buttons.css';

const Arrow = ({ size = 18 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M5 12h14" />
    <path d="m12 5 7 7-7 7" />
  </svg>
);

// Primary: label on the left, arrow in its own block. Renders a link when href is given.
export function SplitButton({ href, className = '', children, ...rest }) {
  const Tag = href ? 'a' : 'button';
  return (
    <Tag className={`ui-btn ${className}`} {...(href ? { href } : { type: 'button' })} {...rest}>
      <span className="ui-btn-label">{children}</span>
      <span className="ui-btn-arrow">
        <Arrow />
      </span>
    </Tag>
  );
}

// Secondary: bold text link with an underline that grows from the left.
export function TextLink({ href, className = '', children, ...rest }) {
  const Tag = href ? 'a' : 'button';
  return (
    <Tag className={`ui-link ${className}`} {...(href ? { href } : { type: 'button' })} {...rest}>
      <span>{children}</span>
      <Arrow size={16} />
    </Tag>
  );
}
