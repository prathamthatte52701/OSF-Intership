import React, { useState } from 'react';
import { useResource, mutate, formatDate } from '@osf/client/workspace/api.js';
import { Field, Select, useAction } from '@osf/client/workspace/UI.jsx';
import { FormField, fieldErrors } from '@osf/client/ui/states/index.js';
import {
  Avatar,
  Card,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  PageHeader,
  Region,
  StatusPill,
  Toast,
  usePaged,
  StateNoResults,
} from '../ui/kit.jsx';

export default function Students() {
  const state = useResource('/admin/students'),
    action = useAction();
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [open, setOpen] = useState(null),
    [confirm, setConfirm] = useState(null),
    [reason, setReason] = useState(''),
    [tried, setTried] = useState(false);
  const rows = (state.data?.students || []).filter(
    (s) =>
      String(s.email || '')
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!status || s.account_status === status),
  );
  const paged = usePaged(rows, `${search}|${status}`);
  const verb = (s) => (s.account_status === 'SUSPENDED' ? 'Reinstate' : 'Suspend');
  const ask = (s) => {
    setOpen(null);
    setReason('');
    setTried(false);
    action.clear();
    setConfirm(s);
  };
  const button = (s) => (
    <button type="button" className="ap-btn ap-btn-outline" onClick={() => ask(s)}>
      {verb(s)}
    </button>
  );
  return (
    <>
      <PageHeader
        title="Students"
        description="Manage account access while preserving projects, submissions, and evaluation history."
        icon="users"
        accent="#2f6db5"
      />
      <Toast error={!confirm && action.error} message={action.message} />
      <Card className="ap-card-primary ap-fill">
        <div className="ap-filter-grid">
          <Field label="Search email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select
            label="Account status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[['', 'All statuses'], 'ACTIVE', 'SUSPENDED']}
          />
        </div>
        <Region state={state}>
          {() =>
            rows.length ? (
              <>
                <DataTable
                  label="Student accounts"
                  rowKey="_id"
                  rows={paged.rows}
                  columns={[
                    {
                      title: 'Student account',
                      cell: (s) => (
                        <span className="ap-who">
                          <Avatar name={s.email} />
                          <span>{s.email}</span>
                        </span>
                      ),
                    },
                    {
                      title: 'Status',
                      cell: (s) => <StatusPill kind="student" value={s.account_status} />,
                    },
                    { title: 'Joined', cell: (s) => formatDate(s.created_at) },
                    {
                      title: 'Actions',
                      cell: (s) => (
                        <span className="ap-actions">
                          <button
                            type="button"
                            className="ap-btn ap-btn-quiet"
                            onClick={() => setOpen(s)}
                          >
                            View
                          </button>
                          {button(s)}
                        </span>
                      ),
                    },
                  ]}
                />
                {paged.pager}
              </>
            ) : search || status ? (
              <StateNoResults
                what="student accounts"
                search={search}
                filters={[{ label: 'Status', value: status }]}
                onClearSearch={() => setSearch('')}
                onClearFilters={() => {
                  setSearch('');
                  setStatus('');
                }}
              />
            ) : (
              <EmptyState title="No student accounts yet">
                Accounts appear here once students register.
              </EmptyState>
            )
          }
        </Region>
      </Card>
      {open && (
        <Drawer title="Student account" onClose={() => setOpen(null)}>
          <dl className="ap-facts">
            <div>
              <dt>Email</dt>
              <dd>{open.email}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusPill kind="student" value={open.account_status} />
              </dd>
            </div>
            <div>
              <dt>Joined</dt>
              <dd>{formatDate(open.created_at)}</dd>
            </div>
          </dl>
          <p className="ap-end ap-actions">{button(open)}</p>
        </Drawer>
      )}
      {confirm && (
        <ConfirmDialog
          title={`${verb(confirm)} this account?`}
          busy={action.busy}
          danger={confirm.account_status !== 'SUSPENDED'}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setTried(true);
            if (reason.trim().length < 2) return;
            return action.run(async () => {
              await mutate(`/admin/students/${confirm._id}/status`, {
                status: confirm.account_status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED',
                reason,
              });
              state.refresh();
              setConfirm(null);
            }, 'Student account updated.');
          }}
        >
          <p>{confirm.email}. Existing work is preserved; active sessions are revoked.</p>
          <FormField
            as="textarea"
            label="Reason"
            required
            min={2}
            max={2000}
            focusOnError
            error={
              tried && reason.trim().length < 2
                ? 'Enter a reason of 2 to 2000 characters.'
                : fieldErrors(action.error, ['reason']).mine.reason
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {action.error && <p role="alert">{action.error.message}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}
