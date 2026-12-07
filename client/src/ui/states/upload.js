import { useCallback, useEffect, useRef, useState } from 'react';
import {
  netState,
  reportNetworkFailure,
  reportNetworkSuccess,
  roleOf,
  sessionEnded,
  sessionRevision,
} from './http.js';
import { attachErrorMetadata } from '../../api.js';

// Binary uploads need XHR for upload progress; this is the only XHR transport and it follows osfFetch's rules:
// offline refusal before sending, bounded timeout, caller cancellation, identity-bound 401 recovery, error metadata.
// A dropped connection or timeout is ambiguous (the server may have stored the file), so it is never retried here.
export const UPLOAD_TIMEOUT_MS = 120000;
const SLOW_AFTER_MS = 8000;
const fail = (message, code, extra = {}) => Object.assign(new Error(message), { code, status: 0, ...extra });

export function uploadRequest(url, file, { method = 'POST', headers = {}, onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(fail('Upload cancelled.', 'CANCELLED'));
    if (method !== 'GET' && !netState().online)
      return reject(fail('You are offline. Changes are paused until the connection returns.', 'OFFLINE'));
    const role = roleOf(url), revision = sessionRevision(role);
    const xhr = new XMLHttpRequest();
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', cancel);
      xhr.upload.onprogress = null;
      fn(value);
    };
    const cancel = () => {
      done(reject, fail('Upload cancelled.', 'CANCELLED'));
      xhr.abort();
    };
    xhr.open(method, url);
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    xhr.upload.onprogress = (e) => {
      if (!settled && e.lengthComputable && e.total) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => {
      if (settled) return;
      reportNetworkFailure();
      done(reject, fail('The connection dropped during the upload. Check whether it was saved before trying again.', 'NETWORK', { ambiguous: true }));
    };
    xhr.ontimeout = () =>
      done(reject, fail('The upload took too long. Check whether it was saved before trying again.', 'TIMEOUT', { ambiguous: true }));
    xhr.onabort = () => done(reject, fail('Upload cancelled.', 'CANCELLED'));
    xhr.onload = () => {
      if (settled) return;
      reportNetworkSuccess();
      const data = xhr.response && typeof xhr.response === 'object' ? xhr.response : null;
      if (xhr.status >= 200 && xhr.status < 300) {
        if (!data) return done(reject, fail('The upload finished without a readable answer. Check whether it was saved.', 'INVALID_RESPONSE', { ambiguous: true }));
        return done(resolve, data);
      }
      const error = new Error(data?.error || 'The upload could not be completed.');
      error.status = xhr.status;
      error.retryAfter = Number(xhr.getResponseHeader('Retry-After')) || 0;
      attachErrorMetadata(error, data || {});
      if (xhr.status === 401) {
        error.code ||= 'SESSION_EXPIRED';
        error.sessionHandled = sessionEnded({ url, method, revision });
        if (!error.sessionHandled && typeof location !== 'undefined' && !/\/api\/registration-logo/.test(url)) {
          const login = role === 'company' ? '/login' : `/${role}/login`;
          if (location.pathname !== login) location.assign(`${login}?next=${encodeURIComponent(location.pathname + location.search)}`);
        }
      }
      done(reject, error);
    };
    signal?.addEventListener('abort', cancel);
    xhr.send(file);
  });
}

// One in-flight upload per control: ref guard against double clicks, progress, slow notice and cancellation.
export function useUpload() {
  const [progress, setProgress] = useState(null),
    [slow, setSlow] = useState(false),
    [busy, setBusy] = useState(false);
  const flight = useRef(null);
  useEffect(() => () => flight.current?.abort(), []);
  const run = useCallback(async (send) => {
    if (flight.current) return undefined;
    const ctl = new AbortController();
    flight.current = ctl;
    setBusy(true);
    setProgress(0);
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    try {
      return await send({ signal: ctl.signal, onProgress: setProgress });
    } finally {
      clearTimeout(timer);
      if (flight.current === ctl) flight.current = null;
      setBusy(false);
      setProgress(null);
      setSlow(false);
    }
  }, []);
  const cancel = useCallback(() => flight.current?.abort(), []);
  return { run, cancel, progress, slow, busy };
}
