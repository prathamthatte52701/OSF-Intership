import React, { useEffect, useState } from 'react';
import { useResource, mutate, request, formatDate, label } from '../../workspace/api.js';
import { Field, Select, useAction } from '../../workspace/UI.jsx';
import {
  ConfirmDialog,
  EmptyState,
  Icon,
  PageStrip,
  Region,
  SeverityBadge,
  Toast,
} from '../ui/kit.jsx';

const STATUS = {
  PENDING: 'warning',
  ACCEPTED: 'info',
  IN_PROGRESS: 'info',
  SUBMITTED: 'success',
  REJECTED: 'high',
  WITHDRAWN: 'partial',
  EXPIRED: 'warning',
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
    review = useResource(`/company/applications/${id}/evaluation`),
    action = useAction();
  const [challenge, setChallenge] = useState(null),
    [scores, setScores] = useState({}),
    [feedback, setFeedback] = useState(''),
    [notes, setNotes] = useState(''),
    [outcome, setOutcome] = useState('SHORTLISTED'),
    [candidateNotes, setCandidateNotes] = useState(''),
    [confirm, setConfirm] = useState(null),
    [saved, setSaved] = useState(null),
    [now, setNow] = useState(Date.now());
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
  useEffect(() => {
    const a = state.data?.application;
    if (a) {
      setOutcome(a.outcome || 'SHORTLISTED');
      setCandidateNotes(a.candidateNotes || '');
    }
  }, [state.data?.application.id]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const rubric = challenge?.evaluationCriteria || [],
    published = review.data?.evaluation?.publication_status === 'PUBLISHED';
  const total = rubric.reduce(
    (s, c) => s + ((Number(scores[c.id]) || 0) / c.maximumMarks) * c.weightage,
    0,
  );
  const body = () => ({
    scores: Object.entries(scores)
      .filter(([, v]) => v !== '')
      .map(([criterionId, marks]) => ({ criterionId, marks: Number(marks) })),
    feedback,
    internalNotes: notes,
  });
  async function save(final) {
    await action.run(
      async () => {
        await mutate(
          `/company/applications/${id}/evaluation${final ? '/publish' : ''}`,
          body(),
          final ? 'POST' : 'PUT',
        );
        state.refresh();
        review.refresh();
        setConfirm(null);
        setSaved(final ? 'published' : 'saved');
      },
      final ? 'Evaluation published. It can no longer be changed.' : 'Evaluation draft saved.',
    );
  }
  return (
    <>
      <PageStrip
        title={state.data?.application.student.fullName || 'Application review'}
        description="Evaluate the work with the criteria students saw before they applied."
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
      <Toast error={!confirm && action.error} message={action.message} clear={action.clear} />
      <Region state={state} rows={8}>
        {(d) => {
          const a = d.application,
            canEvaluate =
              challenge?.status !== 'SUSPENDED' &&
              a.status === 'SUBMITTED' &&
              a.submission?.submittedAt &&
              Date.parse(a.individualDeadline) <= now;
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
                  {!canEvaluate && !published && (
                    <p className="cp-notice">
                      Evaluation opens only after the individual deadline, once the participant has
                      submitted work.
                    </p>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      save(false);
                    }}
                  >
                    {rubric.map((c) => (
                      <div className="cp-criterion" key={c.id}>
                        <Field
                          label={`${c.name} · maximum ${c.maximumMarks} marks · ${c.weightage}% weight`}
                          type="number"
                          min={0}
                          max={c.maximumMarks}
                          step="any"
                          disabled={!canEvaluate || published}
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
                          disabled={!canEvaluate || published}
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
                          disabled={!canEvaluate || published}
                          maxLength={5000}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                        />
                      </Field>
                      <small className="cp-hint">{notes.length} / 5000</small>
                    </div>
                    {!published && (
                      <div className="cp-actions">
                        <button
                          type="submit"
                          className="cp-btn cp-btn-secondary"
                          disabled={!canEvaluate || action.busy}
                        >
                          Save evaluation draft
                        </button>
                        <button
                          type="button"
                          className="cp-btn cp-btn-primary"
                          disabled={
                            !canEvaluate ||
                            action.busy ||
                            rubric.some((c) => scores[c.id] == null || scores[c.id] === '')
                          }
                          onClick={() => setConfirm('evaluation')}
                        >
                          Publish final evaluation
                        </button>
                      </div>
                    )}
                    {saved && (
                      <p className="cp-saved" role="status">
                        <Icon name="check" size={16} />{' '}
                        {saved === 'published'
                          ? 'Published. The student now sees the score and the student-visible feedback. Internal notes stay private to your company.'
                          : 'Draft saved. Only your company can see it until you publish.'}
                      </p>
                    )}
                  </form>
                </section>
                <section className="cp-card">
                  <div className="cp-card-head">
                    <h2>Candidate decision</h2>
                    <Audience kind="private" />
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setConfirm('decision');
                    }}
                  >
                    <Select
                      label="Manual outcome"
                      value={outcome}
                      onChange={(e) => setOutcome(e.target.value)}
                      options={['SHORTLISTED', 'SELECTED', 'NOT_SELECTED']}
                    />
                    <Field label="Internal candidate notes">
                      <textarea
                        maxLength={5000}
                        value={candidateNotes}
                        onChange={(e) => setCandidateNotes(e.target.value)}
                      />
                    </Field>
                    <small className="cp-hint">{candidateNotes.length} / 5000</small>
                    <button
                      type="submit"
                      className="cp-btn cp-btn-primary"
                      disabled={
                        a.status !== 'SUBMITTED' || !canEvaluate || !published || action.busy
                      }
                    >
                      Save decision
                    </button>
                  </form>
                  <p className="cp-hint">
                    Candidate decisions unlock after the effective submission deadline and a
                    published evaluation. Ranking never selects candidates automatically. The
                    student is notified of the outcome.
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
      {confirm && (
        <ConfirmDialog
          title={
            confirm === 'evaluation' ? 'Publish immutable evaluation?' : 'Save candidate decision?'
          }
          busy={action.busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            confirm === 'evaluation'
              ? save(true)
              : action.run(async () => {
                  await mutate(`/company/applications/${id}/decision`, {
                    outcome,
                    internalNotes: candidateNotes,
                  });
                  setConfirm(null);
                  state.refresh();
                }, 'Candidate decision saved. The student is notified.')
          }
        >
          <p>
            {confirm === 'evaluation'
              ? 'The student will see the published score and the student-visible feedback. Internal notes remain private to your company. Published evaluations cannot be edited.'
              : `The student will be notified of: ${label(outcome)}. Your internal candidate notes are not shared.`}
          </p>
          {action.error && <p role="alert">{action.error.message}</p>}
        </ConfirmDialog>
      )}
    </>
  );
}
