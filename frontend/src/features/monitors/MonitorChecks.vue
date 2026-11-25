<script setup>
import { ref, onMounted, watch } from 'vue';
import { get } from '@/api/http';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import EmptyState from '@/components/base/EmptyState.vue';
import { dateTime, ms, bytes } from '@/utils/format';

const props = defineProps({ id: String });
const rows = ref([]);
const cursor = ref(null);
const more = ref(false);
const loading = ref(false);
const ok = ref('');
const expanded = ref(null);
const details = ref({});
const detailLoading = ref(false);

async function toggle(r) {
  if (expanded.value === r.id) { expanded.value = null; return; }
  expanded.value = r.id;
  if (details.value[r.id]) return;
  detailLoading.value = true;
  try { details.value = { ...details.value, [r.id]: await get(`/monitors/${props.id}/results/${r.id}`) }; }
  finally { detailLoading.value = false; }
}

async function load(reset = true) {
  loading.value = true;
  try {
    const res = await get(`/monitors/${props.id}/results`, { limit: 50, ok: ok.value || undefined, cursor: reset ? undefined : cursor.value });
    rows.value = reset ? res.data : [...rows.value, ...res.data];
    cursor.value = res.meta.nextCursor;
    more.value = res.meta.hasMore;
  } finally { loading.value = false; }
}

onMounted(load);
watch(ok, () => load());
</script>

<template>
  <div class="card">
    <div class="tb"><BaseSelect v-model="ok" :options="[{ value: '', label: 'All results' }, { value: 'true', label: 'Successful' }, { value: 'false', label: 'Failed' }]" size="sm" /></div>
    <div class="scroll">
      <table>
        <thead><tr><th>Time</th><th>Result</th><th>Location</th><th class="r">Code</th><th class="r">Response</th><th>Message</th></tr></thead>
        <tbody>
          <template v-for="r in rows" :key="r.id">
            <tr class="clickable" @click="toggle(r)">
              <td class="nw small">{{ dateTime(r.checkedAt) }}</td>
              <td><StatusBadge :status="r.inMaintenance ? 'maintenance' : r.ok ? 'up' : 'down'" :label="r.inMaintenance ? 'Maintenance' : r.ok ? 'OK' : 'Failed'" size="sm" /></td>
              <td class="small">{{ r.location }}<span v-if="r.isConfirmation" class="muted"> · confirm</span></td>
              <td class="r mono-num small">{{ r.statusCode ?? '–' }}</td>
              <td class="r mono-num small">{{ ms(r.responseMs) }}</td>
              <td class="small muted msg" :title="r.message">{{ r.message }}</td>
            </tr>
            <tr v-if="expanded === r.id" class="detail-row">
              <td colspan="6">
                <div v-if="detailLoading && !details[r.id]" class="muted small">Loading…</div>
                <dl v-else-if="details[r.id]" class="detail-grid">
                  <template v-if="details[r.id].details?.ip"><dt>Resolved IP</dt><dd class="mono-num">{{ details[r.id].details.ip }}</dd></template>
                  <template v-if="details[r.id].details?.finalUrl"><dt>Final URL</dt><dd class="mono-num">{{ details[r.id].details.finalUrl }}<span v-if="details[r.id].details.redirects" class="muted"> · {{ details[r.id].details.redirects }} redirect(s)</span></dd></template>
                  <template v-if="details[r.id].details?.metrics?.sizeBytes != null"><dt>Response size</dt><dd class="mono-num">{{ bytes(details[r.id].details.metrics.sizeBytes) }}</dd></template>
                  <template v-if="details[r.id].dnsMs != null"><dt>DNS</dt><dd class="mono-num">{{ ms(details[r.id].dnsMs) }}</dd></template>
                  <template v-if="details[r.id].connectMs != null"><dt>Connect</dt><dd class="mono-num">{{ ms(details[r.id].connectMs) }}</dd></template>
                  <template v-if="details[r.id].tlsMs != null"><dt>TLS</dt><dd class="mono-num">{{ ms(details[r.id].tlsMs) }}</dd></template>
                  <template v-if="details[r.id].ttfbMs != null"><dt>Wait (TTFB)</dt><dd class="mono-num">{{ ms(details[r.id].ttfbMs) }}</dd></template>
                  <template v-if="details[r.id].failReason"><dt>Failure reason</dt><dd>{{ details[r.id].failReason }}</dd></template>
                  <template v-if="details[r.id].message"><dt>Message</dt><dd>{{ details[r.id].message }}</dd></template>
                </dl>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
      <EmptyState v-if="!loading && !rows.length" title="No checks yet" text="Results appear here after the first check runs." />
    </div>
    <div v-if="more" class="more"><BaseButton :loading="loading" @click="load(false)">Load more</BaseButton></div>
  </div>
</template>

<style scoped>
.tb { padding: 8px 12px; border-bottom: 1px solid var(--border); }
.scroll { overflow-x: auto; }
th { text-align: left; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); padding: 0 12px; height: 32px; background: var(--surface-2); border-bottom: 1px solid var(--border); }
td { padding: 0 12px; height: 34px; border-bottom: 1px solid var(--border); }
.r { text-align: right; }
.nw { white-space: nowrap; }
.msg { max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.more { padding: 10px; text-align: center; }
.clickable { cursor: pointer; }
.clickable:hover { background: var(--surface-2); }
.detail-row td { background: var(--surface-2); height: auto; padding: 12px; }
.detail-grid { display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px; margin: 0; font-size: 12.5px; }
.detail-grid dt { color: var(--muted); }
.detail-grid dd { margin: 0; word-break: break-all; }
</style>
