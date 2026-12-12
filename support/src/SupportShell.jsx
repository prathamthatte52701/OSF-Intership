import React, { useState } from 'react';
import { Avatar, Drawer, Icon } from '@osf/admin/src/admin/ui/kit.jsx';
import { RouteErrorBoundary, StatesHost } from '@osf/client/ui/states/index.js';
import './support.css';
import { NAV, activeSection } from './navigation.js';

export default function SupportShell({ name, email, path, go, logout, busy, children }) {
  const [drawer, setDrawer] = useState(false);
  const clean = path.split('?')[0];
  const active = activeSection(clean);
  const open = (target) => (event) => { event.preventDefault(); setDrawer(false); go(target); };
  const links = (
    <nav aria-label="support navigation">
      {NAV.map((n) => (
        <a key={n.path} href={n.path} aria-current={active?.path === n.path ? 'page' : undefined} onClick={open(n.path)}>
          <Icon name={n.icon} />
          <span>{n.title}</span>
        </a>
      ))}
    </nav>
  );
  return (
    <div className="support-portal">
      <StatesHost shell />
      <a className="ap-skip" href="#workspace-main">Skip to content</a>
      <aside className="ap-sidebar">
        <div className="ap-brand">
          <img src="/landing/osf-brand.png" alt="Our Startup Freelancer" />
          <span>Support</span>
        </div>
        {links}
        <p className="ap-sidebar-note">Read-only investigation workspace. Record views are logged.</p>
      </aside>
      {drawer && <Drawer title="Navigation" onClose={() => setDrawer(false)}>{links}</Drawer>}
      <div className="ap-main">
        <header className="ap-topbar">
          <button type="button" className="ap-icon-btn ap-only-narrow" onClick={() => setDrawer(true)} aria-label="Open navigation">
            <Icon name="menu" />
          </button>
          <p className="ap-crumb">
            <span>Support /</span> <strong>{active?.title || 'Record'}</strong>
          </p>
          <span className="sp-readonly-tag">Read-only</span>
          <Avatar name={name} />
          <span><small>{email}</small></span>
          <button type="button" className="ap-btn ap-btn-outline" onClick={logout} disabled={busy}>Sign out</button>
        </header>
        <main id="workspace-main" className="ap-content ws-content" tabIndex={-1} key={path}>
          <RouteErrorBoundary resetKey={path}>{children}</RouteErrorBoundary>
        </main>
      </div>
    </div>
  );
}
