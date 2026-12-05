import React, { useEffect, useState } from 'react';
import { useResource } from './api.js';
import { useDialog } from '../ui/useDialog.js';
import './workspace.css';
function MobileNav({ close, children }) {
  const ref = useDialog({ onCancel: close, initialFocus: 'button' });
  return (
    <div className="ws-drawer-backdrop">
      <aside
        ref={ref}
        className="ws-mobile-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Workspace navigation"
      >
        <button className="ws-button ws-button-secondary" onClick={close}>
          Close menu
        </button>
        {children}
      </aside>
    </div>
  );
}
export default function Shell({ role, name, email, path, go, logout, nav, children }) {
  const [collapsed, setCollapsed] = useState(false),
    [drawer, setDrawer] = useState(false);
  const unread = useResource(`/${role}/notifications/unread-count`);
  useEffect(() => {
    setDrawer(false);
    unread.refresh();
  }, [path]);
  useEffect(() => {
    const refresh = () => unread.refresh();
    window.addEventListener('osf-notifications-changed', refresh);
    return () => window.removeEventListener('osf-notifications-changed', refresh);
  }, []);
  const active = nav
    .filter((n) => path === n.path || path.startsWith(`${n.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const links = (
    <>
      <a
        className="ws-brand"
        href="/"
        onClick={(e) => {
          e.preventDefault();
          go('/');
        }}
      >
        <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
      </a>
      <span className="ws-nav-caption">{role} workspace</span>
      <nav aria-label={`${role} navigation`}>
        {nav.map((n, i) => (
          <a
            title={n.title}
            href={n.path}
            aria-current={active?.path === n.path ? 'page' : undefined}
            key={n.path}
            onClick={(e) => {
              e.preventDefault();
              go(n.path);
            }}
          >
            <span className="ws-nav-icon" aria-hidden="true">
              {n.icon || ['◈', '▤', '◎', '◇', '▥', '⚙'][i % 6]}
            </span>
            <span className="ws-nav-label">{n.title}</span>
          </a>
        ))}
      </nav>
      <div className="ws-sidebar-bottom">
        <span className="ws-account-avatar">
          {(name || email || role).slice(0, 1).toUpperCase()}
        </span>
        <div className="ws-account-name">
          <strong>{name || labelRole(role)}</strong>
          <small>{email}</small>
        </div>
        <button className="ws-signout" onClick={logout}>
          Sign out
        </button>
      </div>
    </>
  );
  const prefix = role === 'company' ? '/dashboard' : `/${role}`;
  return (
    <div className={`workspace ws-role-${role} ${collapsed ? 'ws-collapsed' : ''}`}>
      <a className="ws-skip" href="#workspace-main">
        Skip to content
      </a>
      <aside className="ws-sidebar">{links}</aside>
      {drawer && <MobileNav close={() => setDrawer(false)}>{links}</MobileNav>}
      <div className="ws-main">
        <header className="ws-topbar">
          <div className="ws-top-left">
            <button
              className="ws-menu-button"
              onClick={() => setDrawer(true)}
              aria-label="Open navigation"
            >
              ☰
            </button>
            <button
              className="ws-collapse-button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              ☰
            </button>
            <span>
              {labelRole(role)} <span className="ws-top-slash">/</span>{' '}
              <strong>{active?.title || 'Workspace'}</strong>
            </span>
          </div>
          <div className="ws-top-actions">
            <button
              className="ws-notification-button"
              onClick={() => go(`${prefix}/notifications`)}
              aria-label={`Notifications, ${unread.data?.count || 0} unread`}
            >
              <span aria-hidden="true">♧</span>
              <span className="ws-notification-count">{unread.data?.count || 0}</span>
            </button>
            <details className="ws-account-menu">
              <summary>
                <span className="ws-mini-avatar">
                  {(name || email || role).slice(0, 1).toUpperCase()}
                </span>
                <span className="ws-account-short">{name || 'Account'}</span>
              </summary>
              <div>
                <button onClick={() => go(`${prefix}/settings`)}>Account settings</button>
                <button onClick={logout}>Sign out</button>
              </div>
            </details>
          </div>
        </header>
        <main id="workspace-main" className="ws-content" tabIndex={-1}>
          {children}
        </main>
        <footer className="ws-footer">
          <span>© {new Date().getFullYear()} Our Startup Freelancer</span>
          <span>Your next chapter starts with what you build.</span>
        </footer>
      </div>
    </div>
  );
}
const labelRole = (role) => role.charAt(0).toUpperCase() + role.slice(1);
