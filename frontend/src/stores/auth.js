import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { api, get, post, patch, configureApi } from '@/api/http';
import { useOrgStore } from './org';

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null);
  const token = ref(null);
  const ready = ref(false);
  const impersonating = ref(false);

  const isAuthed = computed(() => !!token.value && !!user.value);
  const isStaff = computed(() => !!user.value?.isStaff);

  function setSession(res) {
    token.value = res.accessToken;
    if (res.user) user.value = res.user;
  }

  async function refresh() {
    try {
      const res = await api.post('/auth/refresh', {}, { _retried: true });
      setSession(res.data);
      return true;
    } catch {
      token.value = null;
      user.value = null;
      return false;
    }
  }

  async function init() {
    if (await refresh()) {
      const me = await get('/me');
      impersonating.value = !!me.impersonating;
      await useOrgStore().load();
    }
    ready.value = true;
  }

  async function login(body) {
    const res = await post('/auth/login', body);
    setSession(res);
    await useOrgStore().load();
    return res;
  }

  async function register(body) {
    const res = await post('/auth/register', body);
    if (res.accessToken) {
      setSession(res);
      await useOrgStore().load();
    }
    return res;
  }

  async function logout() {
    await post('/auth/logout').catch(() => {});
    token.value = null;
    user.value = null;
    impersonating.value = false;
    useOrgStore().reset();
  }

  async function updateProfile(body) {
    user.value = (await patch('/me', body)).user;
  }

  async function impersonate(orgId) {
    const res = await post(`/admin/orgs/${orgId}/impersonate`);
    token.value = res.accessToken;
    impersonating.value = true;
    await useOrgStore().load(res.orgId);
  }

  configureApi({
    getToken: () => token.value,
    getOrgId: () => useOrgStore().currentId,
    onRefresh: refresh,
    onLogout: () => { token.value = null; user.value = null; location.assign('/login'); },
  });

  return { user, token, ready, isAuthed, isStaff, impersonating, init, login, register, logout, refresh, updateProfile, impersonate };
});
