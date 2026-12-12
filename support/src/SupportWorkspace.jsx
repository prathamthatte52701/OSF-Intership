import React, { useEffect } from 'react';
import SupportShell from './SupportShell.jsx';
import SupportLogin from './SupportLogin.jsx';
import { StatesHost } from '@osf/client/ui/states/index.js';
import { EmptyState, Toast } from '@osf/admin/src/admin/ui/kit.jsx';
import { useResource, mutate } from '@osf/client/workspace/api.js';
import { Resource, useAction } from '@osf/client/workspace/UI.jsx';
import { NavContext } from './common.jsx';
import Overview from './pages/Overview.jsx';
import { RequestDetail, RequestList } from './pages/Requests.jsx';
import Search from './pages/Search.jsx';
import Student from './pages/Students.jsx';
import Company from './pages/Companies.jsx';
import Challenge from './pages/Challenges.jsx';
import Submission from './pages/Submissions.jsx';
import Investigation from './pages/Investigation.jsx';

export default function SupportWorkspace({ path, go }) {
  const session = useResource('/support/auth/session'),
    action = useAction(),
    clean = path.split('?')[0];
  useEffect(() => {
    if (session.error?.status === 401 && clean !== '/support/login') go('/support/login');
    if (session.data?.authenticated && clean === '/support/login') go('/support');
  }, [session.data, session.error, clean]);

  if (clean === '/support/login')
    return (
      <>
        <SupportLogin onLogin={async () => { session.refresh(); go('/support'); }} />
        <StatesHost className="osf-host-reset" />
      </>
    );
  if (!session.data)
    return (
      <div className="osf-auth-page support-portal">
        <main className="osf-auth-main" style={{ gridColumn: '1 / -1' }}>
          <div className="osf-auth-card">
            <Resource state={session}>{() => null}</Resource>
          </div>
        </main>
      </div>
    );
  const logout = () => action.run(async () => { await mutate('/support/auth/logout', {}); go('/support/login'); }, '');

  // Addresses are /support/<section>/<id>; the section decides the screen.
  const [, section, id] = clean.split('/').filter(Boolean).map(decodeURIComponent);
  let page = <EmptyState title="This page does not exist" />;
  if (!section) page = <Overview />;
  else if (section === 'requests') page = id ? <RequestDetail id={id} /> : <RequestList />;
  else if (section === 'students' && id) page = <Student id={id} />;
  else if (section === 'companies' && id) page = <Company id={id} />;
  else if (section === 'challenges' && id) page = <Challenge id={id} />;
  else if (section === 'submissions' && id) page = <Submission id={id} />;
  else if (section === 'investigations' && id) page = <Investigation id={id} />;
  else if (section === 'search' && !id) page = <Search key={path} query={new URLSearchParams(path.split('?')[1] || '').get('q') || ''} />;
  return (
    <NavContext.Provider value={go}>
      <SupportShell name={session.data.name || 'Support'} email={session.data.email} path={path} go={go} logout={logout} busy={action.busy}>
        <Toast error={action.error} message={action.message} />
        {page}
      </SupportShell>
    </NavContext.Provider>
  );
}
