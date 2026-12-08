import React, { useEffect, useState } from 'react';
import { useResource, request, formatDate, label } from '../../workspace/api.js';
import { Field } from '../../workspace/UI.jsx';
import {
  EmptyState,
  Icon,
  PageStrip,
  Region,
  SeverityBadge,
} from '../ui/kit.jsx';

const STATUS = {
  PENDING: 'warning',
  ACCEPTED: 'info',
  IN_PROGRESS: 'info',
  SUBMITTED: 'success',
  REJECTED: 'high',
  WITHDRAWN: 'partial',
  EXPIRED: 'warning',
  UNDER_REVIEW: 'info',
  CROSS_QUESTIONING: 'warning',
  NOT_SHORTLISTED: 'partial',
  PENDING_COMPANY_EVALUATION: 'info',
  UNDER_COMPANY_REVIEW: 'info',
  FURTHER_DISCUSSION_REQUIRED: 'warning',
  SHORTLISTED: 'success',
  SELECTED: 'success',
  NOT_SELECTED: 'partial',
};

// Two audiences, two looks. Student-visible = green rail + eye. Company-only = grey rail + lock + "never shown".
const Audience = ({ kind }) =>
  kind === 'student' ? (
    <span className="cp-audience cp-aud-student">
      <Icon name="eye" size={14} /> Visible to the student
    </span>
  ) : (
    <span className="cp-audience cp-aud-private">
      <Icon name="lock" size={14} /> Company only. Never shown to the student or to OSF
      administrators
    </span>
  );

export default function Evaluation({ id, go }) {
  const state = useResource(`/company/applications/${id}`),
    review = useResource(`/company/applications/${id}/evaluation`);
  const [challenge, setChallenge] = useState(null),
    [scores, setScores] = useState({}),
    [feedback, setFeedback] = useState(''),
    [notes, setNotes] = useState('');
  useEffect(() => {
    let active = true;
    const c = state.data?.application.challengeId;
    if (c)
      request(`/company/challenges/${c}`)
        .then((d) => active && setChallenge(d.challenge))
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [state.data?.application.challengeId]);
  useEffect(() => {
    const e = review.data?.evaluation;
    if (e) {
      setScores(Object.fromEntries((e.scores || []).map((s) => [s.criterionId, s.marks])));
      setFeedback(e.feedback || '');
      setNotes(e.internal_notes || '');
    }
  }, [review.data]);
  const rubric = challenge?.evaluationCriteria || [],
    published = review.data?.evaluation?.publication_status === 'PUBLISHED';
  const total = rubric.reduce(
    (s, c) => s + ((Number(scores[c.id]) || 0) / c.maximumMarks) * c.weightage,
    0,
  );
  return (
    <>
      <PageStrip
        title={state.data?.application.student.fullName || 'Application review'}
        description="Review the forwarded work. OSF evaluates it and records the outcome."
        accent="#2e7d5b"
        counters={[['Weighted total', `${Math.round(total * 100) / 100} / 100`]]}
        action={
          <button
            type="button"
            className="cp-btn cp-btn-secondary"
            onClick={() =>
              go(
                challenge
                  ? `/dashboard/challenges/${challenge.id}/applicants`
                  : '/dashboard/challenges',
              )
            }
          >
            Back to applicants
          </button>
        }
      />
      <Region state={state} rows={8}>
        {(d) => {
          const a = d.application;
          return (
            <div className="cp-split">
              <div className="cp-stack">
                <section className="cp-card">
                  <div className="cp-card-head">
                    <h2>Participation and submission</h2>
                    <SeverityBadge level={STATUS[a.status] || 'info'} text={label(a.status)} />
                  </div>
                  <dl className="cp-facts">
                    {[
                      ['Challenge', challenge?.roleTitle || 'Loading…'],
                      ['Applied', formatDate(a.appliedAt)],
                      ['Individual deadline', formatDate(a.individualDeadline)],
                      ['Submitted', formatDate(a.submission?.submittedAt)],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {a.submission ? (
                    <>
                      <p style={{ whiteSpace: 'pre-wrap' }}>{a.submission.supportingInformation}</p>
                      <div className="cp-actions">
                        {[
                          ['Repository', a.submission.githubUrl],
                          ['Live project', a.submission.deployedUrl],
                        ]
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <a
                              key={k}
                              className="cp-btn cp-btn-secondary"
                              href={v}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {k}
                            </a>
                          ))}
                        {a.submission.file && (
                          <a
                            className="cp-btn cp-btn-secondary"
                            href={`/api/company/applications/${id}/file`}
                            download
                          >
                            Download submission
                          </a>
                        )}
                      </div>
                    </>
                  ) : (
                    <EmptyState title="No submitted work yet">
                      Unsubmitted work is private to the student and is not visible to the company.
                    </EmptyState>
                  )}
                </section>
                <section className="cp-card">
                  <div className="cp-card-head">
                    <h2>Skills and previous work</h2>
                    <SeverityBadge level="info" text="Public profile" />
                  </div>
                  <div className="cp-chips">
                    {a.student.skills.map((s) => (
                      <span className="cp-chip" key={s}>
                        {s}
                      </span>
                    ))}
                  </div>
                  {a.student.projects.map((p) => (
                    <div key={p.id} className="cp-project">
                      <h3>{p.title}</h3>
                      <p>{p.description}</p>
                      {p.projectUrl && (
                        <a href={p.projectUrl} target="_blank" rel="noopener noreferrer">
                          View project
                        </a>
                      )}
                    </div>
                  ))}
                  <p className="cp-hint">
                    Contact details, education and resumes need the separate consent process.
                  </p>
                </section>
              </div>
              <div className="cp-stack">
                <section className="cp-card">
                  <div className="cp-card-head">
                    <h2>Criteria evaluation</h2>
                    {published && <SeverityBadge level="success" text="Published" />}
                  </div>
                  <p className="cp-notice">
                    OSF evaluates every submission and records the outcome. This view is read-only;
                    any evaluation your company recorded earlier is shown below.
                  </p>
                  <form onSubmit={(e) => e.preventDefault()}>
                    {rubric.map((c) => (
                      <div className="cp-criterion" key={c.id}>
                        <Field
                          label={`${c.name} · maximum ${c.maximumMarks} marks · ${c.weightage}% weight`}
                          type="number"
                          min={0}
                          max={c.maximumMarks}
                          step="any"
                          disabled
                          value={scores[c.id] ?? ''}
                          onChange={(e) => setScores((s) => ({ ...s, [c.id]: e.target.value }))}
                        />
                        {c.description && <small>{c.description}</small>}
                      </div>
                    ))}
                    <p className="cp-total" aria-live="polite">
                      Weighted total: <strong>{Math.round(total * 100) / 100} / 100</strong>
                    </p>
                    <div className="cp-aud-box cp-aud-student-box">
                      <Audience kind="student" />
                      <Field label="Student-visible feedback">
                        <textarea
                          disabled
                          maxLength={5000}
                          value={feedback}
                          onChange={(e) => setFeedback(e.target.value)}
                        />
                      </Field>
                      <small className="cp-hint">{feedback.length} / 5000</small>
                    </div>
                    <div className="cp-aud-box cp-aud-private-box">
                      <Audience kind="private" />
                      <Field label="Company-only internal evaluation notes">
                        <textarea
                          disabled
                          maxLength={5000}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                        />
                      </Field>
                      <small className="cp-hint">{notes.length} / 5000</small>
                    </div>
                  </form>
                </section>
                <section className="cp-card">
                  <div className="cp-card-head">
                    <h2>Candidate decision</h2>
                    <Audience kind="private" />
                  </div>
                  <p>
                    {a.outcome ? (
                      <SeverityBadge level={STATUS[a.outcome] || 'info'} text={label(a.outcome)} />
                    ) : (
                      'No outcome recorded yet.'
                    )}
                  </p>
                  <p className="cp-hint">
                    OSF records candidate outcomes. You can view them here but cannot change them.
                  </p>
                  <button
                    type="button"
                    className="cp-btn cp-btn-secondary"
                    onClick={() => go(`/dashboard/privacy/${a.student.id}`)}
                  >
                    Request private information
                  </button>
                  <p className="cp-hint">Only selected hiring candidates are eligible.</p>
                </section>
              </div>
            </div>
          );
        }}
      </Region>
    </>
  );
}
