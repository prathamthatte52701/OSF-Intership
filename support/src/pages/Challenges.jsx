import React from 'react';
import { useResource } from '@osf/client/workspace/api.js';
import { Card, DataTable, EmptyState, PageHeader, Region } from '@osf/admin/src/admin/ui/kit.jsx';
import { HistoryList, RECORD_PATHS, SupportLink, row, when, words, yesNo, useBack } from '../common.jsx';

// Doc §3E: the challenge as published, its status and the students associated with it.
export default function Challenge({ id }) {
  const back = useBack();
  const state = useResource(`/support/challenges/${encodeURIComponent(id)}`);
  return (
    <>
      <PageHeader title="Challenge record" description="The challenge as the company published it, read only." icon="flag"
        action={<button type="button" className="ap-btn" onClick={back}>Back</button>} />
      <Region state={state} shape="form" rows={8}>
        {({ challenge: c, company, students, history: changes }) => (
          <>
            <div className="ap-grid-2">
              <Card title="Challenge">
                <dl className="ap-dl">
                  {row('Title', <strong>{c.roleTitle}</strong>)}
                  {row('Challenge ID', <code>{c.id}</code>)}
                  {row('Company', <SupportLink to={RECORD_PATHS.company(company.id)}>{company.name || company.id}</SupportLink>)}
                  {row('Status', words(c.status))}
                  {row('Domain', c.domain)}
                  {row('Type', words(c.challengeType))}
                  {row('Difficulty', words(c.difficulty))}
                  {row('Team work allowed', yesNo(c.allowsTeam))}
                  {row('Applications open', when(c.applicationOpensAt))}
                  {row('Applications close', when(c.applicationClosesAt))}
                  {row('Deadline', when(c.overallDeadline))}
                  {row('Task time per student', c.individualTaskDurationDays ? `${c.individualTaskDurationDays} days` : null)}
                </dl>
              </Card>
              <Card title="Brief">
                <dl className="ap-dl">
                  {row('Problem statement', <span style={{ whiteSpace: 'pre-wrap' }}>{c.taskDescription}</span>)}
                  {row('Objective', <span style={{ whiteSpace: 'pre-wrap' }}>{c.objective}</span>)}
                  {row('Requirements', c.requiredSkills?.length ? c.requiredSkills.join(', ') : null)}
                  {row('Deliverables', <span style={{ whiteSpace: 'pre-wrap' }}>{c.expectedDeliverables}</span>)}
                  {row('Allowed submission formats', c.allowedSubmissionFormats?.join(', '))}
                </dl>
              </Card>
            </div>
            <Card title="Students on this challenge">
              {students.length ? (
                <DataTable label="Students on this challenge" rowKey="applicationId" rows={students} columns={[
                  { title: 'Student', cell: (s) => <SupportLink to={RECORD_PATHS.student(s.student.id)}>{s.student.name || s.student.id}</SupportLink> },
                  { title: 'Status', cell: (s) => words(s.status) },
                  { title: 'Submission ID', cell: (s) => (s.submissionId ? <SupportLink to={RECORD_PATHS.submission(s.submissionId)}>{s.submissionId}</SupportLink> : 'Nothing submitted') },
                ]} />
              ) : <EmptyState title="No students yet">No student has applied to or accepted this challenge.</EmptyState>}
            </Card>
            <Card title="Status changes"><HistoryList entries={changes} /></Card>
          </>
        )}
      </Region>
    </>
  );
}
