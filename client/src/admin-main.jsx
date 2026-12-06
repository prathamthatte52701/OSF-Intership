import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import AdminWorkspace from './workspace/AdminWorkspace.jsx';
import { StatesProvider } from './ui/states/index.js';
import './styles.css';
import './ui/buttons.css';
import './ui/portal.css';
import './motion.css';
import './workspace/workspace.css';

function adminPath(path) {
  return path === '/admin' || path.startsWith('/admin/') ? path : '/admin/login';
}
function AdminApp() {
  const [path, setPath] = useState(() => adminPath(location.pathname));
  useEffect(() => {
    const sync = () => {
      const next = adminPath(location.pathname);
      if (next !== location.pathname) history.replaceState(null, '', next);
      setPath(next);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const go = (target) => {
    const next = adminPath(target);
    history.pushState(null, '', next);
    setPath(next);
    window.scrollTo(0, 0);
  };
  return <AdminWorkspace path={path} go={go} />;
}

createRoot(document.getElementById('root')).render(
  <StatesProvider>
    <AdminApp />
  </StatesProvider>,
);
