import React, { useEffect, useRef, useState } from 'react';
import {
  animate,
  m,
  useInView,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';

export const ease = [0.22, 1, 0.36, 1];
const once = { once: true, margin: '0px 0px -80px 0px' };
const FROM = { up: { y: 28 }, left: { x: -32 }, right: { x: 32 }, pop: { scale: 0.9 } };

export function Reveal({ as = 'div', from = 'up', delay = 0, children, ...rest }) {
  const reduce = useReducedMotion();
  if (reduce) {
    const Tag = as;
    return <Tag {...rest}>{children}</Tag>;
  }
  const Tag = m[as];
  return (
    <Tag
      initial={{ opacity: 0, ...FROM[from] }}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      viewport={once}
      transition={{ duration: 0.6, ease, delay }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function Stagger({ as = 'div', gap = 0.09, children, ...rest }) {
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

export function Item({ as = 'div', from = 'up', children, ...rest }) {
  const reduce = useReducedMotion();
  if (reduce) {
    const Tag = as;
    return <Tag {...rest}>{children}</Tag>;
  }
  const Tag = m[as];
  return (
    <Tag
      variants={{
        hidden: { opacity: 0, ...FROM[from] },
        show: { opacity: 1, x: 0, y: 0, scale: 1, transition: { duration: 0.55, ease } },
      }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

// Word or letter reveal. The wrapper carries the real text for screen readers.
export function SplitText({ text, by = 'word', delay = 0, className = '' }) {
  const reduce = useReducedMotion();
  if (reduce) return <span className={className}>{text}</span>;
  const words = text.split(' ');
  let i = 0;
  const piece = (content, key) => {
    const d = delay + i++ * (by === 'letter' ? 0.028 : 0.08);
    return (
      <m.span
        key={key}
        className="lv-piece"
        initial={{ opacity: 0, y: '0.6em' }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.55, ease, delay: d }}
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

// Typing effect. `words` cycle; with a single word and loop=false it types once.
export function Typed({
  words,
  loop = true,
  speed = 70,
  hold = 1400,
  startDelay = 0,
  className = '',
}) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const visible = useInView(ref, { margin: '0px 0px -40px 0px' });
  const [state, setState] = useState({ word: 0, len: 0, deleting: false, started: false });

  useEffect(() => {
    if (reduce || !visible) return undefined;
    const current = [...words[state.word]];
    const full = !state.deleting && state.len >= current.length;
    if (full && !loop && state.word === words.length - 1) return undefined;
    const wait = !state.started ? startDelay : full ? hold : state.deleting ? speed / 2 : speed;
    const id = setTimeout(
      () =>
        setState((s) => {
          if (full) return { ...s, deleting: true, started: true };
          if (s.deleting && s.len === 0)
            return { word: (s.word + 1) % words.length, len: 0, deleting: false, started: true };
          return { ...s, len: s.len + (s.deleting ? -1 : 1), started: true };
        }),
      wait,
    );
    return () => clearTimeout(id);
  }, [reduce, visible, state, words, loop, speed, hold, startDelay]);

  const shown = reduce ? words[0] : [...words[state.word]].slice(0, state.len).join('');
  return (
    <span ref={ref} className={`lv-typed ${className}`}>
      <span className="lv-sr">{words.join(', ')}</span>
      <span aria-hidden="true">{shown}</span>
      {!reduce && <i className="lv-caret" aria-hidden="true" />}
    </span>
  );
}

const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// 3D tilt (max 6deg) plus a spotlight that follows the mouse through --mx / --my.
export function TiltCard({ as = 'article', max = 6, className = '', children, ...rest }) {
  const reduce = useReducedMotion();
  const nx = useMotionValue(0.5);
  const ny = useMotionValue(0.5);
  const rotateX = useSpring(useTransform(ny, [0, 1], [max, -max]), { stiffness: 220, damping: 20 });
  const rotateY = useSpring(useTransform(nx, [0, 1], [-max, max]), { stiffness: 220, damping: 20 });
  if (reduce) {
    const Tag = as;
    return (
      <Tag className={`lv-tilt ${className}`} {...rest}>
        {children}
      </Tag>
    );
  }
  const Tag = m[as];
  const move = (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    e.currentTarget.style.setProperty('--mx', `${x}px`);
    e.currentTarget.style.setProperty('--my', `${y}px`);
    nx.set(x / r.width);
    ny.set(y / r.height);
  };
  const leave = () => {
    nx.set(0.5);
    ny.set(0.5);
  };
  return (
    <Tag
      className={`lv-tilt ${className}`}
      style={{ rotateX, rotateY, transformPerspective: 900 }}
      onPointerMove={move}
      onPointerLeave={leave}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function MagneticButton({ as = 'a', className = '', children, ...rest }) {
  const reduce = useReducedMotion();
  const x = useSpring(0, { stiffness: 300, damping: 18, mass: 0.4 });
  const y = useSpring(0, { stiffness: 300, damping: 18, mass: 0.4 });
  if (reduce) {
    const Tag = as;
    return (
      <Tag className={className} {...rest}>
        {children}
      </Tag>
    );
  }
  const Tag = m[as];
  const clamp = (v) => Math.max(-8, Math.min(8, v));
  const move = (e) => {
    if (e.pointerType !== 'mouse' || !finePointer()) return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set(clamp((e.clientX - r.left - r.width / 2) / 6));
    y.set(clamp((e.clientY - r.top - r.height / 2) / 3));
  };
  return (
    <Tag
      className={className}
      style={{ x, y }}
      onPointerMove={move}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
      {...rest}
    >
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
      duration: 1.2,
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

// Infinite row; pauses on hover and offscreen. The second copy is hidden from assistive tech.
export function Marquee({ children, reverse = false, speed = 36, label, className = '' }) {
  const ref = useRef(null);
  const live = useInView(ref, { margin: '120px' });
  return (
    <div
      ref={ref}
      className={`lv-marquee ${reverse ? 'is-reverse' : ''} ${className}`}
      data-live={live}
      role="group"
      aria-label={label}
    >
      <div className="lv-marquee-track" style={{ animationDuration: `${speed}s` }}>
        <div className="lv-marquee-group">{children}</div>
        <div className="lv-marquee-group" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}

export function DrawPath({ d, viewBox, className = '', delay = 0, duration = 1.1 }) {
  const reduce = useReducedMotion();
  return (
    <svg
      className={`lv-draw ${className}`}
      viewBox={viewBox}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {reduce ? (
        <path d={d} />
      ) : (
        <m.path
          d={d}
          initial={{ pathLength: 0, opacity: 0 }}
          whileInView={{ pathLength: 1, opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration, ease, delay }}
        />
      )}
    </svg>
  );
}
