<script setup>
import { computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useUiStore } from '@/stores/ui';
import { useOrgStore } from '@/stores/org';
import { useRealtimeStore } from '@/stores/realtime';
import { useHotkeys } from '@/composables/useHotkeys';
import Sidebar from './Sidebar.vue';
import Topbar from './Topbar.vue';
import CommandPalette from './CommandPalette.vue';
import ShortcutsDialog from './ShortcutsDialog.vue';
import { NAV } from './nav';

const ui = useUiStore();
const org = useOrgStore();
const rt = useRealtimeStore();
const route = useRoute();
const router = useRouter();

const announcement = computed(() => org.system.announcement);

useHotkeys({
  'mod+k': () => { ui.paletteOpen = !ui.paletteOpen; },
  '?': () => { ui.shortcutsOpen = true; },
  t: () => ui.cycleTheme(),
  '[': () => ui.toggleSidebar(),
  ...Object.fromEntries(NAV.map((n) => [n.key, () => router.push(n.to)])),
});

onMounted(() => rt.connect());
onBeforeUnmount(() => rt.disconnect());
watch(() => org.currentId, () => rt.connect());
</script>

<template>
  <Sidebar />
  <div class="main" :class="{ collapsed: ui.collapsed }">
    <Topbar />
    <div v-if="announcement" class="ann" role="status">{{ announcement.message || announcement }}</div>
    <main :class="{ flush: route.meta.flush }"><RouterView :key="org.currentId" /></main>
  </div>
  <CommandPalette />
  <ShortcutsDialog />
</template>

<style scoped>
.main { margin-left: var(--sidebar-w); min-height: 100%; transition: margin 0.15s; }
.main.collapsed { margin-left: 54px; }
.ann { background: var(--primary-soft); color: var(--primary); text-align: center; padding: 6px 16px; font-size: 12.5px; font-weight: 500; }
main.flush { height: calc(100vh - var(--topbar-h)); }
@media (max-width: 900px) { .main, .main.collapsed { margin-left: 0; } }
</style>
