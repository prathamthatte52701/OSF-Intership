import React from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { Card, EmptyState, PageHeader, Region } from '@osf/admin/src/admin/ui/kit.jsx';
import { FEEDBACK, RECORD_PATHS, RecordLink, SupportLink, changes, row, typeName, useGo, when, words } from '../common.jsx';

// Doc §3G: where each fact comes from, down to its record and time.
const Source = ({ source }) => (
  <small className="ap-muted">Source: {words(source.type)} <code>{source.id}</code> · {source.timestamp ? when(source.timestamp) : 'no time recorded'}</small>
);
const external = (url) => (url ? <a href={url} target="_blank" rel="noopener noreferrer">{url}</a> : null);
const roles = (list) => (list.length ? list.map(words).join(', ') : 'None; the next step is not an OSF admin action');

function detailLines(detail) {
  if (detail.newValue || detail.previousValue) return [`By ${detail.adminRole ? `${words(detail.adminRole)} (admin)` : words(detail.actorRole)}`, ...changes(detail)];
  return Object.entries(detail).filter(([, value]) => value !== null && value !== undefined && value !== '').map(([key, value]) => `${words(key.replace(/([A-Z])/g, ' $1'))}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
}

// Findings are shown exactly as the server classified and worded them; nothing here decides or edits one.
function Findings({ findings }) {
  return (
    <Card title={`Findings (${findings.length})`}>
      {findings.length ? (
        <ul className="ap-list">
          {findings.map((f, i) => (
            <li key={`${f.code}-${f.record.id}-${i}`}>
              <span className="ap-grow">
                <strong>{words(f.type)}</strong> · <small className="ap-muted">{words(f.code)}</small>
                <br />{f.explanation}
                <br /><small className="ap-muted">Concerns {words(f.record.type)} <code>{f.record.id}</code> · {f.timestamp ? when(f.timestamp) : 'no time recorded'}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No findings">No findings were reported for this request.</EmptyState>}
    </Card>
  );
}

export default function Investigation({ id }) {
  const go = useGo(), state = useResource(`/support/investigations/${encodeURIComponent(id)}`);
  return (
    <>
      <PageHeader title="Issue investigation" description="The records behind one request, side by side, with what the stored data shows. Findings only: nothing is changed from here." icon="shield"
        action={<button type="button" className="ap-btn" onClick={() => go(`/support/requests/${encodeURIComponent(id)}`)}>Back to request</button>} />
      <Region state={state} shape="form" rows={8}>
        {(d) => {
          const request = d.requester.data;
          return (
            <>
              <Findings findings={d.findings} />
              <Card title="Likely follow-up">
                <dl className="ap-dl">
                  {row('Stage', <strong>{words(d.followUp.stage)}</strong>)}
                  {row('Handled by', d.followUp.owner ? words(d.followUp.owner) : 'Not determined')}
                  {row('Admin roles that can act in the Admin Panel', roles(d.followUp.adminRoles))}
                  {row('Based on', d.followUp.basis)}
                </dl>
              </Card>
              <div className="ap-grid-2">
                <Card title="Requester and request">
                  <dl className="ap-dl">
                    {row('Request ID', <code>{request.id}</code>)}
                    {row('Requester', `${typeName(request.requesterType)}: ${request.requesterName || 'Not recorded'}`)}
                    {row('Registered email', request.requesterEmail)}
                    {row('Subject', request.subject)}
                    {row('Description', <span style={{ whiteSpace: 'pre-wrap' }}>{request.description}</span>)}
                    {row('Submitted', when(request.createdAt))}
                    {['student', 'company', 'challenge', 'submission'].map((kind) => row(`Named ${kind}`, <RecordLink kind={kind} link={request.links[kind]} />))}
                  </dl>
                  <Source source={d.requester.source} />
                </Card>
                {d.student && (
                  <Card title="Student">
                    <dl className="ap-dl">
                      {row('Name', <SupportLink to={RECORD_PATHS.student(d.student.source.id)}>{d.student.data.profile.fullName}</SupportLink>)}
                      {row('Registered email', d.student.data.account?.email)}
                      {row('Account status', words(d.student.data.account?.accountStatus))}
                      {row('College', d.student.data.profile.college)}
                      {row('Skills', d.student.data.profile.skills.join(', ') || null)}
                    </dl>
                    <Source source={d.student.source} />
                  </Card>
                )}
                {d.company && (
                  <Card title="Company">
                    <dl className="ap-dl">
                      {row('Name', <SupportLink to={RECORD_PATHS.company(d.company.source.id)}>{d.company.data.profile.companyName}</SupportLink>)}
                      {row('Approval status', words(d.company.data.approval.status))}
                      {row('Representative', d.company.data.profile.contactName)}
                      {row('Registered email', d.company.data.profile.email)}
                    </dl>
                    <Source source={d.company.source} />
                  </Card>
                )}
                {d.challenge && (
                  <Card title="Challenge">
                    {d.challenge.data.state === 'RESTRICTED' ? <p className="ap-muted">This record exists, but it is not visible to this role.</p> : (
                      <dl className="ap-dl">
                        {row('Title', <SupportLink to={RECORD_PATHS.challenge(d.challenge.source.id)}>{d.challenge.data.challenge.roleTitle}</SupportLink>)}
                        {row('Status', words(d.challenge.data.challenge.status))}
                        {row('Deadline', when(d.challenge.data.challenge.overallDeadline))}
                      </dl>
                    )}
                    <Source source={d.challenge.source} />
                  </Card>
                )}
                {d.application && (
                  <Card title="Application">
                    <dl className="ap-dl">
                      {row('Status', words(d.application.data.status))}
                      {row('Applied', when(d.application.data.appliedAt))}
                      {row('Started', when(d.application.data.startedAt))}
                      {row('Task deadline', when(d.application.data.individualDeadline))}
                      {row('Last status change', when(d.application.data.statusChangedAt))}
                    </dl>
                    <Source source={d.application.source} />
                  </Card>
                )}
                {d.submission && (
                  <Card title="Submission">
                    <dl className="ap-dl">
                      {row('Submission ID', <SupportLink to={RECORD_PATHS.submission(d.submission.source.id)}>{d.submission.source.id}</SupportLink>)}
                      {row('Project title', d.submission.data.submission.projectTitle)}
                      {row('Submitted', when(d.submission.data.submission.submittedAt))}
                      {row('GitHub or project link', external(d.submission.data.submission.githubUrl))}
                      {row('Live demo', external(d.submission.data.submission.deployedUrl))}
                      {row('Earlier versions', d.submission.data.versions.length)}
                    </dl>
                    <Source source={d.submission.source} />
                  </Card>
                )}
                {d.evaluation && (
                  <Card title="Evaluation">
                    <dl className="ap-dl">
                      {row('Score', <strong>{d.evaluation.data.evaluation.total} / {d.evaluation.data.evaluation.maximum}</strong>)}
                      {row('Outcome recommended', words(d.evaluation.data.evaluation.outcome))}
                      {row('Assigned evaluator', d.evaluation.data.assignedEvaluator?.name || 'Not assigned')}
                      {row('Student feedback', FEEDBACK[d.evaluation.data.evaluation.studentFeedbackState])}
                      {row('Top 10 shortlisting', `${words(d.evaluation.data.shortlist.outcome)}${d.evaluation.data.shortlist.rank ? `, rank ${d.evaluation.data.shortlist.rank}` : ''}`)}
                      {row('Company evaluation', d.evaluation.data.companyEvaluation ? words(d.evaluation.data.companyEvaluation.status) : 'Not at the company stage')}
                    </dl>
                    <Source source={d.evaluation.source} />
                  </Card>
                )}
              </div>
              <Card title="Timeline">
                {d.timeline.length ? (
                  <ul className="ap-list">
                    {d.timeline.map((e, i) => (
                      <li key={`${e.source.id}-${e.event}-${i}`}>
                        <span className="ap-grow">
                          <strong>{when(e.at)}</strong> · {e.event}
                          {detailLines(e.detail).map((line) => <div key={line}><small>{line}</small></div>)}
                          <Source source={e.source} />
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState title="Nothing on the timeline">No dated events were found for this request.</EmptyState>}
              </Card>
            </>
          );
        }}
      </Region>
    </>
  );
}
