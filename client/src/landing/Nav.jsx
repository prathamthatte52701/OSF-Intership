import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m, useMotionValueEvent, useScroll, useSpring } from 'framer-motion';
import { nav } from './data.js';
import { ease } from './effects.jsx';

function useActiveSection() {
  const [active, setActive] = useState('');
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(entry.target.id);
          else setActive((current) => (current === entry.target.id ? '' : current));
        }),
      { rootMargin: '-35% 0px -60% 0px' },
    );
    nav.forEach(([, id]) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);
  return active;
}

function NavMenu({ label, items, go, onDone }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onDown = (e) => {
      if (wrap.current && !wrap.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);
  return (
    <div className="lv-dropdown" ref={wrap}>
      <button ref={trigger} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label} <span className="lv-chevron" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <m.div
            className="lv-menu"
            initial={{ opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={{ duration: 0.16, ease }}
          >
            {items.map(([text, path]) => (
              <button
                key={path}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onDone();
                  go(path);
                }}
              >
                {text}
              </button>
            ))}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Nav({ go, route }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const active = useActiveSection();
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30 });
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 16));
  useEffect(() => {
    setScrolled(window.scrollY > 16);
  }, []);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const close = () => setMenuOpen(false);

  return (
    <header className={`lv-nav${scrolled ? ' is-scrolled' : ''}`}>
      <div className="lv-nav-inner">
        <a className="lv-brand" href="/" aria-label="OSF home" onClick={route('/')}>
          <img
            src="/landing/osf-brand-nav.png"
            alt="Our Startup Freelancer"
            width="288"
            height="93"
          />
        </a>
        <button
          className="lv-burger"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="lv-navigation"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span />
          <span />
          <span />
        </button>
        <nav
          id="lv-navigation"
          className={`lv-links${menuOpen ? ' is-open' : ''}`}
          aria-label="Main navigation"
        >
          {nav.map(([label, id]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={close}
              aria-current={active === id ? 'location' : undefined}
            >
              {label}
              {active === id && (
                <m.span
                  layoutId="lv-underline"
                  className="lv-nav-underline"
                  aria-hidden="true"
                  transition={{ duration: 0.35, ease }}
                />
              )}
            </a>
          ))}
          <NavMenu
            label="Log in"
            go={go}
            onDone={close}
            items={[
              ['Student login', '/student/login'],
              ['Company login', '/login'],
            ]}
          />
          <NavMenu
            label="Join now"
            go={go}
            onDone={close}
            items={[
              ['Create student account', '/student/register'],
              ['Register your company', '/register'],
            ]}
          />
        </nav>
      </div>
      <m.div className="lv-progress" style={{ scaleX: progress }} aria-hidden="true" />
    </header>
  );
}
