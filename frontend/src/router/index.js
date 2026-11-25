import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useOrgStore } from '@/stores/org';

const files = import.meta.glob('../features/**/*.vue');
const page = (path) => files[`../features/${path}.vue`];

export const routes = [
  { path: '/login', name: 'login', component: page('auth/LoginPage'), meta: { public: true, guest: true } },
  { path: '/register', name: 'register', component: page('auth/RegisterPage'), meta: { public: true, guest: true } },
  { path: '/forgot-password', name: 'forgot', component: page('auth/ForgotPage'), meta: { public: true } },
  { path: '/reset-password', name: 'reset', component: page('auth/ResetPage'), meta: { public: true } },
  { path: '/verify-email', name: 'verify', component: page('auth/VerifyPage'), meta: { public: true } },
  { path: '/invite/:token', name: 'invite', component: page('auth/InvitePage'), meta: { public: true } },
  { path: '/status/:slug', name: 'public-status', component: page('status-pages/PublicStatusPage'), meta: { public: true, bare: true } },
  { path: '/onboarding', name: 'onboarding', component: page('onboarding/OnboardingPage'), meta: { bare: true } },
  {
    path: '/',
    component: () => import('../components/layout/AppShell.vue'),
    children: [
      { path: '', redirect: { name: 'overview' } },
      { path: 'overview', name: 'overview', component: page('overview/OverviewPage'), meta: { title: 'Overview' } },
      { path: 'monitors', name: 'monitors', component: page('monitors/MonitorsPage'), meta: { title: 'Monitors' } },
      { path: 'monitors/new', name: 'monitor-new', component: page('monitors/MonitorFormPage'), meta: { title: 'New monitor', perm: 'monitor.write' } },
      { path: 'monitors/:id', name: 'monitor', component: page('monitors/MonitorDetailPage'), meta: { title: 'Monitor' } },
      { path: 'monitors/:id/edit', name: 'monitor-edit', component: page('monitors/MonitorFormPage'), meta: { title: 'Edit monitor', perm: 'monitor.write' } },
      { path: 'incidents', name: 'incidents', component: page('incidents/IncidentsPage'), meta: { title: 'Incidents' } },
      { path: 'incidents/:id', name: 'incident', component: page('incidents/IncidentDetailPage'), meta: { title: 'Incident' } },
      { path: 'alerts', name: 'alerts', component: page('alerts/AlertsPage'), meta: { title: 'Alerts' } },
      { path: 'maintenance', name: 'maintenance', component: page('maintenance/MaintenancePage'), meta: { title: 'Maintenance' } },
      { path: 'status-pages', name: 'status-pages', component: page('status-pages/StatusPagesPage'), meta: { title: 'Status pages' } },
      { path: 'status-pages/:id', name: 'status-page-edit', component: page('status-pages/StatusPageEditor'), meta: { title: 'Status page' } },
      { path: 'reports', name: 'reports', component: page('reports/ReportsPage'), meta: { title: 'Reports' } },
      { path: 'guide/:topic?', name: 'guide', component: page('guide/GuidePage'), meta: { title: 'Guide' } },
      {
        path: 'settings',
        component: page('settings/SettingsLayout'),
        meta: { title: 'Settings' },
        children: [
          { path: '', redirect: { name: 'settings-profile' } },
          { path: 'profile', name: 'settings-profile', component: page('settings/ProfileTab') },
          { path: 'security', name: 'settings-security', component: page('settings/SecurityTab') },
          { path: 'organization', name: 'settings-org', component: page('settings/OrganizationTab') },
          { path: 'members', name: 'settings-members', component: page('settings/MembersTab') },
          { path: 'projects', name: 'settings-projects', component: page('settings/ProjectsTab') },
          { path: 'api-keys', name: 'settings-keys', component: page('settings/ApiKeysTab') },
          { path: 'webhooks', name: 'settings-webhooks', component: page('settings/WebhooksTab') },
          { path: 'probes', name: 'settings-probes', component: page('settings/ProbesTab') },
          { path: 'billing', name: 'settings-billing', component: page('settings/BillingTab') },
          { path: 'audit', name: 'settings-audit', component: page('settings/AuditTab') },
          { path: 'data', name: 'settings-data', component: page('settings/DataTab') },
        ],
      },
      {
        path: 'admin',
        component: page('admin/AdminLayout'),
        meta: { title: 'Admin', staff: true },
        children: [
          { path: '', name: 'admin', component: page('admin/AdminOverview') },
          { path: 'orgs', name: 'admin-orgs', component: page('admin/AdminOrgs') },
          { path: 'users', name: 'admin-users', component: page('admin/AdminUsers') },
          { path: 'plans', name: 'admin-plans', component: page('admin/AdminPlans') },
          { path: 'system', name: 'admin-system', component: page('admin/AdminSystem') },
        ],
      },
    ],
  },
  { path: '/:rest(.*)*', name: 'not-found', component: page('auth/NotFound'), meta: { public: true } },
];

const router = createRouter({ history: createWebHistory(), routes, scrollBehavior: (to, from, saved) => saved || { top: 0 } });

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.ready) await auth.init();
  if (to.meta.public && !(to.meta.guest && auth.isAuthed)) return true;
  if (to.meta.guest && auth.isAuthed) return { name: 'overview' };
  if (!auth.isAuthed) return { name: 'login', query: to.fullPath !== '/' ? { next: to.fullPath } : {} };
  const org = useOrgStore();
  if (!org.current && to.name !== 'onboarding') return { name: 'onboarding' };
  if (to.meta.staff && !auth.isStaff) return { name: 'overview' };
  if (to.meta.perm && !org.can(to.meta.perm)) return { name: 'overview' };
  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Vigil` : 'Vigil';
});

export default router;
