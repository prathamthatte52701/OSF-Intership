import { useCallback, useEffect, useRef, useState } from 'react';
import { netState, onNet } from './http.js';

const SKELETON_AFTER = 150,
  SKELETON_MIN = 300,
  SLOW = 2500,
  STALLED = 8000;

// Owns loading, slow, error, offline retry and session restore for one read. No page re-implements this.
export function useRequest(path, fetcher, { enabled = true } = {}) {
  const [data, setData] = useState(null),
    [error, setError] = useState(null),
    [loading, setLoading] = useState(Boolean(enabled)),
    [slow, setSlow] = useState(0),
    [showSkeleton, setShowSkeleton] = useState(false),
    [updatedAt, setUpdatedAt] = useState(null),
    [revision, setRevision] = useState(0);
  const silent = useRef(false),
    controller = useRef(null),
    last = useRef(path);
  const refresh = useCallback(() => {
    silent.current = true;
    setRevision((v) => v + 1);
  }, []);
  const retry = useCallback(() => {
    // Existing data may contain mounted, unsaved forms. Recover without replacing them with a skeleton.
    silent.current = data != null;
    setError(null);
    setRevision((v) => v + 1);
  }, [data]);
  const cancel = useCallback(() => controller.current?.abort('cancel'), []);
  useEffect(() => {
    if (!enabled) return;
    const quiet = silent.current && last.current === path;
    silent.current = false;
    last.current = path;
    const ctl = new AbortController();
    controller.current = ctl;
    let shownAt = 0,
      timers = [];
    setLoading(true);
    setError(null);
    if (!quiet) {
      setSlow(0);
      timers = [
        setTimeout(() => {
          shownAt = Date.now();
          setShowSkeleton(true);
        }, SKELETON_AFTER),
        setTimeout(() => setSlow(1), SLOW),
        setTimeout(() => setSlow(2), STALLED),
      ];
    }
    const finish = () => {
      timers.forEach(clearTimeout);
      const hold = shownAt ? Math.max(0, SKELETON_MIN - (Date.now() - shownAt)) : 0;
      setTimeout(() => {
        if (!ctl.signal.aborted || ctl.signal.reason === 'cancel') setShowSkeleton(false);
      }, hold);
      setSlow(0);
    };
    fetcher(path, { signal: ctl.signal })
      .then((d) => {
        if (ctl.signal.aborted) return;
        setData(d);
        setUpdatedAt(Date.now());
        setLoading(false);
        finish();
      })
      .catch((e) => {
        if (ctl.signal.aborted && ctl.signal.reason !== 'cancel') return;
        setError(
          ctl.signal.reason === 'cancel'
            ? Object.assign(new Error('Request cancelled.'), { code: 'CANCELLED' })
            : e,
        );
        setLoading(false);
        finish();
      });
    return () => {
      timers.forEach(clearTimeout);
      ctl.abort('superseded');
    };
  }, [path, revision, enabled]);
  // Reconnect and re-sign-in both re-run the failed read.
  useEffect(() => {
    const again = () => error && retry();
    window.addEventListener('osf:online', again);
    window.addEventListener('osf:session-restored', again);
    return () => {
      window.removeEventListener('osf:online', again);
      window.removeEventListener('osf:session-restored', again);
    };
  }, [error, retry]);
  return { data, error, loading, slow, showSkeleton, updatedAt, refresh, retry, cancel, setData };
}
export { netState, onNet };
