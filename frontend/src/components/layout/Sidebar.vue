<script setup>
import { useI18n } from 'vue-i18n';
import { useUiStore } from '@/stores/ui';
import { useAuthStore } from '@/stores/auth';
import BaseIcon from '../base/BaseIcon.vue';
import { NAV } from './nav';

const { t } = useI18n();
const ui = useUiStore();
const auth = useAuthStore();
</script>

<template>
  <aside class="side" :class="{ collapsed: ui.collapsed, open: ui.mobileNav }">
    <RouterLink to="/overview" class="brand" aria-label="Vigil">
      <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--primary)" /><path d="M6 17h5l3-8 4 14 3-6h5" fill="none" stroke="var(--on-primary)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
      <span v-if="!ui.collapsed">Vigil</span>
    </RouterLink>
    <nav aria-label="Main">
      <RouterLink v-for="n in NAV" :key="n.to" :to="n.to" class="item" :title="ui.collapsed ? t(n.label) : undefined" @click="ui.mobileNav = false">
        <BaseIcon :name="n.icon" :size="17" /><span v-if="!ui.collapsed">{{ t(n.label) }}</span>
      </RouterLink>
    </nav>
    <div class="bottom">
      <RouterLink v-if="auth.isStaff" to="/admin" class="item" @click="ui.mobileNav = false"><BaseIcon name="shield" :size="17" /><span v-if="!ui.collapsed">{{ t('nav.admin') }}</span></RouterLink>
      <RouterLink to="/settings" class="item" @click="ui.mobileNav = false"><BaseIcon name="settings" :size="17" /><span v-if="!ui.collapsed">{{ t('nav.settings') }}</span></RouterLink>
      <button class="item toggle" type="button" :aria-label="ui.collapsed ? 'Expand sidebar' : 'Collapse sidebar'" @click="ui.toggleSidebar()"><BaseIcon :name="ui.collapsed ? 'chevronRight' : 'chevronLeft'" :size="17" /><span v-if="!ui.collapsed">Collapse</span></button>
    </div>
  </aside>
  <div v-if="ui.mobileNav" class="scrim" @click="ui.mobileNav = false" />
</template>

<style scoped>
.side { position: fixed; inset: 0 auto 0 0; width: var(--sidebar-w); background: var(--surface); border-right: 1px solid var(--border); display: flex; flex-direction: column; padding: 10px 8px; z-index: 40; transition: width 0.15s; }
.side.collapsed { width: 54px; }
.brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 14px; font-weight: 700; font-size: 16px; color: var(--text); letter-spacing: -0.02em; }
.brand:hover { text-decoration: none; }
nav { display: flex; flex-direction: column; gap: 2px; flex: 1; }
.bottom { display: flex; flex-direction: column; gap: 2px; border-top: 1px solid var(--border); padding-top: 8px; }
.item { display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: var(--radius-sm); color: var(--muted); font-weight: 500; border: 0; background: none; text-align: left; width: 100%; }
.item:hover { background: var(--surface-2); color: var(--text); text-decoration: none; }
.item.router-link-active { background: var(--primary-soft); color: var(--primary); }
.collapsed .item { justify-content: center; padding: 0; }
.scrim { display: none; }
@media (max-width: 900px) {
  .side { transform: translateX(-100%); width: var(--sidebar-w) !important; transition: transform 0.18s; }
  .side.open { transform: none; box-shadow: var(--shadow-md); }
  .scrim { display: block; position: fixed; inset: 0; background: var(--overlay); z-index: 39; }
  .toggle { display: none; }
}
</style>
