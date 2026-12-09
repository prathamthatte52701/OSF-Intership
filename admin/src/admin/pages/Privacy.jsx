import React, { useState } from 'react';
import { useResource, mutate, formatDate, label } from '@osf/client/workspace/api.js';
import { useAction } from '@osf/client/workspace/UI.jsx';
import { FormField } from '@osf/client/ui/states/index.js';
import {
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Region,
  StatusPill,
  Toast,
} from '../ui/kit.jsx';

const fieldName = (f) => label(f.replace(/([A-Z])/g, ' $1'));

export default function Privacy() {
  const state = useResource('/admin/private-data-requests'),
    action = useAction();
  const [confirm, setConfirm] = useState(null),
    [reason, setReason] = useState(''),
    [tried, setTried] = useState(false);
  async function perform(path, body) {
    await action.run(async () => {
      await mutate(path, body);
      state.refresh();
    }, 'Request updated.');
    setConfirm(null);
  }
  const open = (config) => {
    setReason('');
    setTried(false);
    setConfirm(config);
  };
  return (
    <>
      <PageHeader
        title="Private information requests"
        description="Hiring selection comes first. Explicit student consent is required before any release."
        icon="lock"
        accent="#6b4fa3"
      />
      <Toast error={action.error} message={action.message} />
      <Region state={state}>
        {(d) =>
          d.requests.length ? (
            d.requests.map((p) => (
              <Card
                key={p.id}
                title={p.companyName}
                action={<StatusPill kind="request" value={p.status} />}
              >
                <p>{p.reason}</p>
                <dl className="ap-facts">
                  <div>
                    <dt>Student</dt>
                    <dd>{p.studentId}</dd>
                  </div>
                  <div>
                    <dt>Requested</dt>
                    <dd>{formatDate(p.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>Fields</dt>
                    <dd>{p.fields.map(fieldName).join(', ')}</dd>
                  </div>
                </dl>
                <details>
                  <summary>Request history</summary>
                  <ul className="ap-list">
                    {p.history.map((h, i) => (
                      <li key={i}>
                        <span className="ap-grow">
                          {label(h.status)} {h.reason}
                        </span>
                        <small>
                          {label(h.actor_role)} · {formatDate(h.at)}
                        </small>
                      </li>
                    ))}
                  </ul>
                </details>
                <div className="ap-actions ap-end">
                  {p.status === 'PENDING_ADMIN' && (
                    <button
                      type="button"
                      className="ap-btn ap-btn-primary"
                      disabled={action.busy}
                      onClick={() =>
                        perform(`/admin/private-data-requests/${p.id}/request-consent`)
                      }
                    >
                      Ask student for consent
                    </button>
                  )}
                  {p.status === 'CONSENTED' && (
                    <button
                      type="button"
                      className="ap-btn ap-btn-primary"
                      onClick={() =>
                        open({
                          title: 'Release consented information?',
                          path: `/admin/private-data-requests/${p.id}/approve`,
                          text: `Release only ${p.fields.join(', ')} to ${p.companyName}. The company and the student are notified.`,
                        })
                      }
                    >
                      Approve release
                    </button>
                  )}
                  {['PENDING_ADMIN', 'AWAITING_STUDENT', 'CONSENTED'].includes(p.status) && (
                    <button
                      type="button"
                      className="ap-btn ap-btn-outline"
                      onClick={() =>
                        open({
                          title: 'Decline this request?',
                          path: `/admin/private-data-requests/${p.id}/deny`,
                          reason: true,
                          text: 'Give a reason visible to the company and student, who are both notified. Do not include confidential administrative notes.',
                        })
                      }
                    >
                      Decline request
                    </button>
                  )}
                </div>
              </Card>
            ))
          ) : (
            <Card>
              <EmptyState title="No private-data requests">
                Only selected hiring candidates can receive a request.
              </EmptyState>
            </Card>
          )
        }
      </Region>
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          busy={action.busy}
          danger={confirm.reason}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setTried(true);
            if (!confirm.reason || reason.trim().length >= 2)
              perform(confirm.path, confirm.reason ? { reason } : undefined);
          }}
        >
          <p>{confirm.text}</p>
          {confirm.reason && (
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
                  : undefined
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
