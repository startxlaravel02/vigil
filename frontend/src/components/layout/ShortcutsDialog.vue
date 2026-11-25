<script setup>
import { useUiStore } from '@/stores/ui';
import BaseModal from '../base/BaseModal.vue';

const ui = useUiStore();
const GROUPS = [
  ['General', [['Ctrl/⌘ K', 'Command palette'], ['?', 'This help'], ['t', 'Cycle theme'], ['[', 'Collapse sidebar']]],
  ['Navigation', [['g o', 'Overview'], ['g m', 'Monitors'], ['g i', 'Incidents'], ['g a', 'Alerts'], ['g w', 'Maintenance'], ['g p', 'Status pages'], ['g r', 'Reports'], ['g d', 'Guide']]],
];
</script>

<template>
  <BaseModal v-model="ui.shortcutsOpen" title="Keyboard shortcuts" width="520px">
    <div v-for="[title, rows] in GROUPS" :key="title" class="grp">
      <h3>{{ title }}</h3>
      <div v-for="[k, d] in rows" :key="k" class="r"><span>{{ d }}</span><span><span v-for="p in k.split(' ')" :key="p" class="kbd">{{ p }}</span></span></div>
    </div>
  </BaseModal>
</template>

<style scoped>
.grp + .grp { margin-top: 14px; }
h3 { margin-bottom: 4px; color: var(--muted); font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; }
.r { display: flex; justify-content: space-between; padding: 4px 0; }
.kbd + .kbd { margin-left: 4px; }
</style>
