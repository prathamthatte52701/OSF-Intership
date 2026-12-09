import React, { useEffect, useState } from 'react';
import { mutate, request, formatDate } from '@osf/client/workspace/api.js';
import { useAction } from '@osf/client/workspace/UI.jsx';
import { Card, EmptyState, PageHeader, Region, Toast } from '../ui/kit.jsx';

const base = '/admin/notifications';

export default function Notifications({ go }) {
  const [items, setItems] = useState([]),
    [cursor, setCursor] = useState(null),
    [state, setState] = useState({ data: null, error: null }),
    [revision, setRevision] = useState(0);
  const action = useAction();
  useEffect(() => {
    const controller = new AbortController();
    setState({ data: null, error: null });
    request(base, { signal: controller.signal })
      .then((d) => {
        if (controller.signal.aborted) return;
        setItems(d.notifications);
        setCursor(d.nextCursor);
        setState({ data: true, error: null });
      })
      .catch((error) => !controller.signal.aborted && setState({ data: null, error }));
    return () => controller.abort();
  }, [revision]);
  const read = (id) =>
    action.run(async () => {
      await mutate(id ? `${base}/${encodeURIComponent(id)}/read` : `${base}/read-all`);
      const stamp = new Date().toISOString();
      setItems((rows) => rows.map((n) => (!id || n.id === id ? { ...n, readAt: stamp } : n)));
      window.dispatchEvent(new Event('osf-notifications-changed'));
    }, 'Notification updated.');
  const more = () =>
    action.run(async () => {
      const d = await request(`${base}?cursor=${encodeURIComponent(cursor)}`);
      setItems((rows) => {
        const seen = new Set(rows.map((n) => n.id));
        return [...rows, ...d.notifications.filter((n) => !seen.has(n.id))];
      });
      setCursor(d.nextCursor);
    }, '');
  const today = new Date().toDateString();
  const groups = [
    ['Today', items.filter((n) => new Date(n.createdAt).toDateString() === today)],
    ['Earlier', items.filter((n) => new Date(n.createdAt).toDateString() !== today)],
  ].filter(([, rows]) => rows.length);
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Decisions, deadlines, and next steps."
        icon="bell"
        accent="#c99a2e"
        action={
          <button
            type="button"
            className="ap-btn ap-btn-outline"
            disabled={action.busy || !state.data}
            onClick={() => read()}
          >
            Mark all as read
          </button>
        }
      />
      <Toast error={action.error} message={action.message} />
      <Region state={{ ...state, refresh: () => setRevision((v) => v + 1) }}>
        {() =>
          groups.length ? (
            <>
              {groups.map(([name, rows]) => (
                <Card key={name} title={name}>
                  <ul className="ap-list">
                    {rows.map((n) => (
                      <li key={n.id}>
                        <article className="ws-list-item ap-actions ap-grow">
                          {!n.readAt && <span className="ap-unread-dot" aria-hidden="true" />}
                          <span className="ap-grow">
                            <strong>{n.message}</strong>
                            <br />
                            <small>
                              {n.readAt ? 'Read' : 'Unread'} · {formatDate(n.createdAt)}
                            </small>
                          </span>
                          {!n.readAt && (
                            <button
                              type="button"
                              className="ap-btn ap-btn-quiet"
                              disabled={action.busy}
                              onClick={() => read(n.id)}
                            >
                              Mark read
                            </button>
                          )}
                          <button
                            type="button"
                            className="ap-btn ap-btn-outline"
                            onClick={() =>
                              n.destination?.startsWith('/admin/') && go(n.destination)
                            }
                          >
                            View update
                          </button>
                        </article>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
              {cursor && (
                <button
                  type="button"
                  className="ap-btn ap-btn-outline"
                  disabled={action.busy}
                  onClick={more}
                >
                  {action.busy ? 'Loading…' : 'Load more'}
                </button>
              )}
            </>
          ) : (
            <Card>
              <EmptyState title="You're all caught up">New updates will appear here.</EmptyState>
            </Card>
          )
        }
      </Region>
    </>
  );
}
