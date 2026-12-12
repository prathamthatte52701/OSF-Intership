import React from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { Card, EmptyState, PageHeader, Region } from '@osf/admin/src/admin/ui/kit.jsx';
import { FEEDBACK, HistoryList, RECORD_PATHS, SupportLink, row, when, words, useBack } from '../common.jsx';

const external = (url) => (url ? <a href={url} target="_blank" rel="noopener noreferrer">{url}</a> : null);
const text = (value) => (value ? <span style={{ whiteSpace: 'pre-wrap' }}>{value}</span> : null);

function Evaluation({ id }) {
  const state = useResource(`/support/submissions/${encodeURIComponent(id)}/evaluation`);
  return (
    <Region state={state} shape="form" rows={6}>
      {(d) => {
        const e = d.evaluation, criteria = Object.fromEntries((e?.rubricSnapshot?.criteria || []).map((c) => [String(c.id), c]));
        return (
          <>
            <Card title="Evaluation">
              <dl className="ap-dl">
                {row('Application status', words(d.status))}
                {row('Assigned evaluator', d.assignedEvaluator ? d.assignedEvaluator.name : 'Not assigned')}
                {row('Submitted', when(d.submittedAt))}
                {row('Last status change', when(d.statusChangedAt))}
                {row('Evaluated', e ? when(e.evaluatedAt) : 'Not evaluated yet')}
                {e && row('Score', <strong>{e.total} / {e.maximum}</strong>)}
                {e && row('Outcome recommended', words(e.outcome))}
                {e && row('Marks', e.scores.map((s) => `${criteria[String(s.criterionId)]?.name || `Criterion ${s.criterionId}`}: ${s.marks}${criteria[String(s.criterionId)] ? ` / ${criteria[String(s.criterionId)].maximumMarks}` : ''}`).join('; '))}
                {e && row('Student feedback', <>{FEEDBACK[e.studentFeedbackState]}{e.studentFeedbackPublishedAt ? ` (${when(e.studentFeedbackPublishedAt)})` : ''}{e.studentFeedback && <><br />{text(e.studentFeedback)}</>}</>)}
                {row('Top 10 shortlisting', `${words(d.shortlist.outcome)}${d.shortlist.rank ? `, rank ${d.shortlist.rank}` : ''}`)}
                {row('Company evaluation', d.companyEvaluation ? words(d.companyEvaluation.status) : 'Not at the company stage')}
              </dl>
              {!e && <EmptyState title="No evaluation yet">OSF has not saved a score for this submission.</EmptyState>}
            </Card>
            {d.scoreHistory.length > 0 && (
              <Card title="Score history">
                <ul className="ap-list">
                  {d.scoreHistory.map((h) => (
                    <li key={h.id}><span className="ap-grow"><strong>Revision {h.revision}: {h.total} / {h.maximum}</strong> · {words(h.outcome)}<br /><small className="ap-muted">Saved {when(h.savedAt)}</small></span></li>
                  ))}
                </ul>
              </Card>
            )}
            <Card title="Cross-questions and responses">
              {d.crossQuestions.length ? d.crossQuestions.map((q) => (
                <div key={q.id}>
                  <h4>Round {q.round}</h4>
                  <p><small className="ap-muted">Response due {when(q.responseDeadline)} · {q.submittedAt ? `answered ${when(q.submittedAt)}` : 'not answered'}</small></p>
                  <ol>{q.questions.map((item) => <li key={item.id}>{item.text}<br /><em>{q.answers[item.id] || 'No answer.'}</em></li>)}</ol>
                </div>
              )) : <p className="ap-muted">No cross-questions were asked.</p>}
            </Card>
          </>
        );
      }}
    </Region>
  );
}

function History({ id }) {
  const state = useResource(`/support/submissions/${encodeURIComponent(id)}/history`);
  return (
    <Region state={state} rows={4}>
      {(d) => <Card title="Status and audit history"><HistoryList entries={d.entries} /></Card>}
    </Region>
  );
}

// Doc §3E and §3F: the submitted work, how it was evaluated and what changed, read only.
export default function Submission({ id }) {
  const back = useBack();
  const state = useResource(`/support/submissions/${encodeURIComponent(id)}`);
  return (
    <>
      <PageHeader title="Submission" description="Submitted work, its evaluation and its history, read only." icon="file"
        action={<button type="button" className="ap-btn" onClick={back}>Back</button>} />
      <Region state={state} shape="form" rows={8}>
        {(d) => (
          <>
            <div className="ap-grid-2">
              <Card title="Record">
                <dl className="ap-dl">
                  {row('Submission ID', <code>{d.submissionId}</code>)}
                  {row('Status', words(d.status))}
                  {row('Student', <SupportLink to={RECORD_PATHS.student(d.student.id)}>{d.student.name || d.student.id}</SupportLink>)}
                  {row('Challenge', d.challenge.state === 'RESOLVED' ? <SupportLink to={RECORD_PATHS.challenge(d.challenge.id)}>{d.challenge.title}</SupportLink> : 'A challenge that is not published')}
                  {row('Company', d.company.id ? <SupportLink to={RECORD_PATHS.company(d.company.id)}>{d.company.name || d.company.id}</SupportLink> : null)}
                  {row('Submitted', when(d.submission.submittedAt))}
                  {row('Last updated', when(d.submission.updatedAt))}
                </dl>
              </Card>
              <Card title="Submitted work">
                <dl className="ap-dl">
                  {row('Project title', d.submission.projectTitle)}
                  {row('Solution', text(d.submission.solutionDescription))}
                  {row('Approach', text(d.submission.approach))}
                  {row('Final results', text(d.submission.finalResults))}
                  {row('GitHub or project link', external(d.submission.githubUrl))}
                  {row('Live demo', external(d.submission.deployedUrl))}
                  {row('Video', external(d.submission.videoUrl))}
                  {row('Individual contribution', text(d.submission.individualContribution))}
                  {row('Supporting information', text(d.submission.supportingInformation))}
                  {row('File', d.file ? <><a href={`/api/support/submissions/${encodeURIComponent(d.submissionId)}/file`} download={d.file.name}>{d.file.name}</a> <small className="ap-muted">({d.file.mimeType}, {Math.max(1, Math.round(d.file.sizeBytes / 1024))} KB, uploaded {when(d.file.uploadedAt)})</small></> : 'No file')}
                </dl>
              </Card>
            </div>
            <Card title="Previous versions">
              {d.versions.length ? (
                <ul className="ap-list">
                  {d.versions.map((v) => (
                    <li key={v.version}><span className="ap-grow"><strong>Version {v.version}</strong> · {v.projectTitle || 'Untitled'}<br /><small className="ap-muted">Submitted {when(v.submittedAt)}</small></span></li>
                  ))}
                </ul>
              ) : <p className="ap-muted">No earlier versions were kept.</p>}
            </Card>
            <Evaluation id={id} />
            <History id={id} />
          </>
        )}
      </Region>
    </>
  );
}
