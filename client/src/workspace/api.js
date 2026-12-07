import { osfFetch, sessionEnded, useRequest } from '../ui/states/index.js';
import { attachErrorMetadata } from '../api.js';
export async function request(path, { body, raw = false, ...options } = {}) {
  const response = await osfFetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (raw && response.ok) return response;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'The request could not be completed.');
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('Retry-After')) || 0;
    attachErrorMetadata(error, data);
    if (response.status === 401 && !response.sessionHandled && !/^\/(?:admin\/|student\/)?auth\//.test(path) && !sessionEnded({ url: `/api${path}`, method: options.method, code: data.code })) {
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
// Loading, slow, error, offline retry and session restore live in the shared useRequest hook.
export const useResource = (path) => useRequest(path, request);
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
