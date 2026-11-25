<script setup>
import { ref, watch } from 'vue';
import { get, put } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useOrgStore } from '@/stores/org';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import { duration } from '@/utils/format';

const ui = useUiStore();
const org = useOrgStore();
const sys = useAsync(() => get('/admin/system'), { poll: 10000 });
const flags = useAsync(() => get('/admin/flags'));
const settings = useAsync(() => get('/admin/settings'));
const ann = ref({ message: '', level: 'info' });
watch(() => settings.data.value, (s) => { if (s?.announcement) ann.value = { message: s.announcement.message || '', level: s.announcement.level || 'info' }; }, { immediate: true });

async function setFlag(f, enabled) { await put(`/admin/flags/${f.key}`, { enabled }); flags.reload(); org.loadSystem(); }
async function saveAnn() { try { await put('/admin/settings/announcement', ann.value); await org.loadSystem(); ui.success(ann.value.message ? 'Announcement published' : 'Announcement cleared'); } catch (e) { ui.error(e); } }
</script>

<template>
  <div class="grid g">
    <ChartCard title="Processes" sub="Heartbeats from every running role" :empty="!sys.data.value?.processes.length" empty-text="No processes reporting" :min-height="160">
      <table><tbody><tr v-for="p in sys.data.value.processes" :key="p.id"><td><StatusBadge :status="p.healthy ? 'up' : 'down'" dot /></td><td><strong>{{ p.role }}</strong><div class="muted small mono">{{ p.id }}</div></td><td class="muted small">seen {{ duration(p.ageSec) }} ago</td></tr></tbody></table>
    </ChartCard>
    <ChartCard title="Database &amp; queues" :min-height="160">
      <dl v-if="sys.data.value"><dt>Database size</dt><dd>{{ sys.data.value.database.sizeMb }} MB</dd><dt>Connections</dt><dd>{{ sys.data.value.database.connections }}</dd>
        <template v-for="(v, k) in sys.data.value.queues" :key="k"><dt>Queue {{ k }}</dt><dd>{{ typeof v === 'object' ? Object.entries(v).map(([a, b]) => `${a}: ${b}`).join(', ') : v }}</dd></template></dl>
    </ChartCard>
    <section class="card card-pad col"><h2>Announcement banner</h2><BaseInput v-model="ann.message" label="Message" placeholder="Scheduled maintenance on Sunday 02:00 UTC" hint="Leave empty to clear." /><BaseSelect v-model="ann.level" label="Level" :options="['info', 'warning']" /><div><BaseButton variant="primary" @click="saveAnn">Publish</BaseButton></div></section>
    <section class="card card-pad col"><h2>Feature flags</h2><div v-for="f in flags.data.value?.data" :key="f.key" class="flag"><BaseSwitch :model-value="f.enabled" :label="f.key" :hint="f.description" @update:model-value="setFlag(f, $event)" /></div><p v-if="flags.data.value && !flags.data.value.data.length" class="muted small">No flags defined.</p></section>
  </div>
</template>

<style scoped>
.g { grid-template-columns: repeat(2, minmax(0, 1fr)); }
td { padding: 6px 8px; border-bottom: 1px solid var(--border); }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
dt { color: var(--muted); }
dd { margin: 0; }
.flag { padding: 4px 0; }
@media (max-width: 900px) { .g { grid-template-columns: 1fr; } }
</style>
