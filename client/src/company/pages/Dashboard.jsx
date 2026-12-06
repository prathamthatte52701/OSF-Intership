import React, { useState } from 'react';
import { useResource, formatDate, label } from '../../workspace/api.js';
import { Field } from '../../workspace/UI.jsx';
import { EmptyState, Icon, PageStrip, Region, SeverityBadge, timeLeft } from '../ui/kit.jsx';

const WEEK = 7 * 86400000;

export default function Dashboard({ go }) {
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const invalid = Boolean(from && to && from > to);
  const query = invalid
    ? ''
    : new URLSearchParams({ ...(from && { from }), ...(to && { to }) }).toString();
  const state = useResource(`/company/dashboard?${query}`),
    challenges = useResource('/company/challenges');
  const list = challenges.data?.challenges || [];
  const name = (id) => list.find((c) => c.id === id)?.roleTitle || 'Challenge task';
  return (
    <Region state={state} rows={6}>
      {(d) => {
        const soon = (d.upcomingDeadlines || []).filter(
          (x) => Date.parse(x.deadline) - Date.now() < WEEK,
        );
        const queue = [
          d.pendingEvaluations > 0 && {
            key: 'eval',
            level: 'high',
            title: `${d.pendingEvaluations} submission${d.pendingEvaluations === 1 ? '' : 's'} awaiting evaluation`,
            action: 'Open challenges',
            path: '/dashboard/challenges',
          },
          ...list
            .filter((c) => c.status === 'PUBLISHED' && c.applicationCount > 0)
            .map((c) => ({
              key: c.id,
              level: 'warning',
              title: `${c.roleTitle}: ${c.applicationCount} application${c.applicationCount === 1 ? '' : 's'}`,
              action: 'Review applicants',
              path: `/dashboard/challenges/${c.id}/applicants`,
            })),
          ...list
            .filter((c) => c.status === 'DRAFT')
            .map((c) => ({
              key: `d${c.id}`,
              level: 'info',
              title: `${c.roleTitle} is not published yet`,
              action: 'Edit',
              path: `/dashboard/challenges/${c.id}/edit`,
            })),
        ].filter(Boolean);
        const funnel = Object.entries(d.funnel || {}).map(([k, v]) => [label(k), v]);
        const max = Math.max(1, ...funnel.map(([, v]) => v));
        const trend = d.participationTrend || [];
        return (
          <>
            <PageStrip
              title="Make room for great talent."
              description="What needs your attention, sorted by urgency."
              accent="#3d3a8f"
              counters={[
                ['Active challenges', d.activeChallenges],
                ['Applications', d.totalApplicants],
                ['Awaiting evaluation', d.pendingEvaluations],
                ['Closing this week', soon.length],
              ]}
              action={
                <button
                  type="button"
                  className="cp-btn cp-btn-primary"
                  onClick={() => go('/dashboard/challenges/new')}
                >
                  <Icon name="plus" size={16} /> New challenge
                </button>
              }
            />
            <div className="cp-toolbar cp-toolbar-flat">
              <Field
                label="From"
                type="date"
                value={from}
                max={to || undefined}
                onChange={(e) => setFrom(e.target.value)}
              />
              <Field
                label="To"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
              />
              {invalid && <p role="alert">“From” must be on or before “To”. Showing all dates.</p>}
            </div>
            <div className="cp-two">
              <section className="cp-card">
                <div className="cp-card-head">
                  <h2>Needs your attention</h2>
                </div>
                {queue.length ? (
                  <ul className="cp-list">
                    {queue.slice(0, 8).map((q) => (
                      <li key={q.key}>
                        <SeverityBadge level={q.level} />
                        <span className="cp-grow">{q.title}</span>
                        <button
                          type="button"
                          className="cp-btn cp-btn-secondary cp-btn-sm"
                          onClick={() => go(q.path)}
                        >
                          {q.action}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="Nothing is waiting for you">
                    New applications and submissions will show up here.
                  </EmptyState>
                )}
              </section>
              <section className="cp-card">
                <div className="cp-card-head">
                  <h2>Upcoming deadlines</h2>
                </div>
                {d.upcomingDeadlines?.length ? (
                  <ul className="cp-list">
                    {d.upcomingDeadlines.slice(0, 6).map((x) => {
                      const left = timeLeft(x.deadline);
                      return (
                        <li key={x.applicationId}>
                          <span className="cp-grow">
                            <strong>{name(x.challengeId)}</strong>
                            <small
                              className={`cp-cell-sub ${left.level ? `cp-urgent-${left.level}` : ''}`}
                            >
                              {formatDate(x.deadline)} · {left.text}
                            </small>
                          </span>
                          <button
                            type="button"
                            className="cp-btn cp-btn-secondary cp-btn-sm"
                            onClick={() => go(`/dashboard/applications/${x.applicationId}`)}
                          >
                            View task
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <EmptyState title="No upcoming task deadlines" />
                )}
              </section>
            </div>
            <div className="cp-two">
              <section className="cp-card">
                <div className="cp-card-head">
                  <h2>From application to selection</h2>
                  <small>applications at each stage</small>
                </div>
                {funnel.some(([, v]) => v > 0) ? (
                  <ul className="cp-bars">
                    {funnel.map(([k, v]) => (
                      <li key={k}>
                        <span>{k}</span>
                        <i>
                          <b style={{ width: `${(v / max) * 100}%` }} />
                        </i>
                        <strong>{v}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="Not enough data yet" />
                )}
                {trend.length > 0 && (
                  <table className="cp-sr">
                    <caption>Applications per day</caption>
                    <tbody>
                      {trend.map((t) => (
                        <tr key={t._id}>
                          <th scope="row">{t._id}</th>
                          <td>{t.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
              <section className="cp-card">
                <div className="cp-card-head">
                  <h2>Recent activity</h2>
                  <button
                    type="button"
                    className="cp-btn cp-btn-quiet cp-btn-sm"
                    onClick={() => go('/dashboard/notifications')}
                  >
                    All notifications
                  </button>
                </div>
                {d.recentActivity?.length ? (
                  <ul className="cp-list">
                    {d.recentActivity.slice(0, 8).map((a, i) => (
                      <li key={i}>
                        <Icon name="bell" />
                        <span className="cp-grow">
                          <strong>{a.message}</strong>
                          <small className="cp-cell-sub">{label(a.event)}</small>
                        </span>
                        <small>{formatDate(a.created_at)}</small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No activity yet">
                    Updates appear as students apply and submit.
                  </EmptyState>
                )}
              </section>
            </div>
          </>
        );
      }}
    </Region>
  );
}
