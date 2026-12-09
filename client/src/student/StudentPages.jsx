import React, { useEffect, useMemo, useRef, useState } from 'react';
import { studentApi } from './studentApi.js';
import './student-overview.css';
import {
  errorMessage,
  Field,
  formatDate,
  LoadingState,
  PageTitle,
  StateBlock,
  StatusPill,
  StudentIcon,
} from './StudentUI.jsx';
import { Confirm, useAction } from '../workspace/UI.jsx';
import { mutate } from '../workspace/api.js';
import {
  ErrorSummary,
  FormField,
  Region,
  StateEmpty,
  StateNoResults,
  SuccessPanel,
  UploadStatus,
  fieldErrors,
  useRequest,
  useUpload,
} from '../ui/states/index.js';

const statusTone = (status) =>
  ({
    PENDING: 'neutral',
    ACCEPTED: 'success',
    REJECTED: 'warning',
    WITHDRAWN: 'neutral',
    SUBMITTED: 'success',
    IN_PROGRESS: 'info',
    EXPIRED: 'warning',
    UNDER_REVIEW: 'info',
    CROSS_QUESTIONING: 'warning',
    SHORTLISTED: 'success',
    NOT_SHORTLISTED: 'neutral',
    PENDING_COMPANY_EVALUATION: 'info',
    UNDER_COMPANY_REVIEW: 'info',
    FURTHER_DISCUSSION_REQUIRED: 'warning',
    SELECTED: 'success',
    NOT_SELECTED: 'neutral',
    REVIEWED: 'success',
    IN_PROGRESS_ASSESSMENT: 'info',
  })[status] || 'neutral';
const COMPANY_STAGE_LABELS = {
  PENDING_COMPANY_EVALUATION: 'With the company',
  UNDER_COMPANY_REVIEW: 'Company reviewing',
  FURTHER_DISCUSSION_REQUIRED: 'Discussion needed',
  SELECTED: 'Selected',
  NOT_SELECTED: 'Not selected',
};
const isShortlisted = (evaluation) =>
  evaluation?.isShortlisted === true || evaluation?.isShortlisted === 1;
const matchEmail = (value) => /^\S+@\S+\.\S+$/.test(value);
const validUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) && Boolean(parsed.hostname);
  } catch {
    return false;
  }
};
const prettyStatus = (value) =>
  (value || 'UNKNOWN')
    .replaceAll('_', ' ')
    .toLocaleLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

// FRD section 2 card: title, description, problem statement, deliverables, deadline, status and a
// Start / Continue button whose label follows the student's real state.
function ChallengeCard({ challenge, application, go }) {
  const accepted = application && application.status !== 'PENDING';
  const action = !accepted
    ? 'View and accept'
    : application.status === 'ACCEPTED'
      ? 'Start challenge'
      : 'Continue challenge';
  const open = () =>
    go(
      accepted
        ? `/student/applications/${encodeURIComponent(application.id)}`
        : `/student/challenges/${encodeURIComponent(challenge.id)}`,
    );
  return (
    <article className="sp-challenge-card">
      <div className="sp-challenge-company">
        <span className="sp-company-mark">
          {(challenge.companyName || 'C').charAt(0).toUpperCase()}
        </span>
        <span>{challenge.companyName || 'Company information unavailable'}</span>
        <StatusPill tone={accepted ? statusTone(application.status) : 'success'}>
          {accepted ? prettyStatus(application.status) : 'Open'}
        </StatusPill>
      </div>
      <h3>{challenge.roleTitle}</h3>
      {challenge.objective && <p className="sp-challenge-description">{challenge.objective}</p>}
      <p className="sp-challenge-description">
        <strong>Problem statement: </strong>
        {challenge.taskDescription?.trim() || 'No problem statement provided'}
      </p>
      {challenge.expectedDeliverables && (
        <p className="sp-challenge-description">
          <strong>Deliverables: </strong>
          {challenge.expectedDeliverables}
        </p>
      )}
      <div className="sp-chip-list">
        {(challenge.requiredSkills || []).slice(0, 5).map((skill) => (
          <span className="sp-chip" key={skill}>
            {skill}
          </span>
        ))}
      </div>
      <div className="sp-challenge-meta">
        <span>
          <StudentIcon name="clock" size={15} /> Submission deadline{' '}
          {formatDate(challenge.overallDeadline)}
        </span>
        <span>{challenge.individualTaskDurationDays} day task</span>
      </div>
      {challenge.compensationDetails && (
        <p className="sp-compensation">{challenge.compensationDetails}</p>
      )}
      <button className="sp-button sp-button-secondary sp-card-action" onClick={open}>
        {action} <StudentIcon name="arrow" size={15} />
      </button>
    </article>
  );
}

export function StudentProfilePage({ profile, profileLoading, onSaved, onRefresh, notify }) {
  const [form, setForm] = useState(emptyProfile);
  const [skillDraft, setSkillDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const [projectsBusy, setProjectsBusy] = useState(false);
  const [projectError, setProjectError] = useState('');
  const [projectForm, setProjectForm] = useState({ title: '', description: '', projectUrl: '' });
  const [editingProject, setEditingProject] = useState(null);

  useEffect(() => {
    setForm({ ...emptyProfile, ...(profile || {}), skills: profile?.skills || [] });
  }, [profile?.id, profile?.updatedAt]);

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setError('');
    setSavedMessage('');
  }
  function addSkill(event) {
    event.preventDefault();
    const skill = skillDraft.trim().slice(0, 60);
    if (
      !skill ||
      form.skills.some((item) => item.toLocaleLowerCase() === skill.toLocaleLowerCase())
    )
      return setSkillDraft('');
    if (form.skills.length >= 40) return setError('You can add up to 40 skills.');
    setField('skills', [...form.skills, skill]);
    setSkillDraft('');
  }
  async function saveProfile(event) {
    event.preventDefault();
    setError('');
    setSavedMessage('');
    if (!form.fullName.trim()) return setError('Full name is required.');
    if (
      !validUrl(form.profileImage) ||
      !validUrl(form.githubUrl) ||
      !validUrl(form.linkedinUrl) ||
      !validUrl(form.portfolioUrl) ||
      !validUrl(form.resumeReference)
    )
      return setError('Use a valid HTTP or HTTPS URL for each profile link.');
    const year = form.graduationYear ? Number(form.graduationYear) : null;
    if (year && (!Number.isInteger(year) || year < 1950 || year > 2200))
      return setError('Graduation year must be between 1950 and 2200.');
    setBusy(true);
    try {
      const result = await studentApi.updateProfile({
        ...form,
        fullName: form.fullName.trim(),
        graduationYear: year,
        skills: form.skills,
      });
      onSaved(result.profile);
      setSavedMessage('Your profile changes have been saved.');
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setBusy(false);
    }
  }
  function startProjectEdit(project) {
    setEditingProject(project.id);
    setProjectForm({
      title: project.title,
      description: project.description || '',
      projectUrl: project.projectUrl || '',
    });
    setProjectError('');
  }
  function resetProjectForm() {
    setEditingProject(null);
    setProjectForm({ title: '', description: '', projectUrl: '' });
    setProjectError('');
  }
  async function saveProject(event) {
    event.preventDefault();
    setProjectError('');
    if (!projectForm.title.trim()) return setProjectError('Project title is required.');
    if (!validUrl(projectForm.projectUrl))
      return setProjectError('Enter a valid HTTP or HTTPS project URL.');
    setProjectsBusy(true);
    try {
      if (editingProject) await studentApi.updateProject(editingProject, projectForm);
      else await studentApi.createProject(projectForm);
      await onRefresh();
      resetProjectForm();
    } catch (saveError) {
      setProjectError(errorMessage(saveError));
    } finally {
      setProjectsBusy(false);
    }
  }
  async function deleteProject(id) {
    if (!window.confirm('Remove this project from your profile?')) return;
    setProjectsBusy(true);
    setProjectError('');
    try {
      await studentApi.deleteProject(id);
      await onRefresh();
    } catch (deleteError) {
      setProjectError(errorMessage(deleteError));
    } finally {
      setProjectsBusy(false);
    }
  }

  if (profileLoading) return <LoadingState label="Loading your profile…" />;
  return (
    <>
      <PageTitle
        eyebrow="YOUR PROFESSIONAL STORY"
        title="My profile"
        description="Keep your details current so companies can understand your skills and work."
      />
      {!profile && (
        <StateBlock title="Start with your name and a few skills">
          Your other profile fields can stay empty until you are ready to add them.
        </StateBlock>
      )}
      <div className="sp-profile-layout">
        <form className="sp-panel sp-profile-form" onSubmit={saveProfile}>
          <div className="sp-section-heading">
            <span className="sp-eyebrow">PROFILE DETAILS</span>
            <h2>About you</h2>
            <p>
              Companies see your name, skills and projects. Private details require your consent and
              admin approval.
            </p>
          </div>
          <div className="sp-profile-identity">
            <div className="sp-large-avatar">
              {form.profileImage ? (
                <img src={form.profileImage} alt="Profile" />
              ) : (
                (form.fullName || 'S').charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <strong>{form.fullName || 'Your name'}</strong>
              <small>
                Profile image uses a public image URL; file upload is not available for profile
                images.
              </small>
            </div>
          </div>
          <div className="sp-form-grid">
            <Field
              label="Full name"
              value={form.fullName}
              onChange={(event) => setField('fullName', event.target.value)}
              maxLength={150}
              required
              autoComplete="name"
            />
            <Field
              label="College or university"
              value={form.college || ''}
              onChange={(event) => setField('college', event.target.value)}
              maxLength={200}
            />
            <Field
              label="Degree or course"
              value={form.degree || ''}
              onChange={(event) => setField('degree', event.target.value)}
              maxLength={160}
            />
            <Field
              label="Graduation year"
              type="number"
              min="1950"
              max="2200"
              value={form.graduationYear || ''}
              onChange={(event) => setField('graduationYear', event.target.value)}
            />
            <Field
              label="Location"
              value={form.location || ''}
              onChange={(event) => setField('location', event.target.value)}
              maxLength={160}
            />
            <Field
              label="Profile image URL"
              type="url"
              value={form.profileImage || ''}
              onChange={(event) => setField('profileImage', event.target.value)}
              maxLength={2048}
              placeholder="https://…"
            />
            <Field
              label="GitHub URL"
              type="url"
              value={form.githubUrl || ''}
              onChange={(event) => setField('githubUrl', event.target.value)}
              maxLength={2048}
              placeholder="https://github.com/…"
            />
            <Field
              label="LinkedIn URL"
              type="url"
              value={form.linkedinUrl || ''}
              onChange={(event) => setField('linkedinUrl', event.target.value)}
              maxLength={2048}
              placeholder="https://linkedin.com/in/…"
            />
            <Field
              label="Portfolio URL"
              type="url"
              value={form.portfolioUrl || ''}
              onChange={(event) => setField('portfolioUrl', event.target.value)}
              maxLength={2048}
              placeholder="https://…"
            />
            <Field
              label="Resume URL / reference"
              type="url"
              value={form.resumeReference || ''}
              onChange={(event) => setField('resumeReference', event.target.value)}
              maxLength={2048}
              placeholder="https://…"
              hint="Add a link you want companies to open. OSF does not upload resume files here."
            />
            <Field
              className="sp-field-full"
              label="About"
              as="textarea"
              rows={5}
              value={form.about || ''}
              onChange={(event) => setField('about', event.target.value)}
              maxLength={3000}
              placeholder="A short introduction about your interests, experience and the work you want to do."
            />
          </div>
          <div className="sp-skill-editor">
            <label className="sp-field" htmlFor="student-skill-input">
              <span>Skills</span>
              <small>Add skills that you want companies to find you for.</small>
            </label>
            <div className="sp-skill-entry">
              <input
                id="student-skill-input"
                value={skillDraft}
                onChange={(event) => setSkillDraft(event.target.value)}
                maxLength={60}
                placeholder="e.g. React, UX research"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ',') addSkill(event);
                }}
              />
              <button className="sp-button sp-button-secondary" onClick={addSkill}>
                <StudentIcon name="plus" size={15} /> Add skill
              </button>
            </div>
            {form.skills.length > 0 && (
              <div className="sp-editable-skills">
                {form.skills.map((skill) => (
                  <span className="sp-edit-skill" key={skill}>
                    {skill}
                    <button
                      type="button"
                      aria-label={`Remove ${skill}`}
                      onClick={() =>
                        setField(
                          'skills',
                          form.skills.filter((item) => item !== skill),
                        )
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          {error && (
            <div className="student-alert student-alert-error" role="alert">
              {error}
            </div>
          )}
          {savedMessage && (
            <div className="student-alert student-alert-success" role="status">
              {savedMessage}
            </div>
          )}
          <div className="sp-form-actions">
            <span>Fields marked optional can be completed later.</span>
            <button className="sp-button sp-button-primary" type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>

        <aside className="sp-profile-aside">
          <section className="sp-panel">
            <span className="sp-eyebrow">PROFILE PREVIEW</span>
            <h2>{profile?.fullName || 'Your profile'}</h2>
            <p>
              {profile?.college || 'College not added'}
              {profile?.degree ? ` · ${profile.degree}` : ''}
            </p>
            <p className="sp-profile-preview-about">
              {profile?.about || 'Your introduction will appear here after you save it.'}
            </p>
            <div className="sp-chip-list">
              {profile?.skills?.length ? (
                profile.skills.map((skill) => (
                  <span className="sp-chip" key={skill}>
                    {skill}
                  </span>
                ))
              ) : (
                <span className="sp-muted">No skills yet</span>
              )}
            </div>
            <div className="sp-profile-links">
              {[
                ['GitHub', profile?.githubUrl],
                ['LinkedIn', profile?.linkedinUrl],
                ['Portfolio', profile?.portfolioUrl],
                ['Resume', profile?.resumeReference],
              ]
                .filter(([, href]) => href)
                .map(([label, href]) => (
                  <a key={label} href={href} target="_blank" rel="noreferrer">
                    {label}
                    <StudentIcon name="arrow" size={14} />
                  </a>
                ))}
            </div>
          </section>
          <section className="sp-panel sp-project-panel">
            <div className="sp-section-heading">
              <span className="sp-eyebrow">YOUR WORK</span>
              <h2>Projects</h2>
              <p>
                Add projects with optional descriptions and links. Previous work is visible to
                companies; avoid sharing private contact details in descriptions or public links.
              </p>
            </div>
            {profile?.projects?.length ? (
              <div className="sp-project-list">
                {profile.projects.map((project) => (
                  <article className="sp-project-item" key={project.id}>
                    <div className="sp-project-item-heading">
                      <strong>{project.title}</strong>
                      <div>
                        <button
                          type="button"
                          className="sp-text-action"
                          onClick={() => startProjectEdit(project)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="sp-text-action is-danger"
                          onClick={() => deleteProject(project.id)}
                          disabled={projectsBusy}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <p>{project.description || 'No description added.'}</p>
                    {project.projectUrl && (
                      <a href={project.projectUrl} target="_blank" rel="noreferrer">
                        Open project <StudentIcon name="arrow" size={14} />
                      </a>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <StateBlock title="No projects added yet">
                Projects are optional. Add one when you are ready to showcase your work.
              </StateBlock>
            )}
            <form className="sp-project-form" onSubmit={saveProject}>
              <h3>{editingProject ? 'Edit project' : 'Add a project'}</h3>
              <Field
                label="Project title"
                value={projectForm.title}
                onChange={(event) =>
                  setProjectForm((value) => ({ ...value, title: event.target.value }))
                }
                maxLength={150}
                required
              />
              <Field
                label="Project URL"
                type="url"
                value={projectForm.projectUrl}
                onChange={(event) =>
                  setProjectForm((value) => ({ ...value, projectUrl: event.target.value }))
                }
                maxLength={2048}
                placeholder="https://…"
              />
              <Field
                label="Description"
                as="textarea"
                rows={3}
                value={projectForm.description}
                onChange={(event) =>
                  setProjectForm((value) => ({ ...value, description: event.target.value }))
                }
                maxLength={3000}
              />
              {projectError && (
                <div className="student-alert student-alert-error" role="alert">
                  {projectError}
                </div>
              )}
              <div className="sp-project-actions">
                <button
                  className="sp-button sp-button-primary"
                  type="submit"
                  disabled={projectsBusy || !profile}
                >
                  {projectsBusy ? 'Saving…' : editingProject ? 'Save project' : 'Add project'}
                </button>
                {editingProject && (
                  <button
                    className="sp-button sp-button-secondary"
                    type="button"
                    onClick={resetProjectForm}
                  >
                    Cancel
                  </button>
                )}
              </div>
              {!profile && <small>Save your profile before adding projects.</small>}
            </form>
          </section>
        </aside>
      </div>
    </>
  );
}

const emptyProfile = {
  fullName: '',
  profileImage: '',
  college: '',
  degree: '',
  graduationYear: '',
  about: '',
  skills: [],
  resumeReference: '',
  githubUrl: '',
  linkedinUrl: '',
  portfolioUrl: '',
  location: '',
};

export function ExploreChallengesPage({ go }) {
  const [search, setSearch] = useState('');
  const [skill, setSkill] = useState('');
  const [appliedSkill, setAppliedSkill] = useState('');
  const [paid, setPaid] = useState('all');
  const [sort, setSort] = useState('closing');

  const req = useRequest(
    `/challenges?${new URLSearchParams({ skills: appliedSkill.trim() })}`,
    () => studentApi.challenges({ skills: appliedSkill.trim() }),
  );
  const challenges = req.data?.challenges || [];
  const mine = useRequest('/student/applications', () => studentApi.applications());
  const byChallenge = new Map(
    (mine.data?.applications || []).map((application) => [application.challengeId, application]),
  );
  const visible = useMemo(
    () =>
      challenges
        .filter((challenge) => {
          const query = search.trim().toLocaleLowerCase();
          const searchable = [
            challenge.roleTitle,
            challenge.companyName,
            challenge.taskDescription,
            ...(challenge.requiredSkills || []),
          ]
            .join(' ')
            .toLocaleLowerCase();
          if (query && !searchable.includes(query)) return false;
          if (paid === 'paid' && !challenge.isPaid) return false;
          if (paid === 'unpaid' && challenge.isPaid) return false;
          return true;
        })
        .sort((a, b) =>
          sort === 'title'
            ? a.roleTitle.localeCompare(b.roleTitle)
            : sort === 'newest'
              ? Date.parse(b.createdAt) - Date.parse(a.createdAt)
              : Date.parse(a.applicationClosesAt) - Date.parse(b.applicationClosesAt),
        ),
    [challenges, search, paid, sort],
  );

  const clearAll = () => {
    setSearch('');
    setSkill('');
    setAppliedSkill('');
    setPaid('all');
    setSort('closing');
  };

  return (
    <>
      <PageTitle
        eyebrow="FIND YOUR NEXT STEP"
        title="Explore challenges"
        description="Explore published work from OSF companies and apply when the application window is open."
      />
      <form
        className="sp-filter-bar"
        onSubmit={(event) => {
          event.preventDefault();
          if (skill.trim() === appliedSkill.trim()) req.refresh();
          else setAppliedSkill(skill.trim());
        }}
      >
        <label className="sp-filter-search">
          <StudentIcon name="search" />
          <input
            aria-label="Search challenges"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search role, company or skill"
          />
        </label>
        <Field
          label="Required skill"
          value={skill}
          onChange={(event) => setSkill(event.target.value)}
          maxLength={60}
          placeholder="Filter by skill"
        />
        <Field
          label="Compensation"
          as="select"
          value={paid}
          onChange={(event) => setPaid(event.target.value)}
        >
          <option value="all">Any</option>
          <option value="paid">Paid</option>
          <option value="unpaid">Unpaid</option>
        </Field>
        <Field
          label="Sort by"
          as="select"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="closing">Closing soon</option>
          <option value="newest">Recently published</option>
          <option value="title">Role title</option>
        </Field>
        <button className="sp-button sp-button-primary" type="submit" disabled={req.loading}>
          {req.loading ? 'Loading…' : 'Apply filters'}
        </button>
      </form>
      <Region state={req} shape="cards" count={6}>
        {() =>
          visible.length ? (
            <>
              <div className="sp-results-count">
                {visible.length} published {visible.length === 1 ? 'challenge' : 'challenges'}
              </div>
              <div className="sp-challenge-grid">
                {visible.map((challenge) => (
                  <ChallengeCard
                    key={challenge.id}
                    challenge={challenge}
                    application={byChallenge.get(challenge.id)}
                    go={go}
                  />
                ))}
              </div>
            </>
          ) : challenges.length || appliedSkill || search || paid !== 'all' ? (
            <StateNoResults
              what="challenges"
              search={search}
              filters={[
                { label: 'Skill', value: appliedSkill },
                { label: 'Compensation', value: paid === 'all' ? '' : paid },
              ]}
              onClearSearch={() => setSearch('')}
              onClearFilters={clearAll}
            />
          ) : (
            <StateEmpty title="No published challenges yet">
              Published opportunities will appear here when companies open them.
            </StateEmpty>
          )
        }
      </Region>
    </>
  );
}

export function MyApplicationsPage({ go }) {
  const req = useRequest('/student/applications', async () => {
    const [applicationResult, challengeResult] = await Promise.all([
      studentApi.applications(),
      studentApi.challenges(),
    ]);
    return {
      applications: applicationResult.applications || [],
      companyByChallenge: Object.fromEntries(
        (challengeResult.challenges || []).map((challenge) => [
          challenge.id,
          challenge.companyName,
        ]),
      ),
    };
  });

  return (
    <>
      <PageTitle
        eyebrow="YOUR OPPORTUNITY TRACKER"
        title="My applications"
        description="Follow each application and its individual task deadline."
        action={
          <button
            className="sp-button sp-button-secondary"
            onClick={() => go('/student/challenges')}
          >
            Explore challenges <StudentIcon name="arrow" size={15} />
          </button>
        }
      />
      <Region state={req} shape="cards" count={3}>
        {({ applications, companyByChallenge }) =>
          applications.length ? (
            <div className="sp-application-list">
              {applications.map((application) => (
                <ApplicationCard
                  key={application.id}
                  application={application}
                  companyName={
                    application.companyName || companyByChallenge[application.challengeId]
                  }
                  onOpen={() =>
                    go(`/student/applications/${encodeURIComponent(application.id)}`)
                  }
                />
              ))}
            </div>
          ) : (
            <StateEmpty
              title="You haven’t applied to a challenge yet"
              action={
                <button
                  className="sp-button sp-button-primary"
                  onClick={() => go('/student/challenges')}
                >
                  Explore challenges <StudentIcon name="arrow" size={15} />
                </button>
              }
            >
              When you apply, the challenge and your task deadline will appear here.
            </StateEmpty>
          )
        }
      </Region>
    </>
  );
}

function ApplicationCard({ application, companyName, onOpen }) {
  return (
    <button className="sp-application-card" onClick={onOpen}>
      <span className="sp-application-mark">
        <StudentIcon name="briefcase" />
      </span>
      <span className="sp-application-main">
        <strong>{application.roleTitle || 'Challenge application'}</strong>
        <small>{companyName || 'Company details are no longer publicly available'}</small>
        <span className="sp-application-dates">
          Applied {formatDate(application.appliedAt)} · Deadline{' '}
          {formatDate(application.individualDeadline)}
        </span>
      </span>
      <span className="sp-application-badges">
        <StatusPill tone={statusTone(application.status)}>
          {prettyStatus(application.status)}
        </StatusPill>
        {application.submission?.submittedAt && <StatusPill tone="success">Submitted</StatusPill>}
        {isShortlisted(application.evaluation) && <StatusPill tone="gold">Shortlisted</StatusPill>}
      </span>
      <StudentIcon name="arrow" size={17} />
    </button>
  );
}

export function ApplicationDetailsPage({ applicationId, go, notify }) {
  const [application, setApplication] = useState(null),
    [submission, setSubmission] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(null),
    [shortenedOffer, setShortenedOffer] = useState(null),
    [acceptShortened, setAcceptShortened] = useState(false),
    [now, setNow] = useState(Date.now());
  async function load() {
    setError('');
    try {
      const [apps, sub] = await Promise.all([
        studentApi.applications(),
        studentApi.submission(applicationId),
      ]);
      const a = apps.applications.find((a) => a.id === applicationId);
      if (!a) throw new Error('Application not found in your account.');
      setApplication(a);
      setSubmission(sub.submission);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, [applicationId]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const refresh = () => load();
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [applicationId]);
  async function act() {
    setBusy(true);
    setError('');
    try {
      if (confirm === 'start') await studentApi.startApplication(applicationId, Boolean(shortenedOffer && acceptShortened));
      else await mutate(`/student/applications/${applicationId}/withdraw`);
      setConfirm(null);
      await load();
      notify(
        'success',
        confirm === 'start'
          ? 'Task started. Your deadline is set by the server.'
          : 'Application withdrawn.',
      );
    } catch (e) {
      if (e.code === 'LATE_START_CONFIRMATION_REQUIRED') {
        setShortenedOffer(e);
        setAcceptShortened(false);
      } else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <LoadingState label="Loading your application…" />;
  if (!application)
    return (
      <StateBlock
        title="Application unavailable"
        tone="error"
        action={
          <button className="sp-button sp-button-secondary" onClick={load}>
            Retry
          </button>
        }
      >
        {error}
      </StateBlock>
    );
  const suspended = application.challengeStatus === 'SUSPENDED' || application.companySuspended,
    started = !['PENDING', 'ACCEPTED', 'WITHDRAWN', 'REJECTED'].includes(application.status),
    deadline = Date.parse(application.individualDeadline),
    deadlinePassed = Number.isFinite(deadline) && deadline <= now;
  const canStart =
    ['PUBLISHED', 'PAUSED'].includes(application.challengeStatus) &&
    Date.parse(application.overallDeadline) - now >= 3600000;
  const canEdit =
    ['IN_PROGRESS', 'SUBMITTED'].includes(application.status) &&
    ['PUBLISHED', 'PAUSED', 'CLOSED'].includes(application.challengeStatus) &&
    Number.isFinite(deadline) &&
    !deadlinePassed &&
    !suspended;
  const isSubmitted = application.status === 'SUBMITTED' || Boolean(submission?.submittedAt);
  const remaining = Math.max(0, deadline - now),
    days = Math.floor(remaining / 86400000),
    hours = Math.floor(remaining / 3600000) % 24,
    minutes = Math.floor(remaining / 60000) % 60,
    seconds = Math.floor(remaining / 1000) % 60;
  return (
    <>
      <button className="sp-back-link" onClick={() => go('/student/applications')}>
        Back to applications
      </button>
      <PageTitle
        eyebrow="YOUR CHALLENGE JOURNEY"
        title={application.roleTitle || 'Challenge application'}
        description={application.companyName}
        action={
          <StatusPill tone={statusTone(application.status)}>
            {prettyStatus(application.status)}
          </StatusPill>
        }
      />
      <StatusFlow status={application.status} />
      {error && (
        <div className="student-alert student-alert-error" role="alert">
          {error}
        </div>
      )}
      {suspended && (
        <div className="student-alert" role="status">
          Company activity is suspended. Your saved work is preserved. Active task time will be
          compensated when an administrator authorizes resumption.
        </div>
      )}
      {application.rejectionReason && (
        <div className="student-alert" role="status">
          Company reason: {application.rejectionReason}
        </div>
      )}
      <div className="sp-application-detail-grid">
        <section className="sp-panel">
          <span className="sp-eyebrow">YOUR TASK</span>
          <h2>{started ? 'Task timeline' : 'Application status'}</h2>
          <p>Applied {formatDate(application.appliedAt, true)}</p>
          {application.startedAt && <p>Started {formatDate(application.startedAt, true)}</p>}
          {application.individualDeadline ? (
            <>
              <strong>
                Individual deadline: {formatDate(application.individualDeadline, true)}
              </strong>
              <p>
                {suspended
                  ? 'Timer on hold during suspension'
                  : deadlinePassed
                    ? 'Deadline passed'
                    : `${days ? `${days}d ` : ''}${hours}h ${minutes}m ${seconds}s remaining`}
              </p>
            </>
          ) : (
            <p>
              Your timer has not started. It begins when you explicitly start your{' '}
              {application.individualTaskDurationDays}-day task.
            </p>
          )}
          <p>Overall final deadline: {formatDate(application.overallDeadline, true)}</p>
          {application.status === 'ACCEPTED' && !canStart && (
            <p className="sp-muted">
              New task starts require an open challenge and at least one hour before the final deadline.
            </p>
          )}
          <div className="ws-actions">
            {application.status === 'ACCEPTED' && (
              <button
                className="sp-button sp-button-primary"
                disabled={suspended || busy || !canStart}
                onClick={() => { setShortenedOffer(null); setAcceptShortened(false); setError(''); setConfirm('start'); }}
              >
                Start task
              </button>
            )}
            {['PENDING', 'ACCEPTED'].includes(application.status) && (
              <button
                className="sp-button sp-button-secondary"
                disabled={suspended || busy}
                onClick={() => setConfirm('withdraw')}
              >
                Withdraw application
              </button>
            )}
            <button className="sp-button sp-button-secondary" disabled={busy} onClick={load}>
              Refresh status
            </button>
          </div>
        </section>
        <section className="sp-panel">
          <span className="sp-eyebrow">COMPANY REVIEW</span>
          <h2>Published result</h2>
          {application.evaluation ? (
            <>
              <strong className="sp-rating">
                {application.evaluation.weightedTotal}
                <small>/100</small>
              </strong>
              <p>{application.evaluation.feedback || 'No written feedback provided.'}</p>
              {application.evaluation.scores?.map((score) => (
                <p key={score.criterionId}>
                  {application.evaluationCriteria?.find((c) => c.id === score.criterionId)?.name ||
                    'Criterion'}
                  : {score.marks}
                </p>
              ))}
            </>
          ) : (
            <StateBlock title="No published evaluation yet">
              The company can evaluate submitted work only after your individual deadline.
            </StateBlock>
          )}
          {application.outcome && (
            <p>
              <StatusPill tone="success">{prettyStatus(application.outcome)}</StatusPill>
            </p>
          )}
        </section>
      </div>
      <section className="sp-panel">
        <span className="sp-eyebrow">CHALLENGE WORKSPACE</span>
        <h2>Problem statement</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>
          {application.taskDescription || application.taskSnippet}
        </p>
        {application.objective && (
          <>
            <h3>Objective</h3>
            <p style={{ whiteSpace: 'pre-wrap' }}>{application.objective}</p>
          </>
        )}
        <h3>Deliverables</h3>
        <p>{application.expectedDeliverables}</p>
        <h3>Submission guidelines</h3>
        <ul>
          <li>
            Project title, solution description, approach and final results are required.
          </li>
          <li>GitHub or project URL, live demo URL and video demonstration are optional.</li>
          {application.allowsTeam && (
            <li>This challenge allows teams: describe your individual contribution.</li>
          )}
          <li>
            Supporting documents: {application.allowedSubmissionFormats?.join(', ')} · up to 10 MB.
          </li>
          <li>
            You can resubmit until your deadline; earlier versions are kept. Your work locks when
            OSF starts its review.
          </li>
          <li>
            Do not include private contact details in shared work unless the task needs them.
          </li>
        </ul>
        <p>
          <strong>Submission status: </strong>
          {submission?.submittedAt
            ? `Submitted · ID ${submission.submissionCode || 'pending'}`
            : started
              ? 'Not submitted yet'
              : 'Workspace opens when you start'}
        </p>
      </section>
      {started ? (
        <SubmissionPanel
          key={application.id}
          application={application}
          submission={submission}
          canEdit={canEdit}
          isSubmitted={isSubmitted}
          onSaved={async () => {
            await load();
            notify('success', 'Your submission was confirmed by the server.');
          }}
        />
      ) : (
        <StateBlock
          title={
            application.status === 'PENDING'
              ? 'Accept this challenge to continue'
              : application.status === 'ACCEPTED'
                ? 'Ready when you are'
                : 'This application is closed'
          }
        >
          {application.status === 'ACCEPTED'
            ? 'Start your task to enable drafts and submissions.'
            : application.status === 'PENDING'
              ? 'Open the challenge and accept it to unlock your workspace.'
              : 'You can follow the current application status above.'}
        </StateBlock>
      )}
      {application.companyEvaluation && (
        <section className="sp-panel" aria-labelledby="company-evaluation-title">
          <span className="sp-eyebrow">COMPANY EVALUATION</span>
          <h2 id="company-evaluation-title">Company evaluation status</h2>
          <p>
            <StatusPill tone={statusTone(application.companyEvaluation.status)}>
              {COMPANY_STAGE_LABELS[application.companyEvaluation.status] ||
                prettyStatus(application.companyEvaluation.status)}
            </StatusPill>
          </p>
          <p>
            <strong>Company: </strong>
            {application.companyEvaluation.companyDisclosed
              ? application.companyEvaluation.companyName
              : 'OSF shares the company name once it is authorised for disclosure.'}
          </p>
          {application.companyEvaluation.discussion && (
            <div className="student-alert" role="status">
              <strong>Interview or discussion: </strong>
              {application.companyEvaluation.discussion}
            </div>
          )}
          {application.companyEvaluation.status === 'SELECTED' && (
            <p>
              <strong>Opportunity: </strong>
              {application.companyEvaluation.opportunity ||
                'OSF will share the opportunity details with you.'}
            </p>
          )}
          <p className="sp-muted">OSF manages every status in this stage.</p>
        </section>
      )}
      <CrossQuestions applicationId={application.id} notify={notify} />
      <StudentFeedback applicationId={application.id} />
      {confirm && (
        <Confirm
          title={confirm === 'start' ? 'Start your task now?' : 'Withdraw this application?'}
          busy={busy}
          confirmDisabled={confirm === 'start' && (!canStart || (Boolean(shortenedOffer) && !acceptShortened))}
          onCancel={() => setConfirm(null)}
          onConfirm={act}
        >
          <p>
            {confirm === 'start'
              ? `Your ${application.individualTaskDurationDays}-day timer begins after the server confirms this action. Your effective deadline is ${formatDate(new Date(Math.min(now + application.individualTaskDurationDays * 86400000, Date.parse(application.overallDeadline))).toISOString(), true)}. If less time remains, you receive only that remaining time.`
              : 'You can withdraw only before starting. Your participant place is released and you cannot accept this challenge again.'}
          </p>
          {confirm === 'start' && shortenedOffer && <>
            <p>The normal duration is {shortenedOffer.normalDurationDays} days. The server offers {shortenedOffer.grantedHours.toFixed(2)} hours, ending {formatDate(shortenedOffer.grantedDeadline, true)}.</p>
            <label><input type="checkbox" checked={acceptShortened} onChange={e => setAcceptShortened(e.target.checked)} /> I accept the shortened task window.</label>
          </>}
          {error && <p role="alert">{error}</p>}
        </Confirm>
      )}
    </>
  );
}

// FRD section 10: where the student is in the flow. Colour, an icon and a text state mark every step,
// so colour is never the only signal.
const FLOW = [
  'Available',
  'Accepted',
  'In progress',
  'Submitted',
  'Under review',
  'Cross-questioning (if required)',
  'Shortlisted / not shortlisted',
  'Company evaluation',
  'Final outcome',
];
const FLOW_AT = {
  PENDING: 0,
  ACCEPTED: 1,
  WITHDRAWN: 1,
  IN_PROGRESS: 2,
  EXPIRED: 2,
  SUBMITTED: 3,
  UNDER_REVIEW: 4,
  CROSS_QUESTIONING: 5,
  SHORTLISTED: 6,
  NOT_SHORTLISTED: 6,
  PENDING_COMPANY_EVALUATION: 7,
  UNDER_COMPANY_REVIEW: 7,
  FURTHER_DISCUSSION_REQUIRED: 7,
  SELECTED: 8,
  NOT_SELECTED: 8,
};
const FLOW_STOPPED = ['WITHDRAWN', 'EXPIRED', 'REJECTED', 'NOT_SHORTLISTED', 'NOT_SELECTED'];
function StatusFlow({ status }) {
  const at = FLOW_AT[status] ?? 0,
    stopped = FLOW_STOPPED.includes(status),
    finished = status === 'SELECTED';
  return (
    <nav className="sp-flow" aria-label="Challenge status flow">
      <ol>
        {FLOW.map((name, i) => {
          const state =
            i < at || (i === at && finished)
              ? 'done'
              : i === at
                ? stopped
                  ? 'stopped'
                  : 'current'
                : 'upcoming';
          const text = {
            done: 'Done',
            current: 'Current stage',
            stopped: prettyStatus(status),
            upcoming: 'Upcoming',
          }[state];
          return (
            <li
              key={name}
              className={`sp-flow-step is-${state}`}
              aria-current={state === 'current' || state === 'stopped' ? 'step' : undefined}
            >
              <span className="sp-flow-mark" aria-hidden="true">
                {state === 'done' ? '✓' : state === 'stopped' ? '!' : i + 1}
              </span>
              <span className="sp-flow-name">{name}</span>
              <span className="sp-flow-state">{text}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// FRD section 7: OSF questions about this submission. Hidden entirely when OSF asked none.
// Typed answers are kept in sessionStorage so a session expiry mid-answer loses nothing.
function CrossQuestions({ applicationId, notify }) {
  const req = useRequest(`/student/applications/${applicationId}/questions`, () =>
    studentApi.questions(applicationId),
  );
  const rounds = req.data?.rounds || [];
  if (!rounds.length) return null;
  return (
    <section className="sp-panel" aria-labelledby="osf-questions-title">
      <span className="sp-eyebrow">CROSS-QUESTIONING</span>
      <h2 id="osf-questions-title">Questions from OSF</h2>
      {rounds.map((round) => (
        <QuestionRound
          key={round.id}
          applicationId={applicationId}
          round={round}
          onSaved={() => {
            req.refresh?.();
            notify('success', 'Your answers were saved and sent to OSF.');
          }}
        />
      ))}
    </section>
  );
}

// §3 Module 2 / Item 3: OSF-written feedback on this submission. Shown only once published —
// nothing is rendered while it is still a draft, same as no "pending" placeholder was asked for.
function StudentFeedback({ applicationId }) {
  const req = useRequest(`/student/applications/${applicationId}/feedback`, () =>
    studentApi.feedback(applicationId),
  );
  if (!req.data?.published) return null;
  return (
    <section className="sp-panel" aria-labelledby="osf-feedback-title">
      <span className="sp-eyebrow">OSF FEEDBACK</span>
      <h2 id="osf-feedback-title">Feedback from OSF</h2>
      <p style={{ whiteSpace: 'pre-wrap' }}>{req.data.feedback}</p>
    </section>
  );
}

function QuestionRound({ applicationId, round, onSaved }) {
  const key = `osf-answers-${round.id}`;
  const [answers, setAnswers] = useState(() => {
    try {
      return { ...round.answers, ...JSON.parse(sessionStorage.getItem(key) || '{}') };
    } catch {
      return { ...round.answers };
    }
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(!round.submittedAt);
  const ids = Object.fromEntries(round.questions.map((q) => [q.id, `answer-${round.id}-${q.id}`]));
  const change = (id, value) => {
    setAnswers((current) => {
      const next = { ...current, [id]: value };
      sessionStorage.setItem(key, JSON.stringify(next));
      return next;
    });
    setErrors((current) => ({ ...current, [id]: '' }));
  };
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const missing = Object.fromEntries(
      round.questions
        .filter((q) => !String(answers[q.id] || '').trim())
        .map((q) => [q.id, 'Answer this question.']),
    );
    setErrors(missing);
    setError('');
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      await studentApi.answerQuestions(applicationId, round.id, answers);
      sessionStorage.removeItem(key);
      setEditing(false);
      onSaved();
    } catch (e) {
      const { mine } = fieldErrors(e, round.questions.map((q) => q.id));
      setErrors(mine);
      if (!Object.keys(mine).length) setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="sp-question-round">
      <h3>
        Round {round.round} · respond by {formatDate(round.responseDeadline, true)}
      </h3>
      {round.submittedAt && (
        <p className="sp-muted">
          Answers recorded {formatDate(round.updatedAt || round.submittedAt, true)}.
          {round.editable ? ' You can still change them before the deadline.' : ''}
        </p>
      )}
      {round.editable && editing ? (
        <form onSubmit={submit} noValidate>
          <ErrorSummary errors={errors} ids={ids} />
          {round.questions.map((q, i) => (
            <FormField
              key={q.id}
              id={ids[q.id]}
              name={q.id}
              label={`${i + 1}. ${q.text}`}
              as="textarea"
              rows={4}
              max={5000}
              required
              value={answers[q.id] || ''}
              error={errors[q.id]}
              onChange={(e) => change(q.id, e.target.value)}
            />
          ))}
          {error && (
            <div className="student-alert student-alert-error" role="alert">
              {error}
            </div>
          )}
          <button className="sp-button sp-button-primary" type="submit" disabled={busy}>
            {busy ? 'Submitting…' : round.submittedAt ? 'Update response' : 'Submit response'}
          </button>
        </form>
      ) : (
        <>
        <dl className="sp-submission-fields">
          {round.questions.map((q, i) => (
            <div key={q.id}>
              <dt>
                {i + 1}. {q.text}
              </dt>
              <dd style={{ whiteSpace: 'pre-wrap' }}>
                {round.answers[q.id] ||
                  (round.editable ? 'Not answered yet.' : 'No answer was recorded before the deadline.')}
              </dd>
            </div>
          ))}
        </dl>
          {round.editable && (
            <button
              className="sp-button sp-button-secondary"
              type="button"
              onClick={() => setEditing(true)}
            >
              Edit answers
            </button>
          )}
        </>
      )}
    </div>
  );
}

// FRD section 5: the nine fields. GitHub, live demo and video are optional; Individual
// Contribution appears and is required only when the challenge allows team participation.
const WORK_FIELDS = [
  'projectTitle',
  'solutionDescription',
  'approach',
  'finalResults',
  'githubUrl',
  'deployedUrl',
  'videoUrl',
  'individualContribution',
  'supportingInformation',
];
const REQUIRED_WORK = ['projectTitle', 'solutionDescription', 'approach', 'finalResults'];
const WORK_LABELS = {
  projectTitle: 'Project title',
  solutionDescription: 'Solution description',
  approach: 'Approach or methodology',
  finalResults: 'Final results',
  githubUrl: 'GitHub or project URL',
  deployedUrl: 'Live demo URL',
  videoUrl: 'Video demonstration URL',
  individualContribution: 'Individual contribution',
  supportingInformation: 'Supporting information',
};
const emptyWork = () => ({
  ...Object.fromEntries(WORK_FIELDS.map((key) => [key, ''])),
  fileReference: '',
});
// Mirrors the server rules so the student sees each problem before sending; the server stays authoritative.
function checkWork(form, allowsTeam) {
  const errors = {};
  for (const key of [...REQUIRED_WORK, ...(allowsTeam ? ['individualContribution'] : [])])
    if (!String(form[key] || '').trim()) errors[key] = `Enter the ${WORK_LABELS[key].toLowerCase()}.`;
  for (const key of ['githubUrl', 'deployedUrl', 'videoUrl'])
    if (!validUrl(form[key])) errors[key] = `${WORK_LABELS[key]} must be an HTTP or HTTPS URL.`;
  return errors;
}

function SubmissionPanel({ application, submission, canEdit, isSubmitted, onSaved }) {
  const allowsTeam = Boolean(application.allowsTeam);
  const workIds = Object.fromEntries(WORK_FIELDS.map((key) => [key, `work-${key}`]));
  const [form, setForm] = useState(emptyWork);
  const [fieldErrs, setFieldErrs] = useState({});
  const [fileName, setFileName] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const fileUpload = useUpload();
  const uploading = fileUpload.busy;
  const [downloading, setDownloading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const draftTimer = useRef(null);
  const lastDraft = useRef('');
  const draftKey = (form) => JSON.stringify(WORK_FIELDS.map((key) => form[key]));
  useEffect(() => {
    const loaded = {
      ...Object.fromEntries(WORK_FIELDS.map((key) => [key, submission?.[key] || ''])),
      fileReference: submission?.fileReference || '',
    };
    lastDraft.current = draftKey(loaded);
    setForm(loaded);
    setFileName(submission?.file?.name || '');
  }, [submission?.id, submission?.updatedAt, submission?.fileReference, submission?.file?.name]);

  // Debounced (1.5s) draft autosave; failures are swallowed so they can never block or poison a later full submit.
  const autosaveActive = canEdit && !isSubmitted && application.status === 'IN_PROGRESS';
  useEffect(() => {
    if (!autosaveActive || saving) return undefined;
    const key = draftKey(form);
    if (
      key === lastDraft.current ||
      !validUrl(form.githubUrl) ||
      !validUrl(form.deployedUrl) ||
      !validUrl(form.videoUrl)
    )
      return undefined;
    draftTimer.current = window.setTimeout(() => {
      draftTimer.current = null;
      setDraftNote('Saving draft…');
      studentApi.saveDraft(application.id, form).then(
        () => {
          lastDraft.current = key;
          setDraftNote('Draft saved.');
        },
        () => setDraftNote('Draft not saved. Your work stays here; submit still works.'),
      );
    }, 1500);
    return () => {
      if (draftTimer.current) {
        window.clearTimeout(draftTimer.current);
        draftTimer.current = null;
      }
    };
  }, [draftKey(form), autosaveActive, saving]);

  async function download() {
    setError('');
    setSaved('');
    setDownloading(true);
    try {
      const result = await studentApi.downloadFile(application.id);
      const objectUrl = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (downloadError) {
      setError(errorMessage(downloadError));
    } finally {
      setDownloading(false);
    }
  }

  async function upload() {
    if (!selectedFile) return setError('Choose a file before uploading.');
    if (selectedFile.size > 10 * 1024 * 1024) return setError('Files must be 10 MB or smaller.');
    const extension = `.${selectedFile.name.split('.').pop()?.toLowerCase() || ''}`;
    const allowed = {
      '.pdf': ['application/pdf'],
      '.txt': ['text/plain'],
      '.zip': ['application/zip', 'application/x-zip-compressed'],
      '.png': ['image/png'],
      '.jpg': ['image/jpeg'],
      '.jpeg': ['image/jpeg'],
    };
    if (
      !allowed[extension] ||
      (selectedFile.type && !allowed[extension].includes(selectedFile.type))
    )
      return setError('Choose a matching PDF, TXT, ZIP, PNG or JPG file.');
    setError('');
    setSaved('');
    try {
      const result = await fileUpload.run((options) =>
        studentApi.uploadFile(application.id, selectedFile, options),
      );
      if (!result) return;
      setForm((current) => ({ ...current, fileReference: result.file.id }));
      setFileName(result.file.name);
      setSelectedFile(null);
      setSaved('File uploaded and ready to include in your submission.');
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    }
  }
  async function submit(event) {
    event.preventDefault();
    setError('');
    setSaved('');
    const problems = checkWork(form, allowsTeam);
    setFieldErrs(problems);
    if (Object.keys(problems).length) return;
    if (draftTimer.current) {
      window.clearTimeout(draftTimer.current);
      draftTimer.current = null;
    }
    setSaving(true);
    try {
      const result = await studentApi.submitWork(application.id, form);
      await onSaved(result.submission);
    } catch (submitError) {
      const { mine, rest } = fieldErrors(submitError, [...WORK_FIELDS, 'fileReference']);
      setFieldErrs(mine);
      if (!Object.keys(mine).length || Object.keys(rest).length) setError(errorMessage(submitError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="sp-panel sp-submission-panel">
      <div className="sp-panel-heading">
        <div>
          <span className="sp-eyebrow">TASK DELIVERY</span>
          <h2>{isSubmitted ? 'Your submission' : 'Submit your work'}</h2>
        </div>
        {isSubmitted && (
          <StatusPill tone="success">
            Submitted {formatDate(submission?.submittedAt || application.submission?.submittedAt)}
          </StatusPill>
        )}
      </div>
      {submission ? (
        <div className="sp-existing-submission">
          <div>
            <strong>{isSubmitted ? 'Current submission' : 'Saved draft'}</strong>
            <span>Updated {formatDate(submission.updatedAt || submission.submittedAt, true)}</span>
            {submission.submissionCode && (
              <span>
                Submission ID <strong className="tabular-nums">{submission.submissionCode}</strong>
              </span>
            )}
          </div>
          {submission.projectTitle && <h3>{submission.projectTitle}</h3>}
          <dl className="sp-submission-fields">
            {['solutionDescription', 'approach', 'finalResults', 'individualContribution']
              .filter((key) => submission[key])
              .map((key) => (
                <div key={key}>
                  <dt>{WORK_LABELS[key]}</dt>
                  <dd style={{ whiteSpace: 'pre-wrap' }}>{submission[key]}</dd>
                </div>
              ))}
          </dl>
          <div className="sp-submission-links">
            {submission.githubUrl && (
              <a href={submission.githubUrl} target="_blank" rel="noreferrer">
                GitHub repository <StudentIcon name="arrow" size={14} />
              </a>
            )}
            {submission.deployedUrl && (
              <a href={submission.deployedUrl} target="_blank" rel="noreferrer">
                Live demo <StudentIcon name="arrow" size={14} />
              </a>
            )}
            {submission.videoUrl && (
              <a href={submission.videoUrl} target="_blank" rel="noreferrer">
                Video demonstration <StudentIcon name="arrow" size={14} />
              </a>
            )}
            {submission.fileReference && (
              <div className="sp-uploaded-file">
                <StudentIcon name="file" size={16} />
                <span>{submission.file?.name || fileName || 'Uploaded file'}</span>
                {submission.file ? (
                  <button
                    className="sp-button sp-button-secondary"
                    type="button"
                    onClick={download}
                    disabled={downloading}
                  >
                    {downloading ? 'Downloading…' : 'Download'}
                  </button>
                ) : (
                  <StatusPill tone="warning">Unavailable</StatusPill>
                )}
              </div>
            )}
            {submission.supportingInformation && <p>{submission.supportingInformation}</p>}
          </div>
        </div>
      ) : (
        <p className="sp-muted">
          Describe your project, approach and results. Links, a video and supporting documents are
          optional.
        </p>
      )}
      {!canEdit ? (
        <StateBlock
          title={
            !['IN_PROGRESS', 'SUBMITTED', 'EXPIRED'].includes(application.status)
              ? 'Your submission is with OSF'
              : isSubmitted
                ? 'Your task deadline has passed'
                : 'This task can no longer be submitted'
          }
        >
          {!['IN_PROGRESS', 'SUBMITTED', 'EXPIRED'].includes(application.status)
            ? 'OSF is evaluating your work, so it is locked. Earlier versions are kept.'
            : 'Existing submission and review details remain available above.'}
        </StateBlock>
      ) : (
        <form className="sp-submission-form" onSubmit={submit}>
          <ErrorSummary errors={fieldErrs} ids={workIds} />
          <div className="sp-form-grid">
            {[
              ['projectTitle', { max: 200 }],
              ['solutionDescription', { as: 'textarea', rows: 5, max: 10000 }],
              ['approach', { as: 'textarea', rows: 4, max: 10000 }],
              ['finalResults', { as: 'textarea', rows: 4, max: 10000 }],
              ['githubUrl', { type: 'url', max: 2048, placeholder: 'https://github.com/…' }],
              ['deployedUrl', { type: 'url', max: 2048, placeholder: 'https://…' }],
              ['videoUrl', { type: 'url', max: 2048, placeholder: 'https://…' }],
              ...(allowsTeam
                ? [['individualContribution', { as: 'textarea', rows: 4, max: 5000 }]]
                : []),
              [
                'supportingInformation',
                {
                  as: 'textarea',
                  rows: 3,
                  max: 5000,
                  placeholder: 'Anything OSF should know about your work.',
                },
              ],
            ].map(([key, props]) => (
              <div
                key={key}
                className={props.as === 'textarea' ? 'sp-field-full' : undefined}
              >
                <FormField
                  id={workIds[key]}
                  name={key}
                  label={WORK_LABELS[key]}
                  required={
                    REQUIRED_WORK.includes(key) || (allowsTeam && key === 'individualContribution')
                  }
                  hint={
                    ['githubUrl', 'deployedUrl', 'videoUrl'].includes(key) ? 'Optional' : undefined
                  }
                  value={form[key]}
                  error={fieldErrs[key]}
                  validate={
                    ['githubUrl', 'deployedUrl', 'videoUrl'].includes(key)
                      ? (v) => (validUrl(v) ? '' : `${WORK_LABELS[key]} must be an HTTP or HTTPS URL.`)
                      : undefined
                  }
                  onChange={(event) => {
                    const value = event.target.value;
                    setForm((current) => ({ ...current, [key]: value }));
                    setFieldErrs((current) => ({ ...current, [key]: '' }));
                  }}
                  {...props}
                />
              </div>
            ))}
          </div>
          <div className="sp-upload-row">
            <label className="sp-field">
              <span>Supporting documents</span>
              <input
                type="file"
                accept=".pdf,.txt,.zip,.png,.jpg,.jpeg,application/pdf,text/plain,application/zip,image/png,image/jpeg"
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] || null);
                  setError('');
                }}
              />
              <small>PDF, TXT, ZIP, PNG or JPG · up to 10 MB</small>
            </label>
            <button
              className="sp-button sp-button-secondary"
              type="button"
              onClick={upload}
              disabled={!selectedFile || uploading}
            >
              {uploading ? 'Uploading…' : 'Upload file'}
            </button>
          </div>
          <UploadStatus upload={fileUpload} label="Uploading file" />
          {form.fileReference && (
            <div className="sp-uploaded-file">
              <StudentIcon name="file" size={16} />
              <span>{fileName || 'Uploaded file'}</span>
              <button
                className="sp-button sp-button-secondary"
                type="button"
                onClick={download}
                disabled={downloading}
              >
                {downloading ? 'Downloading…' : 'Download'}
              </button>
              <StatusPill tone="success">Ready</StatusPill>
            </div>
          )}
          {error && (
            <div className="student-alert student-alert-error" role="alert">
              {error}
            </div>
          )}
          {saved && (
            <div className="student-alert student-alert-success" role="status">
              {saved}
            </div>
          )}
          <div className="sp-form-actions">
            <span>{draftNote || 'OSF confirms the submission after the server accepts it.'}</span>
            <button
              className="sp-button sp-button-primary"
              type="submit"
              disabled={saving || uploading}
            >
              {saving ? 'Submitting…' : isSubmitted ? 'Update submission' : 'Submit work'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function SkillVerificationPage({ go }) {
  const req = useRequest('/student/assessments', async () => {
    const [assessmentResult, attemptResult] = await Promise.all([
      studentApi.assessments(),
      studentApi.attempts(),
    ]);
    return {
      assessments: assessmentResult.assessments || [],
      attempts: attemptResult.attempts || [],
    };
  });

  return (
    <>
      <PageTitle
        eyebrow="SHOW WHAT YOU KNOW"
        title="Skill verification"
        description="Attempt company-created assessments and follow the manual review from your workspace."
      />
      <Region state={req} shape="cards" count={3}>
        {({ assessments, attempts }) => {
          const attemptsByAssessment = Object.fromEntries(
            attempts.map((attempt) => [attempt.assessmentId, attempt]),
          );
          const available = [...assessments];
          for (const attempt of attempts) {
            if (!available.some((assessment) => assessment.id === attempt.assessmentId))
              available.push({
                id: attempt.assessmentId,
                title: attempt.assessmentTitle,
                relatedSkill: 'Previous assessment',
                durationMinutes: attempt.durationMinutes,
                status: attempt.assessmentStatus,
              });
          }
          if (!available.length) {
            return (
              <StateEmpty title="No assessments are available yet">
                Published company assessments will appear here.
              </StateEmpty>
            );
          }
          return (
            <div className="sp-assessment-grid">
              {available.map((assessment) => {
                const attempt = attemptsByAssessment[assessment.id];
                return (
                  <article className="sp-assessment-card" key={assessment.id}>
                    <div className="sp-assessment-icon">
                      <StudentIcon name="medal" size={20} />
                    </div>
                    <div className="sp-assessment-head">
                      <span className="sp-chip">{assessment.relatedSkill}</span>
                      {attempt && (
                        <StatusPill tone={statusTone(attempt.status)}>
                          {prettyStatus(attempt.status)}
                        </StatusPill>
                      )}
                      {assessment.status === 'CLOSED' && <StatusPill>Closed</StatusPill>}
                    </div>
                    <h2>{assessment.title}</h2>
                    <p>
                      {assessment.description ||
                        (assessment.status === 'CLOSED'
                          ? 'This assessment is closed to new attempts. Your history and review remain available.'
                          : 'A company-created assessment to demonstrate your skills.')}
                    </p>
                    <div className="sp-assessment-meta">
                      <span>
                        {assessment.durationMinutes
                          ? `${assessment.durationMinutes} min`
                          : 'No time limit'}
                      </span>
                      <span>Manual company review</span>
                    </div>
                    <button
                      className="sp-button sp-button-secondary sp-card-action"
                      onClick={() =>
                        go(`/student/assessments/${encodeURIComponent(assessment.id)}`)
                      }
                    >
                      {attempt?.status === 'IN_PROGRESS'
                        ? 'Continue attempt'
                        : attempt
                          ? 'View attempt'
                          : 'View assessment'}{' '}
                      <StudentIcon name="arrow" size={15} />
                    </button>
                  </article>
                );
              })}
            </div>
          );
        }}
      </Region>
    </>
  );
}

export function AssessmentPage({ assessmentId, go, notify }) {
  const [assessment, setAssessment] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saveState, setSaveState] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(null);
  const answersRef = useRef({});
  const saveQueue = useRef(Promise.resolve());
  const saveSequence = useRef(0);
  const expiryRefresh = useRef(false);
  const monotonicDeadline = useRef(null);

  function acceptAttempt(nextAttempt) {
    setAttempt(nextAttempt);
    monotonicDeadline.current =
      nextAttempt?.expiresAt && nextAttempt?.serverNow
        ? performance.now() +
          Math.max(0, Date.parse(nextAttempt.expiresAt) - Date.parse(nextAttempt.serverNow))
        : null;
  }

  async function load() {
    setLoading(true);
    setError('');
    setAttempt(null);
    setAssessment(null);
    setAnswers({});
    answersRef.current = {};
    monotonicDeadline.current = null;
    saveQueue.current = Promise.resolve();
    saveSequence.current = 0;
    expiryRefresh.current = false;
    try {
      const result = await studentApi.assessment(assessmentId);
      setAssessment(result.assessment);
      const attemptResult = await studentApi.attempts();
      const existing = (attemptResult.attempts || []).find(
        (item) => item.assessmentId === assessmentId,
      );
      if (existing) {
        const fullAttempt = await studentApi.attempt(existing.id);
        acceptAttempt(fullAttempt.attempt);
        const savedAnswers = Object.fromEntries(
          (fullAttempt.attempt.questions || [])
            .filter((question) => question.selectedOption)
            .map((question) => [question.id, question.selectedOption]),
        );
        answersRef.current = savedAnswers;
        setAnswers(savedAnswers);
        setSaveState('');
      }
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, [assessmentId]);
  useEffect(() => {
    if (!attempt?.durationMinutes || !attempt.startedAt || attempt.status !== 'IN_PROGRESS') {
      setSecondsLeft(null);
      return undefined;
    }
    const update = () => {
      const deadline =
        monotonicDeadline.current ??
        Date.parse(attempt.startedAt) + attempt.durationMinutes * 60000;
      const currentTime = monotonicDeadline.current == null ? Date.now() : performance.now();
      const remaining = Math.max(0, Math.ceil((deadline - currentTime) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !expiryRefresh.current) {
        expiryRefresh.current = true;
        studentApi
          .attempt(attempt.id)
          .then((result) => acceptAttempt(result.attempt))
          .catch((loadError) => setError(errorMessage(loadError)));
      }
    };
    expiryRefresh.current = false;
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [attempt?.id, attempt?.startedAt, attempt?.durationMinutes, attempt?.status]);

  // Re-sync with the server clock/state whenever the tab regains attention (timers throttle in background tabs).
  useEffect(() => {
    if (!attempt?.id || attempt.status !== 'IN_PROGRESS') return undefined;
    const resync = () => {
      if (document.visibilityState !== 'hidden')
        studentApi
          .attempt(attempt.id)
          .then((result) => acceptAttempt(result.attempt))
          .catch(() => {});
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
    };
  }, [attempt?.id, attempt?.status]);

  function selectAnswer(questionId, selectedOption) {
    const snapshot = { ...answersRef.current, [questionId]: selectedOption };
    answersRef.current = snapshot;
    setAnswers(snapshot);
    const sequence = ++saveSequence.current;
    setSaveState('saving');
    setError('');
    const pending = saveQueue.current
      .catch(() => {})
      .then(() =>
        studentApi.saveAnswers(
          attempt.id,
          Object.entries(snapshot).map(([id, option]) => ({
            questionId: id,
            selectedOption: option,
          })),
        ),
      );
    saveQueue.current = pending.then(
      (result) => {
        acceptAttempt(result.attempt);
        if (sequence === saveSequence.current) setSaveState('saved');
        return result;
      },
      (saveError) => {
        if (sequence === saveSequence.current) {
          setSaveState('error');
          setError(`Answer not saved: ${errorMessage(saveError)}`);
        }
        if (saveError.status === 409)
          studentApi
            .attempt(attempt.id)
            .then((result) => acceptAttempt(result.attempt))
            .catch(() => {});
        throw saveError;
      },
    );
    saveQueue.current.catch(() => {});
  }

  async function start() {
    setBusy(true);
    setError('');
    try {
      const result = await studentApi.startAttempt(assessmentId);
      acceptAttempt(result.attempt);
      setAnswers({});
      answersRef.current = {};
    } catch (startError) {
      setError(startError.message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await saveQueue.current.catch(() => {});
      const result = await studentApi.submitAnswers(
        attempt.id,
        Object.entries(answersRef.current).map(([questionId, selectedOption]) => ({
          questionId,
          selectedOption,
        })),
      );
      acceptAttempt(result.attempt);
      notify('success', 'Your answers were submitted for company review.');
    } catch (submitError) {
      setError(errorMessage(submitError));
      if (submitError.status === 409) {
        const refreshed = await studentApi.attempt(attempt.id).catch(() => null);
        if (refreshed) acceptAttempt(refreshed.attempt);
        else await load();
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading assessment…" />;
  if (error && !assessment)
    return (
      <>
        <PageTitle eyebrow="SKILL VERIFICATION" title="Assessment unavailable" />
        <StateBlock
          title="This assessment couldn’t be opened"
          tone="error"
          action={
            <button className="sp-button sp-button-secondary" onClick={() => go('/student/skills')}>
              Back to assessments
            </button>
          }
        >
          {error}
        </StateBlock>
      </>
    );
  const submitted = attempt && ['SUBMITTED', 'REVIEWED'].includes(attempt.status);
  const attemptExpired = attempt?.status === 'EXPIRED';
  const expired = secondsLeft === 0;
  return (
    <>
      <button className="sp-back-link" onClick={() => go('/student/skills')}>
        ← Skill verification
      </button>
      <PageTitle
        eyebrow={assessment.relatedSkill}
        title={assessment.title}
        description={assessment.description || 'Company-created multiple-choice assessment.'}
        action={
          assessment.durationMinutes ? (
            <StatusPill tone="info">{assessment.durationMinutes} minutes</StatusPill>
          ) : (
            <StatusPill>No timer</StatusPill>
          )
        }
      />
      {assessment.instructions && (
        <div className="sp-panel sp-instructions">
          <span className="sp-eyebrow">INSTRUCTIONS</span>
          <p>{assessment.instructions}</p>
        </div>
      )}
      {error && (
        <div className="student-alert student-alert-error" role="alert">
          {error}
        </div>
      )}
      {!attempt ? (
        <div className="sp-panel sp-assessment-start">
          <div className="sp-assessment-icon">
            <StudentIcon name="medal" size={22} />
          </div>
          <div>
            <h2>{assessment.status === 'CLOSED' ? 'Assessment closed' : 'Ready to begin?'}</h2>
            <p>
              {assessment.status === 'CLOSED'
                ? 'This assessment is no longer available for new attempts.'
                : 'This assessment allows one attempt. Your answers will be reviewed manually by the company. Correct answers and automatic scores are not shown.'}
            </p>
          </div>
          {assessment.status === 'PUBLISHED' && (
            <button className="sp-button sp-button-primary" onClick={start} disabled={busy}>
              {busy ? 'Starting…' : 'Start assessment'} <StudentIcon name="arrow" size={16} />
            </button>
          )}
        </div>
      ) : attemptExpired ? (
        <section className="sp-panel sp-attempt-result">
          <div className="sp-panel-heading">
            <div>
              <span className="sp-eyebrow">YOUR ATTEMPT</span>
              <h2>Time expired</h2>
            </div>
            <StatusPill tone="warning">Expired</StatusPill>
          </div>
          <StateBlock title="This attempt expired before submission">
            Answers saved before the deadline remain on your attempt. You can review the attempt
            here, but it cannot be edited or submitted.
          </StateBlock>
        </section>
      ) : submitted ? (
        <section className="sp-panel sp-attempt-result">
          <div className="sp-panel-heading">
            <div>
              <span className="sp-eyebrow">YOUR ATTEMPT</span>
              <h2>{prettyStatus(attempt.status)}</h2>
            </div>
            <StatusPill tone={statusTone(attempt.status)}>
              {prettyStatus(attempt.status)}
            </StatusPill>
          </div>
          <p>
            Submitted {formatDate(attempt.submittedAt, true)}. Correct answers are not displayed.
          </p>
          {attempt.reviewStatus === 'REVIEWED' ? (
            <div className="sp-review-card">
              <div className="sp-review-top">
                {attempt.manualScore != null && (
                  <strong className="sp-rating">
                    {attempt.manualScore}
                    <small>/100</small>
                  </strong>
                )}
                <StatusPill tone="success">Reviewed</StatusPill>
              </div>
              <p>{attempt.companyFeedback || 'The company did not leave written feedback.'}</p>
              {attempt.reviewedAt && <small>Reviewed {formatDate(attempt.reviewedAt, true)}</small>}
            </div>
          ) : (
            <StateBlock title="Waiting for company review">
              Your attempt has been submitted. A score or feedback will appear here when the company
              adds its manual review.
            </StateBlock>
          )}
        </section>
      ) : (
        <form className="sp-panel sp-attempt-form" onSubmit={submit}>
          <div className="sp-panel-heading">
            <div>
              <span className="sp-eyebrow">YOUR ATTEMPT</span>
              <h2>Answer the questions</h2>
            </div>
            {secondsLeft != null && (
              <StatusPill tone={expired ? 'warning' : 'info'}>
                {expired
                  ? 'Checking expiry…'
                  : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')} remaining`}
              </StatusPill>
            )}
          </div>
          <p className="sp-muted">
            Choose one option for each question. Your score is not calculated automatically.
          </p>
          {attempt.questions.map((question, index) => (
            <fieldset className="sp-question" key={question.id} disabled={expired || busy}>
              <legend>
                <span>Question {index + 1}</span>
                {question.questionText}
              </legend>
              {['A', 'B', 'C', 'D'].map((option) => (
                <label
                  className={`sp-option ${answers[question.id] === option ? 'is-selected' : ''}`}
                  key={option}
                >
                  <input
                    type="radio"
                    name={question.id}
                    value={option}
                    checked={answers[question.id] === option}
                    onChange={() => selectAnswer(question.id, option)}
                  />
                  <span className="sp-option-letter">{option}</span>
                  <span>{question[`option${option}`]}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="sp-form-actions">
            <span>
              {saveState === 'saving'
                ? 'Saving answers…'
                : saveState === 'saved'
                  ? 'All answers saved.'
                  : saveState === 'error'
                    ? 'Some answers need to be saved again.'
                    : 'Answers save automatically while you work.'}
            </span>
            <button
              className="sp-button sp-button-primary"
              type="submit"
              disabled={busy || expired || saveState === 'saving'}
            >
              {busy ? 'Submitting…' : 'Submit answers'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
