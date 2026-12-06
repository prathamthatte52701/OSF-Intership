import React, { useEffect, useRef, useState } from 'react';
import { useResource } from '../workspace/api.js';
import { useDialog } from '../ui/useDialog.js';
import { Avatar, Icon, usePref } from './ui/kit.jsx';
import { RouteErrorBoundary, StatesHost } from '../ui/states/index.js';
import './console.css';

function MobileNav({ close, children }) {
  const ref = useDialog({ onCancel: close, initialFocus: 'button' });
  return (
    <div
      className="cp-backdrop cp-backdrop-nav"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <aside
        className="cp-sidebar cp-sidebar-open"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Workspace navigation"
      >
        <button
          type="button"
          className="cp-icon-btn cp-close"
          onClick={close}
          aria-label="Close menu"
        >
          <Icon name="close" />
        </button>
        {children}
      </aside>
    </div>
  );
}

function AccountMenu({ name, email, go, logout }) {
  const ref = useRef(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const away = (e) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (e.key === 'Escape') {
        menu.open = false;
        menu.querySelector('summary').focus();
      } else if (e.type === 'pointerdown' && !menu.contains(e.target)) menu.open = false;
    };
    document.addEventListener('keydown', away);
    document.addEventListener('pointerdown', away);
    return () => {
      document.removeEventListener('keydown', away);
      document.removeEventListener('pointerdown', away);
    };
  }, []);
  const choose = (fn) => () => {
    ref.current.open = false;
    fn();
  };
  return (
    <details className="cp-account" ref={ref}>
      <summary aria-label={`Account menu for ${name}`}>
        <Avatar name={name} />
        <Icon name="chevron" size={16} />
      </summary>
      <div>
        <strong>{name}</strong>
        <small>{email}</small>
        <button type="button" onClick={choose(() => go('/dashboard/settings'))}>
          Settings
        </button>
        <button type="button" aria-expanded={help} onClick={() => setHelp((v) => !v)}>
          <Icon name="keyboard" size={16} /> Keyboard shortcuts
        </button>
        {help && (
          <dl className="cp-shortcuts">
            <dt>/</dt>
            <dd>Search on a list page</dd>
            <dt>↑ ↓</dt>
            <dd>Move between table rows</dd>
            <dt>Enter</dt>
            <dd>Open the focused row</dd>
            <dt>Esc</dt>
            <dd>Close a drawer, menu or dialog</dd>
          </dl>
        )}
        <button type="button" onClick={choose(logout)}>
          Sign out
        </button>
      </div>
    </details>
  );
}

export default function CompanyShell({ name, email, path, go, logout, nav, approved, children }) {
  const [collapsed, setCollapsed] = usePref('sidebar', 'open'),
    [density, setDensity] = usePref('density', 'comfortable'),
    [drawer, setDrawer] = useState(false);
  const unread = useResource('/company/notifications/unread-count');
  const count = unread.data?.count || 0;
  useEffect(() => {
    setDrawer(false);
    unread.refresh();
  }, [path]);
  useEffect(() => {
    window.addEventListener('osf-notifications-changed', unread.refresh);
    return () => window.removeEventListener('osf-notifications-changed', unread.refresh);
  }, []);
  const active = nav
    .filter((n) => path === n.path || path.startsWith(`${n.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const rail = collapsed === 'rail';
  const links = (
    <>
      <div className="cp-brand">
        <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
      </div>
      <p className="cp-caption">COMPANY WORKSPACE</p>
      <nav aria-label="company navigation">
        {nav.map((n) => (
          <a
            key={n.path}
            href={n.path}
            title={n.title}
            aria-current={active?.path === n.path ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              go(n.path);
            }}
          >
            <Icon name={n.icon} />
            <span>{n.title}</span>
          </a>
        ))}
      </nav>
      <div className="cp-sidebar-user">
        <Avatar name={name} />
        <span>
          <strong>{name}</strong>
          <small>{email}</small>
        </span>
        <button type="button" onClick={logout}>
          Sign out
        </button>
      </div>
    </>
  );
  return (
    <div className={`company-portal ${rail ? 'cp-rail' : ''}`} data-density={density}>
      <StatesHost shell />
      <a className="cp-skip" href="#workspace-main">
        Skip to content
      </a>
      <aside className="cp-sidebar">{links}</aside>
      {drawer && <MobileNav close={() => setDrawer(false)}>{links}</MobileNav>}
      <div className="cp-main">
        <header className="cp-topbar">
          <button
            type="button"
            className="cp-icon-btn cp-only-narrow"
            onClick={() => setDrawer(true)}
            aria-label="Open navigation"
          >
            <Icon name="menu" />
          </button>
          <button
            type="button"
            className="cp-icon-btn cp-only-wide"
            onClick={() => setCollapsed(rail ? 'open' : 'rail')}
            aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-pressed={rail}
          >
            <Icon name="menu" />
          </button>
          <p className="cp-crumb">
            <span>Company /</span> <strong>{active?.title || 'Workspace'}</strong>
          </p>
          <div className="cp-seg" role="group" aria-label="Row density">
            {['comfortable', 'compact'].map((v) => (
              <button
                type="button"
                key={v}
                aria-pressed={density === v}
                onClick={() => setDensity(v)}
              >
                {v === 'comfortable' ? 'Comfortable' : 'Compact'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`cp-bell ${count ? 'cp-bell-unread' : ''}`}
            onClick={() => go('/dashboard/notifications')}
            aria-label={`Notifications, ${count} unread`}
          >
            <Icon name="bell" size={20} />
            {count > 0 && <b>{count > 99 ? '99+' : count}</b>}
          </button>
          <AccountMenu name={name} email={email} go={go} logout={logout} />
        </header>
        {!approved && (
          <div className="cp-gate-strip" role="status">
            <Icon name="triangle" size={18} />
            <span>
              Your company is not approved yet. Challenges and applicants open after approval.
            </span>
            <a
              href="/dashboard/approval"
              onClick={(e) => {
                e.preventDefault();
                go('/dashboard/approval');
              }}
            >
              View status
            </a>
          </div>
        )}
        <main id="workspace-main" className="cp-content ws-content" tabIndex={-1} key={path}>
          <RouteErrorBoundary resetKey={path}>{children}</RouteErrorBoundary>
        </main>
      </div>
    </div>
  );
}
