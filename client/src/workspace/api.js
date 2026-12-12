import { osfFetch, sessionEnded, uploadRequest, useRequest } from '../ui/states/index.js';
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
    if (response.status === 401 && !response.sessionHandled && !/^\/(?:admin\/|student\/|support\/)?auth\//.test(path) && !sessionEnded({ url: `/api${path}`, method: options.method, code: data.code })) {
      const login = path.startsWith('/admin/')
        ? '/admin/login'
        : path.startsWith('/student/')
          ? '/student/login'
          : path.startsWith('/support/')
            ? '/support/login'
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
// Shared XHR upload transport: offline refusal, timeout, cancellation and 401 recovery live in ui/states/upload.js.
export const uploadBinary = (path, file, options = {}) =>
  uploadRequest(`/api${path}`, file, { method: path === '/company/logo' ? 'PUT' : 'POST', ...options });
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
