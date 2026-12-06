import { useCallback, useEffect, useState } from 'react';
import { attachErrorMetadata } from '../api.js';
export async function request(path, { body, ...options } = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'The request could not be completed.');
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('Retry-After')) || 0;
    attachErrorMetadata(error, data);
    if (response.status === 401 && !/^\/(?:admin\/|student\/)?auth\//.test(path)) {
      const login = path.startsWith('/admin/')
        ? '/admin/login'
        : path.startsWith('/student/')
          ? '/student/login'
          : '/login';
      if (location.pathname !== login)
        location.assign(`${login}?next=${encodeURIComponent(location.pathname)}`);
    }
    throw error;
  }
  return data;
}
export const mutate = (path, body, method = 'POST') =>
  request(path, { method, ...(body !== undefined ? { body } : {}) });
export function uploadBinary(path, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(path === '/company/logo' ? 'PUT' : 'POST', `/api${path}`);
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response || {});
      else {
        const error = new Error(xhr.response?.error || 'The upload could not be completed.');
        error.status = xhr.status;
        attachErrorMetadata(error, xhr.response || {});
        reject(error);
      }
    };
    xhr.send(file);
  });
}
export function useResource(path) {
  const [data, setData] = useState(null),
    [error, setError] = useState(null),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((v) => v + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    request(path, { signal: controller.signal })
      .then((d) => {
        if (!controller.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, revision]);
  return { data, error, loading, refresh, setData };
}
export const formatDate = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(value),
      )
    : 'Not started';
export const label = (value) =>
  String(value || '')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
