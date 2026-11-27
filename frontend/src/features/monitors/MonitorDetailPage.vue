<script setup>
import { computed, ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post, del } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useCatalogStore } from '@/stores/catalog';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseTabs from '@/components/base/BaseTabs.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';
import CodeBlock from '@/components/base/CodeBlock.vue';
import DateRangePicker from '@/components/base/DateRangePicker.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import KpiCard from '@/components/charts/KpiCard.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import UptimeStrip from '@/components/charts/UptimeStrip.vue';
import MonitorCharts from './MonitorCharts.vue';
import MonitorChecks from './MonitorChecks.vue';
import MonitorSecurity from './MonitorSecurity.vue';
import MonitorWebSummary from './MonitorWebSummary.vue';
import GeoMap from '@/components/charts/GeoMap.vue';
import { rangeParams } from './rangeUtil';
import { percent, interval, ago, duration, dateTime, titleCase } from '@/utils/format';

// Always raw milliseconds here so KPI cards read the same way across every monitor —
// the shared `ms()` helper switches to seconds above 1000ms, which looked inconsistent
// when one monitor averages 670ms and another averages 4.6s.
const ms = (n) => (n == null ? '–' : `${Math.round(n)} ms`);

const route = useRoute();
const router = useRouter();
const org = useOrgStore();
const ui = useUiStore();
const catalog = useCatalogStore();
const id = computed(() => route.params.id);
const range = ref('24h');
const tab = ref('overview');
const confirmDelete = ref(false);
const locMode = ref('response');
const LOC_MODES = [
  { value: 'response', label: 'Response Time' },
  { value: 'status', label: 'Current Status' },
  { value: 'availability', label: 'Availability' },
];

const mon = useAsync(() => get(`/monitors/${id.value}`), { watch: [id], events: ['monitor.state'] });
const stats = useAsync(() => get(`/monitors/${id.value}/stats`, rangeParams(range.value)), { watch: [range, id], events: ['monitor.state'] });
const incidents = useAsync(() => get(`/monitors/${id.value}/incidents`, { limit: 10 }), { watch: [id], events: ['incident.opened', 'incident.resolved'] });
const uptime = useAsync(() => get(`/monitors/${id.value}/uptime`), { watch: [id] });
onMounted(() => catalog.ensure());

const m = computed(() => mon.data.value);
const strip = computed(() => (uptime.data.value?.data || []).map((d) => ({ day: String(d.day).slice(0, 10), pct: d.checks ? +(100 * (1 - d.failures / d.checks)).toFixed(2) : null })));
const target = computed(() => m.value?.config?.url || m.value?.config?.host || m.value?.config?.domain || '');
const tabs = computed(() => [
  { value: 'overview', label: 'Overview' },
  { value: 'checks', label: 'Checks' },
  ...(m.value?.type === 'website' ? [{ value: 'security', label: 'Security & Domain' }] : []),
  ...(m.value?.type === 'webpage_speed' ? [{ value: 'webSummary', label: 'Webpage Summary' }] : []),
  { value: 'config', label: 'Configuration' },
]);

async function act(action) {
  try {
    await post(`/monitors/${id.value}/${action}`);
    ui.success(action === 'check' ? 'Check queued' : action === 'pause' ? 'Monitor paused' : 'Monitor resumed');
    mon.reload();
  } catch (e) { ui.error(e); }
}

async function remove() {
  await del(`/monitors/${id.value}`);
  ui.success('Monitor deleted');
  router.push('/monitors');
}
</script>

<template>
  <div class="page">
    <div v-if="mon.error.value" class="card card-pad"><p class="error-text">{{ mon.error.value.message }}</p><RouterLink to="/monitors">Back to monitors</RouterLink></div>
    <template v-else-if="m">
      <div class="page-head">
        <div>
          <div class="row"><StatusBadge :status="m.status" dot /><h1>{{ m.name }}</h1><StatusBadge :status="m.status" /><span v-if="m.flapping" class="muted small">flapping</span></div>
          <p class="sub"><span class="mono">{{ target }}</span> · {{ catalog.label(m.type) }} · every {{ interval(m.intervalSec) }} · checked {{ ago(m.lastCheckedAt) }}</p>
        </div>
        <div class="row-wrap">
          <DateRangePicker v-model="range" :options="['1h', '6h', '24h', '7d', '30d', '90d']" />
          <template v-if="org.can('monitor.write')">
            <BaseButton icon="refresh" @click="act('check')">Check now</BaseButton>
            <BaseButton :icon="m.paused ? 'play' : 'pause'" @click="act(m.paused ? 'resume' : 'pause')">{{ m.paused ? 'Resume' : 'Pause' }}</BaseButton>
            <BaseButton icon="edit" :to="`/monitors/${id}/edit`">Edit</BaseButton>
            <BaseButton variant="ghost" icon="trash" aria-label="Delete monitor" @click="confirmDelete = true" />
          </template>
        </div>
      </div>

      <div v-if="m.type === 'webpage_speed'" class="kpis">
        <KpiCard label="Availability" hint="Share of checks that succeeded in this period" :value="percent(stats.data.value?.uptime, 3)" :tone="stats.data.value?.uptime < 99 ? 'degraded' : undefined" :sub="`${stats.data.value?.checks ?? 0} checks`" :loading="stats.loading.value && !stats.data.value" />
        <KpiCard label="Page Load Time" hint="Mean response time across all checks in this period" :value="ms(stats.data.value?.avgMs)" :loading="stats.loading.value && !stats.data.value" />
        <KpiCard label="Downtimes" :value="stats.data.value?.failures" :tone="stats.data.value?.failures ? 'down' : 'up'" :loading="stats.loading.value && !stats.data.value" />
        <KpiCard label="SLA Achieved" value="- NA -" hint="SLA tracking isn't set up for this monitor" />
        <KpiCard label="CDN Response Time" value="- NA -" hint="CDN-specific timing isn't measured for this monitor" />
      </div>
      <div v-else class="kpis">
        <KpiCard label="Availability" hint="Share of checks that succeeded in this period" :value="percent(stats.data.value?.uptime, 3)" :tone="stats.data.value?.uptime < 99 ? 'degraded' : undefined" :sub="`${stats.data.value?.checks ?? 0} checks`" :loading="stats.loading.value && !stats.data.value" />
        <KpiCard label="Average" hint="Mean response time across all checks in this period" :value="ms(stats.data.value?.avgMs)" :loading="stats.loading.value && !stats.data.value" />
        <KpiCard label="p95" hint="95% of checks were this fast or faster. One freak slow check can't skew this the way it skews the average." :value="ms(stats.data.value?.p95Ms)" :loading="stats.loading.value && !stats.data.value" />
        <KpiCard label="Fastest / slowest" :value="`${ms(stats.data.value?.minMs)} / ${ms(stats.data.value?.maxMs)}`" :loading="stats.loading.value && !stats.data.value" />
        <KpiCard label="Failures" :value="stats.data.value?.failures" :tone="stats.data.value?.failures ? 'down' : 'up'" :loading="stats.loading.value && !stats.data.value" />
      </div>

      <BaseTabs v-model="tab" :tabs="tabs" class="tabs" />

      <template v-if="tab === 'overview'">
        <MonitorCharts :id="id" :range="range" :type="m.type" />
        <ChartCard title="By location" sub="Where checks ran from, and how fast" :empty="!stats.data.value?.locations.length" :min-height="500" class="loc-card">
          <template #actions><span class="row" style="gap: 8px"><span class="muted small">View by</span><BaseSelect v-model="locMode" size="sm" :options="LOC_MODES" /></span></template>
          <GeoMap :points="stats.data.value.locations" :mode="locMode" />
        </ChartCard>
        <div class="g2">
          <ChartCard title="90-day uptime" :min-height="120"><UptimeStrip :days="strip" :count="90" :height="28" /></ChartCard>
          <ChartCard title="Failure reasons" :empty="!stats.data.value?.reasons.length" empty-text="No failures in this period" :min-height="120">
            <ul class="plain"><li v-for="r in stats.data.value.reasons" :key="r.reason"><span class="grow">{{ titleCase(r.reason || 'unknown') }}</span><strong>{{ r.count }}</strong></li></ul>
          </ChartCard>
          <ChartCard title="Recent incidents" :empty="!incidents.data.value?.data.length" empty-text="No incidents" :min-height="120">
            <ul class="plain"><li v-for="i in incidents.data.value.data" :key="i.id"><StatusBadge :status="i.state" size="sm" /><RouterLink :to="`/incidents/${i.id}`" class="grow">{{ dateTime(i.startedAt) }}</RouterLink><span class="muted small">{{ i.durationSec ? duration(i.durationSec) : 'ongoing' }}</span></li></ul>
          </ChartCard>
        </div>
      </template>

      <MonitorChecks v-else-if="tab === 'checks'" :id="id" />

      <MonitorSecurity v-else-if="tab === 'security'" :id="id" />

      <MonitorWebSummary v-else-if="tab === 'webSummary'" :id="id" />

      <div v-else class="col" style="gap: 12px">
        <CodeBlock label="Configuration" :code="JSON.stringify({ config: m.config, thresholds: m.thresholds, intervalSec: m.intervalSec, timeoutMs: m.timeoutMs, failureThreshold: m.failureThreshold, recoveryThreshold: m.recoveryThreshold, locations: m.locationNames }, null, 2)" />
      </div>
    </template>
    <ConfirmDialog v-model="confirmDelete" danger title="Delete monitor" :message="`Delete “${m?.name}” and all its history? This cannot be undone.`" confirm-label="Delete" @confirm="remove" />
  </div>
</template>

<style scoped>
.kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.tabs { margin-bottom: 14px; }
.loc-card { margin-top: 14px; }
.g2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; margin-top: 14px; }
.plain { list-style: none; margin: 0; padding: 0; }
.plain li { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--border); }
.plain li:last-child { border: 0; }
@media (max-width: 1000px) { .kpis { grid-template-columns: repeat(2, 1fr); } }
</style>
