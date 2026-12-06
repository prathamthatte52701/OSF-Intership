import React, { useState } from 'react';
import { mutate, formatDate, label } from '../../workspace/api.js';
import { Field, useAction } from '../../workspace/UI.jsx';
import { EmptyState, Icon, PageStrip, Region, StatusPill, Toast } from '../ui/kit.jsx';

const MEANING = {
  PENDING_APPROVAL: 'Your application is in the queue. An OSF reviewer will look at it soon.',
  UNDER_REVIEW: 'A reviewer is checking your company details right now.',
  MORE_INFORMATION_REQUIRED: 'The reviewer needs a correction or more detail before approving.',
  REJECTED: 'The application was not approved this time. You can correct it and apply again.',
  SUSPENDED:
    'Company operations are paused. Existing participant work is preserved. An administrator must reinstate your company and authorize challenge resumption.',
  APPROVED: 'Your company is approved. Your workspace is open.',
};

export default function ApprovalGate({ state, go }) {
  const action = useAction();
  const [reason, setReason] = useState('');
  return (
    <div className="cp-gate">
      <PageStrip
        title="Your company application"
        description="Email verification and company approval are separate steps. Your workspace opens after approval."
        accent="#e58a1f"
        action={
          <button type="button" className="cp-btn cp-btn-secondary" onClick={state.refresh}>
            Refresh status
          </button>
        }
      />
      <Toast error={action.error} message={action.message} clear={action.clear} />
      <Region state={state}>
        {(d) => (
          <>
            <section className="cp-card">
              <p className="cp-actions">
                <StatusPill kind="approval" value={d.approvalStatus} />
              </p>
              <h2>
                {d.approvalStatus === 'APPROVED'
                  ? 'Your workspace is ready'
                  : 'A thoughtful start. A trusted platform.'}
              </h2>
              <p>
                {MEANING[d.approvalStatus] ||
                  'Our team will review your verified company information.'}
              </p>
              {d.reason && (
                <p>
                  <strong>Reviewer note:</strong> {d.reason}
                </p>
              )}
              {d.approvalStatus === 'APPROVED' && (
                <button
                  type="button"
                  className="cp-btn cp-btn-primary"
                  onClick={() => go('/dashboard')}
                >
                  Open overview
                </button>
              )}
            </section>
            {d.approvalStatus !== 'APPROVED' && (
              <section className="cp-card">
                <h2>What happens next</h2>
                <ol className="cp-steps">
                  <li>Our team reviews your verified company information.</li>
                  <li>You receive a notification when the decision is made.</li>
                  <li>After approval, you can publish challenges and review applicants.</li>
                </ol>
                <h2>While you wait</h2>
                <p>Keep your profile accurate; reviewers read it.</p>
                <div className="cp-actions">
                  <button
                    type="button"
                    className="cp-btn cp-btn-secondary"
                    onClick={() => go('/dashboard/company')}
                  >
                    Review company details
                  </button>
                  <button
                    type="button"
                    className="cp-btn cp-btn-quiet"
                    onClick={() => go('/dashboard/notifications')}
                  >
                    Notifications
                  </button>
                </div>
              </section>
            )}
            {['MORE_INFORMATION_REQUIRED', 'REJECTED'].includes(d.approvalStatus) && (
              <form
                className="cp-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  action.run(async () => {
                    await mutate('/company/approval/resubmit', {
                      reason,
                      reapply: d.approvalStatus === 'REJECTED',
                    });
                    state.refresh();
                  }, 'Application resubmitted.');
                }}
              >
                <Field label="What did you correct?">
                  <textarea
                    required
                    minLength={2}
                    maxLength={2000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Field>
                <small className="cp-hint">{reason.length} / 2000</small>
                {d.approvalStatus === 'REJECTED' && (
                  <p className="cp-hint">
                    Reapplication is available after 24 hours, up to three times. Correct the
                    existing application first.
                  </p>
                )}
                <button type="submit" className="cp-btn cp-btn-primary" disabled={action.busy}>
                  Resubmit application
                </button>
              </form>
            )}
            <section className="cp-card">
              <h2>Review history</h2>
              {d.history.length ? (
                <ul className="cp-timeline">
                  {d.history.map((h) => (
                    <li key={h._id}>
                      <strong>
                        {label(h.previous_status)} → {label(h.new_status)}
                      </strong>
                      <p>{h.reason}</p>
                      <small>{formatDate(h.created_at)}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="Review has not started yet">
                  We will keep you updated in notifications.
                </EmptyState>
              )}
            </section>
          </>
        )}
      </Region>
    </div>
  );
}
