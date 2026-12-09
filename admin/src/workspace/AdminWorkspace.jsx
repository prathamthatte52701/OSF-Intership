import React, { useEffect } from 'react';
import AdminShell from '../admin/AdminShell.jsx';
import { StatesHost } from '@osf/client/ui/states/index.js';
import AdminLogin from '../admin/AdminLogin.jsx';
import Overview from '../admin/pages/Overview.jsx';
import { CompanyQueue, CompanyReview } from '../admin/pages/Companies.jsx';
import Students from '../admin/pages/Students.jsx';
import Challenges from '../admin/pages/Challenges.jsx';
import Applications, { AdminApplicationDetail } from '../admin/pages/Applications.jsx';
import Privacy from '../admin/pages/Privacy.jsx';
import Evaluations, { EvaluationDetail, ShortlistPage } from '../admin/pages/Evaluations.jsx';
import Audit from '../admin/pages/Audit.jsx';
import Notifications from '../admin/pages/Notifications.jsx';
import Settings from '../admin/pages/Settings.jsx';
import CompanyEvaluation from '../admin/pages/CompanyEvaluation.jsx';
import UsersAndRubrics from '../admin/pages/UsersAndRubrics.jsx';
import { EmptyState, Toast } from '../admin/ui/kit.jsx';
import { useResource, mutate } from '@osf/client/workspace/api.js';
import { Resource, useAction } from '@osf/client/workspace/UI.jsx';
import { hasEstablishedSession } from '@osf/client/ui/states/http.js';
export default function AdminWorkspace({ path, go }) {
  const session = useResource('/admin/auth/session'),
    action = useAction(),
    clean = path.split('?')[0];
  useEffect(() => {
    if (session.error?.status === 401 && !hasEstablishedSession('admin') && clean !== '/admin/login') go('/admin/login');
    if (session.data?.authenticated && clean === '/admin/login') go('/admin');
  }, [session.data, session.error, clean]);
  useEffect(() => {
    const refresh = () => session.refresh();
    window.addEventListener('osf:session-restored', refresh);
    return () => window.removeEventListener('osf:session-restored', refresh);
  }, []);
  if (clean === '/admin/login')
    return (
      <>
        <AdminLogin
          go={go}
          onLogin={async () => {
            session.refresh();
            go('/admin');
          }}
        />
        <StatesHost className="osf-host-reset" />
      </>
    );
  if (!session.data)
    return (
      <div className="auth-v2">
        <main className="auth-v2-card narrow">
          <Resource state={session}>{() => null}</Resource>
        </main>
      </div>
    );
  const name = session.data.name || 'OSF Admin';
  let page;
  if (clean === '/admin') page = <Overview go={go} />;
  else if (clean === '/admin/companies') page = <CompanyQueue go={go} />;
  else if (clean === '/admin/company-evaluation') page = ['OSF_ADMIN','SUPER_ADMIN'].includes(session.data.role) ? <CompanyEvaluation/> : <EmptyState title="This page is restricted to OSF Admins"/>;
  else if (clean === '/admin/users-rubrics') page = session.data.role === 'SUPER_ADMIN' ? <UsersAndRubrics/> : <EmptyState title="This page is restricted to Super Admins"/>;
  else if (/^\/admin\/companies\/[^/]+$/.test(clean))
    page = <CompanyReview id={clean.split('/')[3]} go={go} />;
  else if (clean === '/admin/students') page = <Students />;
  else if (clean === '/admin/challenges') page = <Challenges />;
  else if (clean === '/admin/applications') page = <Applications go={go} />;
  else if (/^\/admin\/applications\/[^/]+$/.test(clean))
    page = <AdminApplicationDetail id={clean.split('/')[3]} go={go} />;
  else if (clean === '/admin/evaluations') page = <Evaluations go={go} role={session.data.role} />;
  else if (/^\/admin\/evaluations\/[^/]+$/.test(clean))
    page = <EvaluationDetail id={clean.split('/')[3]} go={go} />;
  else if (/^\/admin\/shortlist\/[^/]+$/.test(clean))
    page = <ShortlistPage challengeId={clean.split('/')[3]} go={go} />;
  else if (clean.startsWith('/admin/privacy')) page = <Privacy />;
  else if (clean === '/admin/audit') page = <Audit role={session.data.role} />;
  else if (clean === '/admin/notifications') page = <Notifications go={go} />;
  else if (['/admin/settings', '/admin/sessions'].includes(clean))
    page = <Settings go={go} name={name} email={session.data.email} />;
  else
    page = (
      <EmptyState title="Page not found">
        <button type="button" className="ap-btn ap-btn-primary" onClick={() => go('/admin')}>
          Back to overview
        </button>
      </EmptyState>
    );
  return (
    <AdminShell
      name={name}
      email={session.data.email}
      path={clean}
      role={session.data.role}
      go={go}
      logout={() =>
        action.run(async () => {
          await mutate('/admin/auth/logout');
          session.setData(null);
          go('/admin/login');
        }, 'Signed out.')
      }
    >
      <Toast error={action.error} />
      {page}
    </AdminShell>
  );
}
