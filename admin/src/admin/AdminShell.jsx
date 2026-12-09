import React, { useEffect, useRef, useState } from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { useDialog } from '@osf/client/ui/useDialog.js';
import { Avatar, Icon } from './ui/kit.jsx';
import { RouteErrorBoundary, StatesHost } from '@osf/client/ui/states/index.js';
import './admin.css';

export const NAV = [
  {
    group: 'Monitor',
    items: [
      { title: 'Overview', path: '/admin', icon: 'grid' },
      { title: 'Challenge monitor', path: '/admin/challenges', icon: 'flag' },
      { title: 'Applications', path: '/admin/applications', icon: 'file' },
      { title: 'OSF evaluation', path: '/admin/evaluations', icon: 'check' },
      { title: 'Audit trail', path: '/admin/audit', icon: 'list' },
    ],
  },
  {
    group: 'Review',
    items: [
      { title: 'Company reviews', path: '/admin/companies', icon: 'building' },
      { title: 'Company evaluation', path: '/admin/company-evaluation', icon: 'check' },
      { title: 'Students', path: '/admin/students', icon: 'users' },
      { title: 'Private requests', path: '/admin/privacy', icon: 'lock' },
      { title: 'Users and rubrics', path: '/admin/users-rubrics', icon: 'users' },
    ],
  },
  {
    group: 'Account',
    items: [
      { title: 'Notifications', path: '/admin/notifications', icon: 'bell' },
      { title: 'Settings & sessions', path: '/admin/settings', icon: 'gear' },
    ],
  },
];

function MobileNav({ close, children }) {
  const ref = useDialog({ onCancel: close, initialFocus: 'button' });
  return (
    <div className="ap-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside
        className="ap-sidebar ap-sidebar-open"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Workspace navigation"
      >
        <button
          type="button"
          className="ap-icon-btn ap-close"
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
  useEffect(() => {
    const close = (e) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (e.key === 'Escape') {
        menu.open = false;
        menu.querySelector('summary').focus();
      } else if (e.type === 'pointerdown' && !menu.contains(e.target)) menu.open = false;
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, []);
  const choose = (action) => () => {
    ref.current.open = false;
    action();
  };
  return (
    <details className="ap-menu" ref={ref}>
      <summary aria-label={`Account menu for ${name}`}>
        <Avatar name={name} />
        <Icon name="chevron" size={16} />
      </summary>
      <div>
        <strong>{name}</strong>
        <small>{email}</small>
        <small>Role: Admin</small>
        <button type="button" onClick={choose(() => go('/admin/settings'))}>
          Settings &amp; sessions
        </button>
        <button type="button" onClick={choose(logout)}>
          Sign out
        </button>
      </div>
    </details>
  );
}

export default function AdminShell({ name, email, path, go, logout, children, role }) {
  const [collapsed, setCollapsed] = useState(false),
    [drawer, setDrawer] = useState(false);
  const unread = useResource('/admin/notifications/unread-count');
  const count = unread.data?.count || 0;
  useEffect(() => {
    setDrawer(false);
    unread.refresh();
  }, [path]);
  useEffect(() => {
    window.addEventListener('osf-notifications-changed', unread.refresh);
    return () => window.removeEventListener('osf-notifications-changed', unread.refresh);
  }, []);
  const active = NAV.flatMap((g) => g.items)
    .filter((n) => path === n.path || path.startsWith(`${n.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const visibleNav=NAV.map(group=>({...group,items:group.items.filter(item=>(item.path!=='/admin/company-evaluation'||['OSF_ADMIN','SUPER_ADMIN'].includes(role))&&(item.path!=='/admin/users-rubrics'||role==='SUPER_ADMIN'))}));
  const links = (
    <>
      <div className="ap-brand">
        <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
        <span>Admin</span>
      </div>
      <nav aria-label="admin navigation">
        {visibleNav.map((g) => (
          <div key={g.group}>
            <p>{g.group}</p>
            {g.items.map((n) => (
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
          </div>
        ))}
      </nav>
      <div className="ap-sidebar-user">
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
    <div className={`admin-portal ${collapsed ? 'ap-collapsed' : ''}`}>
      <StatesHost shell />
      <a className="ap-skip" href="#workspace-main">
        Skip to content
      </a>
      <aside className="ap-sidebar">{links}</aside>
      {drawer && <MobileNav close={() => setDrawer(false)}>{links}</MobileNav>}
      <div className="ap-main">
        <header className="ap-topbar">
          <button
            type="button"
            className="ap-icon-btn ap-only-narrow"
            onClick={() => setDrawer(true)}
            aria-label="Open navigation"
          >
            <Icon name="menu" />
          </button>
          <button
            type="button"
            className="ap-icon-btn ap-only-wide"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Icon name="menu" />
          </button>
          <p className="ap-crumb">
            <span>Admin /</span> <strong>{active?.title || 'Page'}</strong>
          </p>
          <button
            type="button"
            className={`ap-bell ${count ? 'ap-bell-unread' : ''}`}
            onClick={() => go('/admin/notifications')}
            aria-label={`Notifications, ${count} unread`}
          >
            <Icon name="bell" size={20} />
            {count > 0 && <b>{count > 99 ? '99+' : count}</b>}
          </button>
          <AccountMenu name={name} email={email} go={go} logout={logout} />
        </header>
        <main id="workspace-main" className="ap-content ws-content" tabIndex={-1} key={path}>
          <RouteErrorBoundary resetKey={path}>{children}</RouteErrorBoundary>
        </main>
      </div>
    </div>
  );
}
