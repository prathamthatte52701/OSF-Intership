import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import SupportWorkspace from './SupportWorkspace.jsx';
import { StatesProvider } from '@osf/client/ui/states/index.js';
import '@osf/client/styles.css';
import '@osf/client/buttons.css';
import '@osf/client/portal.css';
import '@osf/client/motion.css';
import '@osf/client/workspace.css';

// Every address of this origin belongs to the panel; anything else is the sign-in page.
function supportPath(path) {
  return path === '/support' || path.startsWith('/support/') ? path : '/support/login';
}
function SupportApp() {
  const [path, setPath] = useState(() => supportPath(location.pathname + location.search));
  useEffect(() => {
    const sync = () => {
      const next = supportPath(location.pathname + location.search);
      if (next !== location.pathname + location.search) history.replaceState(null, '', next);
      setPath(next);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const go = (target) => {
    const next = supportPath(target);
    history.pushState(null, '', next);
    setPath(next);
    window.scrollTo(0, 0);
  };
  return <SupportWorkspace path={path} go={go} />;
}

createRoot(document.getElementById('root')).render(
  <StatesProvider>
    <SupportApp />
  </StatesProvider>,
);
