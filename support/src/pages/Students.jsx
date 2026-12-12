import React from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { Card, EmptyState, PageHeader, Region } from '@osf/admin/src/admin/ui/kit.jsx';
import { HistoryList, Notifications, SupportLink, RECORD_PATHS, row, useGo, when, words } from '../common.jsx';

const external = (url) => (url ? <a href={url} target="_blank" rel="noopener noreferrer">{url}</a> : null);

// Doc §3C. Statuses and answers are what the student sees; OSF's own evaluation is under the submission.
export default function Student({ id }) {
  const go = useGo(), state = useResource(`/support/students/${encodeURIComponent(id)}`);
  return (
    <>
      <PageHeader title="Student record" description="Profile, work and progress, read only." icon="users"
        action={<button type="button" className="ap-btn" onClick={() => history.back()}>Back</button>} />
      <Region state={state} shape="form" rows={8}>
        {({ student: s }) => (
          <>
            <div className="ap-grid-2">
              <Card title="Profile">
                <dl className="ap-dl">
                  {row('Name', <strong>{s.profile.fullName}</strong>)}
                  {row('Student ID', <code>{s.profile.id}</code>)}
                  {row('Registered email', s.account?.email)}
                  {row('Account status', words(s.account?.accountStatus))}
                  {row('College', s.profile.college)}
                  {row('Degree', s.profile.degree)}
                  {row('Graduation year', s.profile.graduationYear)}
                  {row('Location', s.profile.location)}
                  {row('About', <span style={{ whiteSpace: 'pre-wrap' }}>{s.profile.about}</span>)}
                  {row('GitHub', external(s.profile.githubUrl))}
                  {row('LinkedIn', external(s.profile.linkedinUrl))}
                  {row('Portfolio', external(s.profile.portfolioUrl))}
                  {row('Resume', external(s.profile.resumeReference))}
                  {row('Profile visible to companies', s.profile.profileVisible ? 'Yes' : 'No')}
                  {row('Profile updated', when(s.profile.updatedAt))}
                </dl>
              </Card>
              <Card title="Skills and previous work">
                {s.profile.skills.length ? <p>{s.profile.skills.join(', ')}</p> : <p className="ap-muted">No skills were added.</p>}
                {s.profile.projects.length ? (
                  <ul className="ap-list">
                    {s.profile.projects.map((p) => (
                      <li key={p.id}><span className="ap-grow"><strong>{p.title}</strong><br /><small className="ap-muted">{p.description || 'No description.'}</small>{p.projectUrl && <><br />{external(p.projectUrl)}</>}</span></li>
                    ))}
                  </ul>
                ) : <p className="ap-muted">No previous work was added.</p>}
              </Card>
            </div>
            <Card title="Challenges and progress">
              {s.applications.length ? s.applications.map((a) => (
                <section key={a.applicationId} className="ap-card" style={{ marginBottom: 12 }}>
                  <h3>{a.challenge.state === 'RESOLVED' ? <SupportLink to={RECORD_PATHS.challenge(a.challenge.id)}>{a.challenge.title}</SupportLink> : 'A challenge that is not published'}</h3>
                  <dl className="ap-dl">
                    {row('Company', a.company.id ? <SupportLink to={RECORD_PATHS.company(a.company.id)}>{a.company.name || a.company.id}</SupportLink> : null)}
                    {row('Status the student sees', a.statusLabel)}
                    {row('Applied', when(a.appliedAt))}
                    {row('Accepted', when(a.acceptedAt))}
                    {row('Started', when(a.startedAt))}
                    {row('Task deadline', when(a.individualDeadline))}
                    {row('Last status change', when(a.statusChangedAt))}
                    {row('Submission', a.submissionId ? <><SupportLink to={RECORD_PATHS.submission(a.submissionId)}>{a.submissionId}</SupportLink> · submitted {when(a.submittedAt)}</> : 'Nothing submitted')}
                    {row('Submission history', a.submissionVersions.length ? a.submissionVersions.map((v) => `Version ${v.version}, ${when(v.submittedAt)}`).join('; ') : 'No versions')}
                    {row('Company evaluation', a.companyEvaluation ? <>{words(a.companyEvaluation.status)}{a.companyEvaluation.discussion ? ` — ${a.companyEvaluation.discussion}` : ''}{a.companyEvaluation.opportunity ? ` — ${a.companyEvaluation.opportunity}` : ''}</> : 'Not at the company stage')}
                  </dl>
                  {a.crossQuestions.map((q) => (
                    <div key={q.id}>
                      <h4>Cross-questions, round {q.round}</h4>
                      <p><small className="ap-muted">Response due {when(q.responseDeadline)} · {q.submittedAt ? `answered ${when(q.submittedAt)}` : 'not answered'}</small></p>
                      <ol>{q.questions.map((item) => <li key={item.id}>{item.text}<br /><em>{q.answers[item.id] || 'No answer.'}</em></li>)}</ol>
                    </div>
                  ))}
                </section>
              )) : <EmptyState title="No challenges">This student has not applied to or accepted a challenge.</EmptyState>}
            </Card>
            <div className="ap-grid-2">
              <Card title="Notifications"><Notifications items={s.notifications} /></Card>
              <Card title="Account history"><HistoryList entries={s.accountHistory} /></Card>
            </div>
          </>
        )}
      </Region>
    </>
  );
}
