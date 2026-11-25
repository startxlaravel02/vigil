<script setup>
import { SETTINGS_TABS } from '@/components/layout/nav';
import BaseIcon from '@/components/base/BaseIcon.vue';
</script>

<template>
  <div class="page">
    <div class="page-head"><div><h1>Settings</h1><p class="sub">Your account, organization and integrations.</p></div></div>
    <div class="wrap">
      <nav aria-label="Settings">
        <RouterLink v-for="t in SETTINGS_TABS" :key="t.to" :to="t.to" class="it"><BaseIcon :name="t.icon" :size="15" />{{ t.label }}</RouterLink>
      </nav>
      <div class="content"><RouterView /></div>
    </div>
  </div>
</template>

<style scoped>
.wrap { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 24px; align-items: start; }
nav { display: flex; flex-direction: column; gap: 2px; position: sticky; top: calc(var(--topbar-h) + 16px); }
.it { display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: var(--radius-sm); color: var(--muted); font-weight: 500; }
.it:hover { background: var(--surface-2); color: var(--text); text-decoration: none; }
.it.router-link-active { background: var(--primary-soft); color: var(--primary); }
.content { width: 100%; min-width: 0; display: flex; flex-direction: column; gap: 16px; }
@media (max-width: 800px) { .wrap { grid-template-columns: 1fr; } nav { flex-direction: row; overflow-x: auto; position: static; } .it { white-space: nowrap; } }
</style>
