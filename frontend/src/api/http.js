import axios from 'axios';

const base = `${(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')}/api/v1`;

export class ApiError extends Error {
  constructor(status, body = {}) {
    super(body.message || 'Request failed');
    this.status = status;
    this.code = body.code || 'ERROR';
    this.details = body.details || null;
  }

  // { 'config.url': 'message' } for form inputs
  fieldErrors() {
    return Object.fromEntries((Array.isArray(this.details) ? this.details : []).map((d) => [d.path, d.message]));
  }
}

export const api = axios.create({ baseURL: base, withCredentials: true, headers: { 'X-Requested-With': 'vigil' }, timeout: 60000 });

const hooks = { getToken: () => null, getOrgId: () => null, onRefresh: async () => null, onLogout: () => {} };
export const configureApi = (h) => Object.assign(hooks, h);

api.interceptors.request.use((req) => {
  const token = hooks.getToken();
  const org = hooks.getOrgId();
  if (token) req.headers.Authorization = `Bearer ${token}`;
  if (org && !req.headers['X-Org-Id']) req.headers['X-Org-Id'] = org;
  return req;
});

let refreshing = null;

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const { config, response } = err;
    if (!response) throw new ApiError(0, { code: 'NETWORK', message: 'Cannot reach the server. Check your connection.' });
    const isAuthCall = /\/auth\/(login|refresh|register|logout)/.test(config.url || '');
    if (response.status === 401 && !config._retried && !isAuthCall && response.data?.code !== 'TWO_FACTOR_REQUIRED') {
      config._retried = true;
      refreshing ||= hooks.onRefresh().finally(() => { refreshing = null; });
      const ok = await refreshing;
      if (ok) return api(config);
      hooks.onLogout();
    }
    throw new ApiError(response.status, typeof response.data === 'object' ? response.data : {});
  },
);

export const get = (url, params, opts) => api.get(url, { params, ...opts }).then((r) => r.data);
export const post = (url, body, opts) => api.post(url, body, opts).then((r) => r.data);
export const put = (url, body) => api.put(url, body).then((r) => r.data);
export const patch = (url, body) => api.patch(url, body).then((r) => r.data);
export const del = (url, opts) => api.delete(url, opts).then((r) => r.data);
