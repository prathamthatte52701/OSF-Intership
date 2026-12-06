import React, { useEffect, useRef, useState } from 'react';
import { useResource } from '../../workspace/api.js';
import { useDialog } from '../../ui/useDialog.js';
import { Icon } from './Icon.jsx';
import { Avatar, ErrorState, SkeletonRegion } from './Primitives.jsx';

const sections = [
  ['overview', 'Overview', '/student/dashboard', 'dashboard'],
  ['profile', 'My profile', '/student/profile', 'user'],
  ['challenges', 'Explore challenges', '/student/challenges', 'search'],
  ['applications', 'My applications', '/student/applications', 'briefcase'],
  ['skills', 'Skill verification', '/student/skills', 'medal'],
  ['settings', 'Settings', '/student/settings', 'settings'],
  ['privacy', 'Privacy & consent', '/student/privacy', 'shield'],
  ['notifications', 'Notifications', '/student/notifications', 'bell'],
];
function Navigation({ active, go, name, email, image, logout }) {
  return (
    <>
      <a
        className="spm-brand"
        href="/"
        onClick={(e) => {
          e.preventDefault();
          go('/');
        }}
      >
        <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
      </a>
      <p className="spm-nav-caption">STUDENT WORKSPACE</p>
      <nav
        className="spm-nav"
        aria-label="Student navigation"
        style={{ '--active-index': sections.indexOf(active) }}
      >
        <span className="spm-nav-indicator" aria-hidden="true" />
        {sections.map(([id, title, path, icon]) => (
          <a
            key={id}
            href={path}
            aria-current={id === active[0] ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              go(path);
            }}
          >
            <Icon name={icon} size={19} />
            <span>{title}</span>
          </a>
        ))}
      </nav>
      <div className="spm-sidebar-account">
        <Avatar name={name} image={image} />
        <div>
          <strong>{name}</strong>
          <span title={email}>{email}</span>
        </div>
        <button className="spm-signout" onClick={logout}>
          <Icon name="logout" size={18} />
          Sign out
        </button>
      </div>
    </>
  );
}
function MobileNavigation({ close, children }) {
  const ref = useDialog({ onCancel: close, initialFocus: 'button' });
  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <div
      className="spm-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <aside
        ref={ref}
        className="spm-sidebar spm-mobile-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Workspace navigation"
      >
        <button
          className="spm-icon-button spm-drawer-close"
          aria-label="Close menu"
          onClick={close}
        >
          <Icon name="close" />
        </button>
        {children}
      </aside>
    </div>
  );
}
function BellPanel({ close, go }) {
  const ref = useDialog({ onCancel: close, initialFocus: 'button' });
  const state = useResource('/student/notifications');
  return (
    <div ref={ref} className="spm-bell-panel" role="dialog" aria-label="Latest notifications">
      <div className="spm-panel-heading">
        <h2>Notifications</h2>
        <button className="spm-icon-button" aria-label="Close notifications" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      {state.loading ? (
        <SkeletonRegion label="Loading notificationsâ€¦" />
      ) : state.error ? (
        <ErrorState retry={state.refresh}>{state.error.message}</ErrorState>
      ) : (state.data?.notifications || []).length ? (
        <ul>
          {state.data.notifications.slice(0, 4).map((n) => (
            <li key={n.id}>
              <span className={`spm-notice-dot${n.readAt ? ' is-read' : ''}`} aria-hidden="true" />
              <button
                onClick={() => {
                  close();
                  go(
                    n.destination?.startsWith('/student/')
                      ? n.destination
                      : '/student/notifications',
                  );
                }}
              >
                {n.message}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Youâ€™re all caught up.</p>
      )}
      <button
        className="sp-button sp-button-secondary"
        onClick={() => {
          close();
          go('/student/notifications');
        }}
      >
        All notifications
        <Icon name="arrow" size={17} />
      </button>
    </div>
  );
}
export default function StudentShell({ name, email, image, path, go, logout, children }) {
  const [drawer, setDrawer] = useState(false),
    [accountOpen, setAccountOpen] = useState(false),
    [bellOpen, setBellOpen] = useState(false);
  const account = useRef(null),
    trigger = useRef(null);
  const unread = useResource('/student/notifications/unread-count');
  const active =
    sections.find((s) => path === s[2] || path.startsWith(s[2] + '/')) ||
    (path.startsWith('/student/assessments/') ? sections[4] : sections[0]);
  useEffect(() => {
    setDrawer(false);
    setAccountOpen(false);
    setBellOpen(false);
    unread.refresh();
  }, [path]);
  useEffect(() => {
    const refresh = () => unread.refresh();
    window.addEventListener('osf-notifications-changed', refresh);
    return () => window.removeEventListener('osf-notifications-changed', refresh);
  }, []);
  useEffect(() => {
    if (!accountOpen) return;
    account.current?.querySelector('[role="menuitem"]')?.focus();
    const dismiss = (e) => {
      if (!account.current?.contains(e.target) && !trigger.current?.contains(e.target))
        setAccountOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [accountOpen]);
  const links = (
    <Navigation active={active} go={go} name={name} email={email} image={image} logout={logout} />
  );
  const count = unread.data?.unreadCount ?? unread.data?.count ?? 0;
  return (
    <div className="student-root workspace spm-shell" data-page={active[0]}>
      <a className="spm-skip" href="#student-main">
        Skip to content
      </a>
      <aside className="spm-sidebar spm-desktop-sidebar">{links}</aside>
      {drawer && <MobileNavigation close={() => setDrawer(false)}>{links}</MobileNavigation>}
      <div className="spm-workspace">
        <header className="spm-topbar">
          <div className="spm-breadcrumb">
            <button
              className="spm-icon-button spm-hamburger"
              aria-label="Open navigation"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
            >
              <Icon name="menu" />
            </button>
            <span>Student workspace</span>
            <Icon name="chevron" size={14} />
            <strong>{active[1]}</strong>
          </div>
          <div className="spm-topbar-actions">
            <button
              className="spm-icon-button spm-bell"
              aria-label={`Notifications, ${count} unread`}
              aria-expanded={bellOpen}
              onClick={() => {
                setAccountOpen(false);
                setBellOpen((v) => !v);
              }}
            >
              <Icon name="bell" />
              {count > 0 && <span aria-hidden="true">{count > 99 ? '99+' : count}</span>}
            </button>
            <button
              ref={trigger}
              className="spm-account-trigger"
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              onClick={() => {
                setBellOpen(false);
                setAccountOpen((v) => !v);
              }}
            >
              <Avatar name={name} image={image} />
              <Icon name="down" size={15} />
            </button>
            {bellOpen && <BellPanel close={() => setBellOpen(false)} go={go} />}
            {accountOpen && (
              <div
                className="spm-account-menu"
                role="menu"
                aria-label="Student account"
                ref={account}
                onKeyDown={(e) => {
                  const items = [...account.current.querySelectorAll('[role="menuitem"]')],
                    i = items.indexOf(document.activeElement);
                  if (e.key === 'Escape') {
                    setAccountOpen(false);
                    trigger.current.focus();
                  } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
                    e.preventDefault();
                    items[
                      e.key === 'Home'
                        ? 0
                        : e.key === 'End'
                          ? items.length - 1
                          : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
                    ]?.focus();
                  } else if (e.key === 'Tab') setAccountOpen(false);
                }}
              >
                <div>
                  <strong>{name}</strong>
                  <span>{email}</span>
                </div>
                <button role="menuitem" onClick={() => go('/student/settings')}>
                  <Icon name="settings" />
                  Settings
                </button>
                <button role="menuitem" onClick={() => go('/student/privacy')}>
                  <Icon name="shield" />
                  Privacy & consent
                </button>
                <button role="menuitem" onClick={logout}>
                  <Icon name="logout" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </header>
        <main id="student-main" className="ws-content spm-content" tabIndex={-1}>
          <div key={path} className="spm-page-enter">
            {children}
          </div>
          <footer className="spm-footer">OSF Â· A little progress, every day.</footer>
        </main>
      </div>
    </div>
  );
}
