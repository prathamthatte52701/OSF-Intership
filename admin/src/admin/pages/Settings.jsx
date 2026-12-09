import React, { useEffect, useState } from 'react';
import { useResource, mutate, formatDate } from '@osf/client/workspace/api.js';
import { Field, useAction } from '@osf/client/workspace/UI.jsx';
import { clearLocalSession } from '@osf/client/ui/states/http.js';
import {
  Card,
  ConfirmDialog,
  DataTable,
  PageHeader,
  Region,
  SeverityBadge,
  Toast,
} from '../ui/kit.jsx';

const SOON = 15 * 60000;

export default function Settings({ go, name, email }) {
  const action = useAction(),
    sessions = useResource('/admin/auth/sessions'),settings=useResource('/admin/settings');
  const [current, setCurrent] = useState(''),
    [password, setPassword] = useState(''),
    [confirmation, setConfirmation] = useState(''),
    [confirm, setConfirm] = useState(null),[twoFactorCode,setTwoFactorCode]=useState(''),[twoFactorTarget,setTwoFactorTarget]=useState(null);
  const requestTwoFactor=enabled=>action.run(async()=>{await mutate('/admin/auth/two-factor/request',{enabled});setTwoFactorTarget(enabled);setTwoFactorCode('');},'Confirmation code sent to your email.');
  const confirmTwoFactor=()=>action.run(async()=>{await mutate('/admin/auth/two-factor/confirm',{code:twoFactorCode});setTwoFactorTarget(null);setTwoFactorCode('');settings.refresh();},'Two-factor setting updated.');
  useEffect(() => {
    const clear = e => { if (e.detail.role === 'admin') { setCurrent(''); setPassword(''); setConfirmation(''); } };
    const restored = () => sessions.refresh();
    window.addEventListener('osf:session-expired', clear);
    window.addEventListener('osf:session-restored', restored);
    return () => { window.removeEventListener('osf:session-expired', clear); window.removeEventListener('osf:session-restored', restored); };
  }, []);
  const sessionBadge = (s) =>
    s.current ? (
      <SeverityBadge level="success" text="This device" />
    ) : Date.parse(s.expiresAt) - Date.now() < SOON ? (
      <SeverityBadge level="partial" text="Expiring soon" />
    ) : (
      <SeverityBadge level="info" text="Other session" />
    );
  const run = () =>
    action.run(async () => {
      if (confirm === 'all') {
        await mutate('/admin/auth/logout-all');
        return go('/admin/login');
      }
      await mutate(`/admin/auth/sessions/${confirm.id}`, undefined, 'DELETE');
      setConfirm(null);
      if (confirm.current) clearLocalSession('admin');
      else sessions.refresh();
    }, 'Session revoked.');
  return (
    <>
      <PageHeader
        title="Settings & sessions"
        description="Keep your account secure and manage access."
        icon="gear"
        accent="#4a6358"
      />
      <Toast error={action.error} message={action.message} />
      <div className="ap-two">
        <Card title="Account">
          <dl className="ap-facts">
            <div>
              <dt>Name</dt>
              <dd>{name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{email}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>Admin</dd>
            </div>
          </dl>
        </Card>
        <Card title="Change password">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (password !== confirmation) return;
              await action.run(async () => {
                await mutate('/admin/auth/change-password', {
                  currentPassword: current,
                  newPassword: password,
                  confirmation,
                });
                setCurrent('');
                setPassword('');
                setConfirmation('');
                go('/admin/login');
              }, 'Password changed. Previous sessions were revoked.');
            }}
          >
            <Field
              label="Current password"
              required
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
            <Field
              label="New password"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint="12+ characters with uppercase, lowercase, a number and symbol."
            />
            <Field
              label="Confirm new password"
              type="password"
              required
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              error={confirmation && password !== confirmation ? 'Passwords do not match.' : ''}
            />
            <button
              type="submit"
              className="ap-btn ap-btn-primary"
              disabled={action.busy || password !== confirmation}
            >
              Update password
            </button>
          </form>
        </Card>
      </div>
      <Card title="Two-factor login"><Region state={settings}>{d=><><p>Email verification codes are {d.twoFactorEnabled?'enabled':'disabled'} for administrator sign-in.</p>{twoFactorTarget===null?<button type="button" className="ap-btn ap-btn-outline" onClick={()=>requestTwoFactor(!d.twoFactorEnabled)}>{d.twoFactorEnabled?'Turn off':'Turn on'} two-factor login</button>:<><p>Enter the six-digit code sent to {email} to confirm turning {twoFactorTarget?'on':'off'} two-factor login.</p><Field label="Email code" inputMode="numeric" value={twoFactorCode} onChange={e=>setTwoFactorCode(e.target.value.replace(/\D/g,'').slice(0,6))}/><button type="button" className="ap-btn ap-btn-primary" disabled={action.busy||twoFactorCode.length!==6} onClick={confirmTwoFactor}>Confirm code</button><button type="button" className="ap-btn ap-btn-outline" onClick={()=>setTwoFactorTarget(null)}>Cancel</button></>}</>}</Region></Card>
      <Card
        title="Signed-in devices"
        action={
          <button type="button" className="ap-btn ap-btn-outline" onClick={() => setConfirm('all')}>
            Sign out all devices
          </button>
        }
      >
        <p>
          Normal sessions last up to 4 hours. Sign out from every device if you suspect someone else
          has access.
        </p>
        <Region state={sessions}>
          {(d) => (
            <DataTable
              label="Signed-in devices"
              rowKey="id"
              rows={d.sessions}
              columns={[
                { title: 'Session', cell: sessionBadge },
                { title: 'Device', cell: (s) => s.userAgent || 'Device details unavailable' },
                {
                  title: 'Signed in',
                  cell: (s) => (s.createdAt ? formatDate(s.createdAt) : 'Not recorded'),
                },
                { title: 'Expires', cell: (s) => formatDate(s.expiresAt) },
                {
                  title: 'Action',
                  cell: (s) => (
                    <button
                      type="button"
                      className="ap-btn ap-btn-outline"
                      disabled={action.busy}
                      onClick={() => setConfirm(s)}
                    >
                      Revoke
                    </button>
                  ),
                },
              ]}
            />
          )}
        </Region>
      </Card>
      {confirm && (
        <ConfirmDialog
          title={confirm === 'all' ? 'Sign out all devices?' : 'Revoke this session?'}
          busy={action.busy}
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={run}
        >
          <p>
            {confirm === 'all' || confirm.current
              ? 'This includes the current session. You will need to sign in again.'
              : 'That device is signed out immediately.'}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
