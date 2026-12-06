import React, { useState } from 'react';
import './Overview.css';
import { useResource } from '../../workspace/api.js';
import { Field, formatDate } from '../StudentUI.jsx';
import {
  PageHeading,
  SkeletonRegion,
  EmptyState,
  ErrorState,
  SeverityBadge,
} from './Primitives.jsx';
import { Icon } from './Icon.jsx';
import { BarChart, ProgressRing } from './charts/Charts.jsx';
import {
  defaultRange,
  previousPeriod,
  profileStrength,
  recommendChallenges,
  deadlineState,
  focusProfileField,
  readable,
  DAY,
} from './data.mjs';
import { useCount } from './motion.js';

function Region({ state, children }) {
  return state.loading ? (
    <SkeletonRegion />
  ) : state.error ? (
    <ErrorState retry={state.refresh}>{state.error.message}</ErrorState>
  ) : (
    children(state.data)
  );
}
function Stat({ title, value, icon, previous, compare, go }) {
  const number = useCount(value);
  const delta = previous
    ? `${value === previous ? '' : value > previous ? '+' : ''}${Math.round(((value - previous) / previous) * 100)}% vs previous period`
    : value
      ? `${value} more than previous period`
      : 'No change vs previous period';
  return (
    <button
      className="spm-card spm-stat spm-hover-card"
      onClick={go}
      aria-label={`${title}: ${value}`}
      data-value={value}
    >
      <span className="spm-stat-top">
        <span>{title}</span>
        <span className="spm-stat-icon">
          <Icon name={icon} size={19} />
        </span>
      </span>
      <strong>{number}</strong>
      {compare && <small className="spm-stat-trend">{delta}</small>}
    </button>
  );
}
function Panel({ title, action, children, className = '' }) {
  return (
    <section className={`spm-card ${className}`}>
      <div className="spm-panel-heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export default function Overview({ profile, go }) {
  const [range, setRange] = useState(defaultRange),
    valid = Boolean(range.from && range.to && Number.isFinite(Date.parse(range.from)) && Number.isFinite(Date.parse(range.to)) && range.from <= range.to),
    safe = valid ? range : defaultRange();
  const query = new URLSearchParams(safe),
    prior = previousPeriod(safe.from, safe.to);
  const state = useResource(`/student/dashboard?${query}`),
    previous = useResource(
      `/student/dashboard?${new URLSearchParams({ from: prior.from, to: prior.to })}`,
    );
  const applications = useResource('/student/applications'),
    challenges = useResource('/challenges');
  const strength = profileStrength(profile),
    recommended = recommendChallenges(
      challenges.data?.challenges,
      profile?.skills,
      applications.data?.applications,
    );
  const apps = applications.data?.applications || [],
    byId = new Map(apps.map((a) => [a.id, a]));
  return (
    <>
      <PageHeading
        eyebrow="OVERVIEW"
        title="Your next chapter starts here."
        description="Your applications, next steps and steady progress, all in one place."
        action={
          <button className="sp-button" onClick={() => go('/student/challenges')}>
            Explore challenges
            <Icon name="arrow" size={17} />
          </button>
        }
      />
      <div className="spm-range">
        <div>
          <strong>Your progress, in focus</strong>
          <p>Counts and charts follow the date you applied. Activity shows your latest updates.</p>
        </div>
        <div className="spm-range-fields">
          <Field
            label="From"
            type="date"
            value={range.from}
            onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
          />
          <Field
            label="To"
            type="date"
            value={range.to}
            onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
          />
        </div>
        {!valid && (
          <p role="alert" className="spm-inline-error">
            Choose both dates, with From on or before To.
          </p>
        )}
      </div>
      {!valid ? null : (
        <Region state={state}>
          {(d) => (
            <>
              <div className="ws-kpis spm-stats" aria-label="Application statistics">
                <Stat
                  title="Applied"
                  value={d.applied}
                  icon="briefcase"
                  previous={previous.data?.applied}
                  compare={!previous.loading && !previous.error && previous.data?.applied > 0}
                  go={() => go('/student/applications')}
                />
                <Stat
                  title="Accepted"
                  value={d.accepted}
                  icon="check-circle"
                  previous={previous.data?.accepted}
                  compare={!previous.loading && !previous.error && previous.data?.applied > 0}
                  go={() => go('/student/applications')}
                />
                <Stat
                  title="In progress"
                  value={d.ongoing}
                  icon="clock"
                  previous={previous.data?.ongoing}
                  compare={!previous.loading && !previous.error && previous.data?.applied > 0}
                  go={() => go('/student/applications')}
                />
                <Stat
                  title="Submitted"
                  value={d.completed}
                  icon="file"
                  previous={previous.data?.completed}
                  compare={!previous.loading && !previous.error && previous.data?.applied > 0}
                  go={() => go('/student/applications')}
                />
              </div>
              {previous.error && (
                <p className="spm-comparison-note">
                  The previous period could not be loaded.{' '}
                  <button className="spm-text-button" onClick={previous.refresh}>
                    Try again
                  </button>
                </p>
              )}
              <div className="spm-overview-grid">
                <div className="spm-stack">
                  <Panel
                    title="Your participation history"
                    action={
                      <span className="spm-chart-key">
                        <i />
                        Applications
                      </span>
                    }
                  >
                    {d.participationTrend?.length ? (
                      <BarChart
                        title="Your participation history"
                        items={Array.from(
                          {
                            length: Math.min(
                              3660,
                              Math.floor((Date.parse(safe.to) - Date.parse(safe.from)) / DAY) + 1,
                            ),
                          },
                          (_, i) => {
                            const day = new Date(Date.parse(safe.from) + i * DAY)
                              .toISOString()
                              .slice(0, 10);
                            return {
                              key: day,
                              label: new Intl.DateTimeFormat('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                timeZone: 'UTC',
                              }).format(new Date(day)),
                              fullLabel: day,
                              value: d.participationTrend.find((x) => x._id === day)?.count || 0,
                            };
                          },
                        )}
                      />
                    ) : (
                      <EmptyState
                        title="Your next step starts with an application"
                        action={
                          <button
                            className="sp-button sp-button-secondary"
                            onClick={() => go('/student/challenges')}
                          >
                            Find a challenge
                          </button>
                        }
                      >
                        No applications in this date range. Try another range or explore a role.
                      </EmptyState>
                    )}
                  </Panel>
                  <Panel
                    title="Recent activity"
                    action={
                      <button
                        className="spm-text-button"
                        onClick={() => go('/student/notifications')}
                      >
                        All notifications
                        <Icon name="arrow" size={16} />
                      </button>
                    }
                  >
                    {d.recentActivity?.length ? (
                      <ol className="spm-activity">
                        {d.recentActivity.map((item, i) => (
                          <li key={i}>
                            <span className="spm-activity-icon">
                              <Icon
                                name={
                                  item.event === 'APPLICATION_ACCEPTED' ? 'check-circle' : 'info'
                                }
                                size={19}
                              />
                            </span>
                            <div>
                              <p>{item.message}</p>
                              <div className="spm-activity-meta">
                                <SeverityBadge
                                  level={item.event === 'APPLICATION_ACCEPTED' ? 'success' : 'info'}
                                >
                                  {readable(item.event)}
                                </SeverityBadge>
                                <time dateTime={item.created_at}>
                                  {formatDate(item.created_at, true)}
                                </time>
                              </div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <EmptyState
                        title="A fresh start"
                        action={
                          <button
                            className="sp-button sp-button-secondary"
                            onClick={() => go('/student/challenges')}
                          >
                            Explore challenges
                          </button>
                        }
                      >
                        Your application and account updates will appear here.
                      </EmptyState>
                    )}
                  </Panel>
                  <Panel title="Published performance">
                    {d.evaluations?.length ? (
                      <BarChart
                        title="Evaluation scores out of 100"
                        maxValue={100}
                        valueLabel="Score out of 100"
                        items={d.evaluations.map((e, i) => ({
                          label: `Evaluation ${i + 1}`,
                          value: e.weighted_total,
                        }))}
                      />
                    ) : (
                      <EmptyState
                        icon="medal"
                        title="Your results are still ahead"
                        action={
                          <button
                            className="sp-button sp-button-secondary"
                            onClick={() => go('/student/applications')}
                          >
                            View applications
                          </button>
                        }
                      >
                        Published company evaluations will appear here.
                      </EmptyState>
                    )}
                  </Panel>
                </div>
                <aside className="spm-stack spm-overview-rail" aria-label="Your next steps">
                  <Panel title="Upcoming deadlines">
                    <Region state={applications}>
                      {() =>
                        d.upcomingDeadlines?.length ? (
                          <ul className="spm-deadlines">
                            {[...d.upcomingDeadlines]
                              .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
                              .slice(0, 6)
                              .map((item) => {
                                const app = byId.get(item.applicationId),
                                  urgency = deadlineState(item.deadline);
                                return (
                                  <li key={item.applicationId}>
                                    <strong>{app?.roleTitle || 'Challenge task'}</strong>
                                    <p>{app?.companyName || 'Company details unavailable'}</p>
                                    <SeverityBadge level={urgency.level}>
                                      {urgency.label}
                                    </SeverityBadge>
                                    <small>{formatDate(item.deadline, true)}</small>
                                    <button
                                      className="spm-text-button"
                                      onClick={() =>
                                        go(
                                          `/student/applications/${encodeURIComponent(item.applicationId)}`,
                                        )
                                      }
                                    >
                                      View task
                                      <Icon name="arrow" size={15} />
                                    </button>
                                  </li>
                                );
                              })}
                          </ul>
                        ) : (
                          <EmptyState
                            icon="clock"
                            title="A little breathing room"
                            action={
                              <button
                                className="sp-button sp-button-secondary"
                                onClick={() => go('/student/applications')}
                              >
                                View applications
                              </button>
                            }
                          >
                            There are no upcoming task deadlines in this range.
                          </EmptyState>
                        )
                      }
                    </Region>
                  </Panel>
                  <Panel title="Profile strength">
                    <div className="spm-strength">
                      <ProgressRing value={strength.score} />
                      <div>
                        <strong>
                          {strength.score === 100
                            ? 'Ready for your next step'
                            : 'Make your work stand out'}
                        </strong>
                        <p>Based on the details in your own profile.</p>
                      </div>
                    </div>
                    {strength.score === 100 ? (
                      <SeverityBadge level="success">Your profile is complete</SeverityBadge>
                    ) : (
                      <ul className="spm-strength-tips">
                        {strength.tips.map((t) => (
                          <li key={t.text}>
                            <button
                              className="spm-text-button"
                              onClick={() => focusProfileField(go, t.field)}
                            >
                              {t.text}
                              <Icon name="arrow" size={15} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                  <Panel title="Recommended challenges" className="spm-band">
                    <p className="spm-band-note">A next step that connects with your skills.</p>
                    {!profile?.skills?.length ? (
                      <div>
                        <p>Add a few skills to find relevant opportunities.</p>
                        <button
                          className="sp-button sp-button-secondary"
                          onClick={() => focusProfileField(go, 'student-skill-input')}
                        >
                          Add skills
                          <Icon name="plus" size={16} />
                        </button>
                      </div>
                    ) : challenges.loading || applications.loading ? (
                      <SkeletonRegion label="Finding relevant challenges…" />
                    ) : challenges.error || applications.error ? (
                      <ErrorState
                        retry={() => {
                          challenges.refresh();
                          applications.refresh();
                        }}
                      >
                        Recommendations could not be loaded.
                      </ErrorState>
                    ) : recommended.length ? (
                      <ul className="spm-recommendations">
                        {recommended.map((c) => (
                          <li key={c.id}>
                            <small>{c.companyName}</small>
                            <h3>{c.roleTitle}</h3>
                            <p>Closes {formatDate(c.applicationClosesAt)}</p>
                            <button
                              className="sp-button sp-button-secondary"
                              onClick={() => go(`/student/challenges/${encodeURIComponent(c.id)}`)}
                            >
                              View challenge
                              <Icon name="arrow" size={16} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div>
                        <p>You’re up to date with the available challenges.</p>
                        <button
                          className="sp-button sp-button-secondary"
                          onClick={() => go('/student/challenges')}
                        >
                          Browse all
                        </button>
                      </div>
                    )}
                  </Panel>
                </aside>
              </div>
            </>
          )}
        </Region>
      )}
    </>
  );
}
