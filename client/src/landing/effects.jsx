import React, { useEffect, useRef, useState } from 'react';
import { animate, m, useInView, useReducedMotion } from 'framer-motion';

export const ease = [0.22, 1, 0.36, 1];
const once = { once: true, margin: '0px 0px -60px 0px' };
const FROM = { y: 10 };

export function Reveal({ as = 'div', delay = 0, children, ...rest }) {
  const reduce = useReducedMotion();
  if (reduce) {
    const Tag = as;
    return <Tag {...rest}>{children}</Tag>;
  }
  const Tag = m[as];
  return (
    <Tag
      initial={{ opacity: 0, ...FROM }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={once}
      transition={{ duration: 0.45, ease, delay }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function Stagger({ as = 'div', gap = 0.06, children, ...rest }) {
  const reduce = useReducedMotion();
  if (reduce) {
    const Tag = as;
    return <Tag {...rest}>{children}</Tag>;
  }
  const Tag = m[as];
  return (
    <Tag
      initial="hidden"
      whileInView="show"
      viewport={once}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function Item({ as = 'div', children, ...rest }) {
  const reduce = useReducedMotion();
  if (reduce) {
    const Tag = as;
    return <Tag {...rest}>{children}</Tag>;
  }
  const Tag = m[as];
  return (
    <Tag
      variants={{
        hidden: { opacity: 0, ...FROM },
        show: { opacity: 1, y: 0, transition: { duration: 0.42, ease } },
      }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function SplitText({ text, by = 'word', delay = 0, className = '' }) {
  const reduce = useReducedMotion();
  if (reduce) return <span className={className}>{text}</span>;
  const words = text.split(' ');
  let i = 0;
  const piece = (content, key) => {
    const d = delay + i++ * (by === 'letter' ? 0.02 : 0.05);
    return (
      <m.span
        key={key}
        className="lv-piece"
        initial={{ opacity: 0, y: '0.45em' }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.4, ease, delay: d }}
      >
        {content}
      </m.span>
    );
  };
  return (
    <span className={className}>
      <span className="lv-sr">{text}</span>
      <span aria-hidden="true">
        {words.map((word, w) => (
          <React.Fragment key={w}>
            <span className="lv-word">
              {by === 'letter' ? [...word].map((ch, c) => piece(ch, c)) : piece(word, 0)}
            </span>{' '}
          </React.Fragment>
        ))}
      </span>
    </span>
  );
}

// Plays once and settles on the final phrase (no infinite loop or blinking caret).
export function Typed({ words, speed = 45, hold = 1100, startDelay = 120, className = '' }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const visible = useInView(ref, { once: true, margin: '0px 0px -40px 0px' });
  const [state, setState] = useState({ word: 0, len: 0, deleting: false, started: false, done: false });

  useEffect(() => {
    if (reduce || !visible || state.done) return undefined;
    const current = [...words[state.word]];
    const full = !state.deleting && state.len >= current.length;
    if (full && state.word === words.length - 1) {
      setState((s) => ({ ...s, done: true }));
      return undefined;
    }
    const wait = !state.started ? startDelay : full ? hold : state.deleting ? speed / 2 : speed;
    const id = setTimeout(
      () =>
        setState((s) => {
          if (full) return { ...s, deleting: true, started: true };
          if (s.deleting && s.len === 0)
            return { word: s.word + 1, len: 0, deleting: false, started: true, done: false };
          return { ...s, len: s.len + (s.deleting ? -1 : 1), started: true };
        }),
      wait,
    );
    return () => clearTimeout(id);
  }, [reduce, visible, state, words, speed, hold, startDelay]);

  const shown = reduce ? words[words.length - 1] : [...words[state.word]].slice(0, state.len).join('');
  return (
    <span ref={ref} className={`lv-typed ${className}`}>
      <span className="lv-sr">{words.join(', ')}</span>
      <span aria-hidden="true">{shown || words[0]}</span>
    </span>
  );
}

export function TiltCard({ as = 'article', className = '', children, ...rest }) {
  const Tag = as;
  return (
    <Tag className={`lv-card-lift ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function Counter({ value }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const visible = useInView(ref, { once: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduce || !visible) return undefined;
    const controls = animate(0, value, {
      duration: 1.0,
      ease,
      onUpdate: (v) => setN(Math.round(v)),
    });
    return () => controls.stop();
  }, [reduce, visible, value]);
  return (
    <span ref={ref}>
      <span aria-hidden="true">{reduce ? value : n}</span>
      <span className="lv-sr">{value}</span>
    </span>
  );
}

export function Marquee({ children, label, className = '' }) {
  return (
    <div className={`lv-ticker-bar ${className}`} role="group" aria-label={label}>
      <div className="lv-wrap lv-ticker-grid">{children}</div>
    </div>
  );
}

export function Parallax({ children, className = '' }) {
  return <div className={className}>{children}</div>;
}
