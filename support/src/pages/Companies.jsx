import React from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { Card, DataTable, EmptyState, PageHeader, Region } from '@osf/admin/src/admin/ui/kit.jsx';
import { Notifications, RECORD_PATHS, SupportLink, row, useGo, when, words, yesNo } from '../common.jsx';

const external = (url) => (url ? <a href={url} target="_blank" rel="noopener noreferrer">{url}</a> : null);

// Doc §3D. A student appears by name only; what a company was released goes through the consent flow, not here.
export default function Company({ id }) {
  const go = useGo(), state = useResource(`/support/companies/${encodeURIComponent(id)}`);
  return (
    <>
      <PageHeader title="Company record" description="Registration, approval, challenges, applicants and access requests, read only." icon="building"
        action={<button type="button" className="ap-btn" onClick={() => history.back()}>Back</button>} />
      <Region state={state} shape="form" rows={8}>
        {({ company: c }) => (
          <>
            <div className="ap-grid-2">
              <Card title="Registration">
                <dl className="ap-dl">
                  {row('Company', <strong>{c.profile.companyName}</strong>)}
                  {row('Company ID', <code>{c.id}</code>)}
                  {row('Registered', when(c.profile.registeredAt))}
                  {row('Email verified', yesNo(c.profile.emailVerified))}
                  {row('Registered email', c.profile.email)}
                  {row('Industry', c.profile.industryOther || c.profile.industry)}
                  {row('Company size', c.profile.companySize)}
                  {row('Description', <span style={{ whiteSpace: 'pre-wrap' }}>{c.profile.description}</span>)}
                  {row('Website', external(c.profile.website))}
                  {row('LinkedIn', external(c.profile.linkedin))}
                  {row('PAN', c.profile.pan)}
                  {row('MSME', c.profile.msme)}
                  {row('Address', [c.profile.address1, c.profile.address2, c.profile.city, c.profile.state, c.profile.postal, c.profile.country].filter(Boolean).join(', '))}
                  {row('Terms accepted', c.profile.policyAcceptance ? `${c.profile.policyAcceptance.termsVersion || '—'} on ${when(c.profile.policyAcceptance.acceptedAt)}` : null)}
                </dl>
              </Card>
              <Card title="Representative">
                <dl className="ap-dl">
                  {row('Name', c.profile.contactName)}
                  {row('Designation', c.profile.designation)}
                  {row('Phone', c.profile.phone)}
                </dl>
              </Card>
            </div>
            <Card title="Approval status">
              <dl className="ap-dl">
                {row('Current status', <strong>{words(c.approval.status)}</strong>)}
                {row('Reason', c.approval.reason || 'None recorded')}
                {row('Last changed', when(c.approval.changedAt))}
              </dl>
              {c.approval.history.length ? (
                <ul className="ap-list">
                  {c.approval.history.map((h, i) => (
                    <li key={`${h.createdAt}-${i}`}><span className="ap-grow">{words(h.previousStatus)} → <strong>{words(h.newStatus)}</strong>{h.reason ? ` — ${h.reason}` : ''}<br /><small className="ap-muted">By {words(h.actorRole)} · {when(h.createdAt)}</small></span></li>
                  ))}
                </ul>
              ) : <p className="ap-muted">No approval changes were recorded.</p>}
            </Card>
            <Card title="Published challenges">
              {c.publishedChallenges.length ? (
                <ul className="ap-list">
                  {c.publishedChallenges.map((ch) => (
                    <li key={ch.id}><span className="ap-grow"><SupportLink to={RECORD_PATHS.challenge(ch.id)}><strong>{ch.roleTitle}</strong></SupportLink><br /><small className="ap-muted">{words(ch.status)} · closes {when(ch.overallDeadline)}</small></span></li>
                  ))}
                </ul>
              ) : <EmptyState title="No published challenges">This company has not published a challenge.</EmptyState>}
            </Card>
            <Card title="Applicants and shortlisted students">
              {c.applicants.length ? (
                <DataTable label="Applicants" rowKey="applicationId" rows={c.applicants} columns={[
                  { title: 'Student', cell: (a) => <SupportLink to={RECORD_PATHS.student(a.student.id)}>{a.student.name || a.student.id}</SupportLink> },
                  { title: 'Challenge', cell: (a) => <SupportLink to={RECORD_PATHS.challenge(a.challengeId)}><code>{a.challengeId}</code></SupportLink> },
                  { title: 'Status', cell: (a) => words(a.status) },
                  { title: 'Forwarded to company', cell: (a) => yesNo(a.forwarded) },
                  { title: 'Company evaluation', cell: (a) => (a.companyEvaluation ? words(a.companyEvaluation.status) : 'Not started') },
                  { title: 'Submitted feedback', cell: (a) => (a.submittedFeedback ? `${a.submittedFeedback.weightedTotal ?? '—'} · ${a.submittedFeedback.feedback || 'No comment'}` : 'None') },
                ]} />
              ) : <EmptyState title="No applicants">No student has applied to this company's challenges.</EmptyState>}
            </Card>
            <Card title="Student information-access requests">
              {c.privateDataRequests.length ? (
                <ul className="ap-list">
                  {c.privateDataRequests.map((r) => (
                    <li key={r.id}>
                      <span className="ap-grow">
                        <SupportLink to={RECORD_PATHS.student(r.studentId)}>Student {r.studentId}</SupportLink> · asked for {r.fields.map(words).join(', ')}
                        <br /><small className="ap-muted">Decision: <strong>{words(r.status)}</strong> · requested {when(r.createdAt)} · {r.reason}</small>
                        {r.history.map((h, i) => <div key={i}><small className="ap-muted">{words(h.status)} by {words(h.actor_role)} · {when(h.at)}{h.reason ? ` — ${h.reason}` : ''}</small></div>)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="No access requests">This company has not asked for any student information.</EmptyState>}
            </Card>
            <Card title="Notifications"><Notifications items={c.notifications} /></Card>
          </>
        )}
      </Region>
    </>
  );
}
