<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { get } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAuthStore } from '@/stores/auth';
import BaseModal from '../base/BaseModal.vue';
import BaseIcon from '../base/BaseIcon.vue';
import { NAV, SETTINGS_TABS } from './nav';

const ui = useUiStore();
const auth = useAuthStore();
const router = useRouter();
const q = ref('');
const idx = ref(0);
const monitors = ref([]);
const input = ref(null);

const pages = computed(() => [
  ...NAV.map((n) => ({ label: n.label.split('.')[1].replace(/^\w/, (c) => c.toUpperCase()), to: n.to, icon: n.icon, group: 'Go to' })),
  ...SETTINGS_TABS.map((s) => ({ label: `Settings · ${s.label}`, to: s.to, icon: s.icon, group: 'Go to' })),
  { label: 'Add monitor', to: '/monitors/new', icon: 'plus', group: 'Actions' },
  { label: 'New status page', to: '/status-pages', icon: 'plus', group: 'Actions' },
  ...(auth.isStaff ? [{ label: 'Admin console', to: '/admin', icon: 'shield', group: 'Go to' }] : []),
]);

const results = computed(() => {
  const term = q.value.toLowerCase().trim();
  const pg = pages.value.filter((p) => !term || p.label.toLowerCase().includes(term));
  const mon = monitors.value.map((m) => ({ label: m.name, sub: m.target, to: `/monitors/${m.id}`, icon: 'monitor', group: 'Monitors' }));
  return [...pg, ...mon].slice(0, 14);
});

let timer;
watch(q, (v) => {
  idx.value = 0;
  clearTimeout(timer);
  if (v.trim().length < 2) { monitors.value = []; return; }
  timer = setTimeout(async () => { monitors.value = (await get('/monitors', { q: v, pageSize: 6 }).catch(() => ({ data: [] }))).data; }, 200);
});

watch(() => ui.paletteOpen, async (v) => { if (v) { q.value = ''; monitors.value = []; await nextTick(); input.value?.focus(); } });

function go(r) {
  ui.paletteOpen = false;
  router.push(r.to);
}

function onKey(e) {
  if (e.key === 'ArrowDown') { e.preventDefault(); idx.value = (idx.value + 1) % results.value.length; }
  else if (e.key === 'ArrowUp') { e.preventDefault(); idx.value = (idx.value - 1 + results.value.length) % results.value.length; }
  else if (e.key === 'Enter' && results.value[idx.value]) go(results.value[idx.value]);
}
</script>

<template>
  <BaseModal v-model="ui.paletteOpen" width="560px" aria-label="Command palette">
    <div class="pal" @keydown="onKey">
      <div class="in"><BaseIcon name="search" :size="16" /><input ref="input" v-model="q" placeholder="Search pages and monitors…" aria-label="Search" /><span class="kbd">Esc</span></div>
      <ul role="listbox">
        <li v-for="(r, i) in results" :key="r.to + r.label" role="option" :aria-selected="i === idx" :class="{ on: i === idx }" @mouseenter="idx = i" @click="go(r)">
          <BaseIcon :name="r.icon" :size="15" /><span class="grow truncate">{{ r.label }}<span v-if="r.sub" class="muted small"> · {{ r.sub }}</span></span><span class="muted small">{{ r.group }}</span>
        </li>
        <li v-if="!results.length" class="muted none">No results</li>
      </ul>
    </div>
  </BaseModal>
</template>

<style scoped>
.pal { margin: -16px; }
.in { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--border); color: var(--muted); }
input { flex: 1; border: 0; outline: none; background: none; font-size: 15px; color: var(--text); }
ul { list-style: none; margin: 0; padding: 6px; max-height: 340px; overflow: auto; }
li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 6px; cursor: pointer; }
li.on { background: var(--primary-soft); }
.none { justify-content: center; cursor: default; }
</style>
