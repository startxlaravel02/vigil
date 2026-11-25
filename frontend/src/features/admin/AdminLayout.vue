<script setup>
import BaseIcon from '@/components/base/BaseIcon.vue';

const TABS = [['/admin', 'Overview', 'overview', true], ['/admin/orgs', 'Organizations', 'building'], ['/admin/users', 'Users', 'users'], ['/admin/plans', 'Plans', 'card'], ['/admin/system', 'System', 'server']];
</script>

<template>
  <div class="page">
    <div class="page-head"><div><h1>Admin console</h1><p class="sub">Platform-wide management. Actions here are audited.</p></div></div>
    <nav class="tabs" aria-label="Admin"><RouterLink v-for="[to, label, icon, exact] in TABS" :key="to" :to="to" :exact-active-class="exact ? 'router-link-active' : ''" :class="{ off: exact && $route.path !== '/admin' }"><BaseIcon :name="icon" :size="14" />{{ label }}</RouterLink></nav>
    <RouterView />
  </div>
</template>

<style scoped>
.tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--border); margin-bottom: 16px; }
.tabs a { display: flex; align-items: center; gap: 6px; padding: 8px 12px; color: var(--muted); font-weight: 500; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tabs a:hover { color: var(--text); text-decoration: none; }
.tabs a.router-link-active:not(.off) { color: var(--text); border-bottom-color: var(--primary); }
</style>
