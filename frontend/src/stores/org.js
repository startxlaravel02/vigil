import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { get, post } from '@/api/http';

const RANK = { viewer: 1, member: 2, admin: 3, owner: 4 };
const NEEDS = { view: 'viewer', 'monitor.write': 'member', 'incident.ack': 'member', 'status.manage': 'member', 'mail.use': 'member', 'alert.manage': 'admin', 'org.admin': 'admin', 'org.owner': 'owner' };

export const useOrgStore = defineStore('org', () => {
  const orgs = ref([]);
  const currentId = ref(localStorage.getItem('vigil.org'));
  const projects = ref([]);
  const system = ref({ announcement: null, flags: [] });

  const current = computed(() => orgs.value.find((o) => o.id === currentId.value) || orgs.value[0] || null);
  const role = computed(() => current.value?.role || 'viewer');

  const can = (perm) => (RANK[role.value] || 0) >= RANK[NEEDS[perm] || 'owner'];
  const flag = (key) => system.value.flags.includes(key);

  async function load(preferId) {
    orgs.value = (await get('/orgs')).data || [];
    const wanted = preferId || currentId.value;
    currentId.value = orgs.value.find((o) => o.id === wanted)?.id || orgs.value[0]?.id || null;
    if (currentId.value) {
      localStorage.setItem('vigil.org', currentId.value);
      await Promise.all([loadProjects(), loadSystem()]);
    }
  }

  async function loadProjects() {
    projects.value = (await get('/projects')).data || [];
  }

  async function loadSystem() {
    system.value = await get('/public/system').catch(() => system.value);
  }

  async function switchTo(id) {
    currentId.value = id;
    localStorage.setItem('vigil.org', id);
    await loadProjects();
  }

  async function create(name) {
    const org = await post('/orgs', { name });
    await load(org.id);
    return org;
  }

  function reset() {
    orgs.value = [];
    projects.value = [];
    currentId.value = null;
    localStorage.removeItem('vigil.org');
  }

  return { orgs, current, currentId, role, projects, system, can, flag, load, loadProjects, loadSystem, switchTo, create, reset };
});
