<script setup>
import { ref, onMounted, watch } from 'vue';
import { get } from '@/api/http';
import { downloadFile } from '@/utils/download';
import { useUiStore } from '@/stores/ui';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import EmptyState from '@/components/base/EmptyState.vue';
import { dateTime } from '@/utils/format';

const ui = useUiStore();
const rows = ref([]);
const cursor = ref(null);
const more = ref(false);
const loading = ref(false);
const action = ref('');
const open = ref(null);

async function load(reset = true) {
  loading.value = true;
  try {
    const r = await get('/audit-logs', { limit: 50, action: action.value || undefined, cursor: reset ? undefined : cursor.value });
    rows.value = reset ? r.data : [...rows.value, ...r.data];
    cursor.value = r.meta.nextCursor;
    more.value = r.meta.hasMore;
  } catch (e) { ui.error(e); } finally { loading.value = false; }
}

let t;
watch(action, () => { clearTimeout(t); t = setTimeout(() => load(), 300); });
onMounted(load);
const exportCsv = () => downloadFile('/audit-logs/export', { action: action.value || undefined }, 'audit-log.csv').catch(ui.error);
</script>

<template>
  <section class="card">
    <div class="spread card-pad"><div><h2>Audit log</h2><p class="muted small">Who changed what, and when.</p></div><div class="row"><BaseInput v-model="action" size="sm" icon="filter" placeholder="Filter by action, e.g. monitor.create" style="width: 260px" /><BaseButton icon="download" @click="exportCsv">CSV</BaseButton></div></div>
    <table v-if="rows.length"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>IP</th></tr></thead><tbody>
      <template v-for="r in rows" :key="r.id"><tr class="click" @click="open = open === r.id ? null : r.id"><td class="small nw">{{ dateTime(r.createdAt) }}</td><td class="small">{{ r.actorName || 'System' }}</td><td><code>{{ r.action }}</code></td><td class="small muted">{{ r.entityType }}</td><td class="small muted">{{ r.ip }}</td></tr>
      <tr v-if="open === r.id"><td colspan="5"><pre>{{ JSON.stringify(r.meta || {}, null, 2) }}</pre></td></tr></template>
    </tbody></table>
    <EmptyState v-else-if="!loading" icon="clipboard" title="No entries" text="Nothing matches this filter." />
    <div v-if="more" class="more"><BaseButton :loading="loading" @click="load(false)">Load more</BaseButton></div>
  </section>
</template>

<style scoped>
th { text-align: left; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); padding: 6px 12px; background: var(--surface-2); }
td { padding: 6px 12px; border-top: 1px solid var(--border); }
.nw { white-space: nowrap; }
.click { cursor: pointer; }
.click:hover td { background: var(--surface-2); }
pre { margin: 0; font-size: 12px; white-space: pre-wrap; }
.more { padding: 10px; text-align: center; }
</style>
