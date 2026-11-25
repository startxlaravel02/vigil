<script setup>
import { useRoute, useRouter } from 'vue-router';
import { useUiStore } from '@/stores/ui';
import { useAuthStore } from '@/stores/auth';
import { useRealtimeStore } from '@/stores/realtime';
import BaseIcon from '../base/BaseIcon.vue';
import BaseDropdown from '../base/BaseDropdown.vue';
import OrgSwitcher from './OrgSwitcher.vue';
import NotificationBell from './NotificationBell.vue';
import { initials } from '@/utils/format';

const ui = useUiStore();
const auth = useAuthStore();
const rt = useRealtimeStore();
const route = useRoute();
const router = useRouter();
const ICON = { light: 'sun', dark: 'moon', system: 'sun' };

async function logout() {
  await auth.logout();
  router.push('/login');
}
</script>

<template>
  <header class="top">
    <button class="menu" type="button" aria-label="Open menu" @click="ui.mobileNav = true"><BaseIcon name="menu" /></button>
    <OrgSwitcher />
    <button class="search" type="button" @click="ui.paletteOpen = true"><BaseIcon name="search" :size="14" /><span>Search…</span><span class="kbd">Ctrl K</span></button>
    <div class="grow" />
    <span class="live" :class="{ on: rt.connected }" :title="rt.connected ? 'Live updates connected' : 'Reconnecting…'"><i />{{ rt.connected ? 'Live' : 'Offline' }}</span>
    <button class="ic" type="button" :aria-label="`Theme: ${ui.theme}`" :title="`Theme: ${ui.theme}`" @click="ui.cycleTheme()"><BaseIcon :name="ICON[ui.theme]" :size="17" /></button>
    <NotificationBell />
    <BaseDropdown align="right" width="220px">
      <template #trigger><button class="me" type="button" aria-label="Account menu">{{ initials(auth.user?.name) }}</button></template>
      <div class="who"><strong>{{ auth.user?.name }}</strong><span class="muted small">{{ auth.user?.email }}</span></div>
      <div class="sep" />
      <RouterLink role="menuitem" to="/settings/profile"><BaseIcon name="user" :size="14" />Profile</RouterLink>
      <button role="menuitem" type="button" @click="ui.shortcutsOpen = true"><BaseIcon name="keyboard" :size="14" />Shortcuts</button>
      <div class="sep" />
      <button role="menuitem" type="button" @click="logout"><BaseIcon name="logout" :size="14" />Sign out</button>
    </BaseDropdown>
  </header>
  <div v-if="auth.impersonating" class="imp">Impersonating {{ route.name === 'admin' ? '' : 'organization' }} — actions are audited. <button class="link-btn" type="button" @click="logout">Exit</button></div>
</template>

<style scoped>
.top { position: sticky; top: 0; z-index: 30; display: flex; align-items: center; gap: 8px; height: var(--topbar-h); padding: 0 16px; background: color-mix(in srgb, var(--bg) 88%, transparent); backdrop-filter: blur(8px); border-bottom: 1px solid var(--border); }
.menu { display: none; border: 0; background: none; color: var(--muted); }
.search { display: flex; align-items: center; gap: 8px; height: 32px; width: 260px; padding: 0 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--muted); margin-left: 8px; }
.search span:nth-child(2) { flex: 1; text-align: left; }
.ic { display: grid; place-items: center; width: 32px; height: 32px; border: 0; background: none; border-radius: var(--radius-sm); color: var(--muted); }
.ic:hover { background: var(--surface-2); color: var(--text); }
.live { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); margin-right: 4px; }
.live i { width: 7px; height: 7px; border-radius: 50%; background: var(--paused); }
.live.on i { background: var(--up); }
.me { width: 28px; height: 28px; border-radius: 50%; border: 0; background: var(--primary); color: var(--on-primary); font-size: 11px; font-weight: 700; }
.who { display: flex; flex-direction: column; padding: 6px 10px; }
.imp { background: var(--maintenance-soft); color: var(--maintenance); padding: 6px 16px; font-size: 12.5px; text-align: center; }
@media (max-width: 900px) { .menu { display: block; } .search span:not(:first-child) { display: none; } .search { width: auto; } .live { display: none; } }
</style>
