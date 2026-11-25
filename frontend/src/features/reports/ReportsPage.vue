<script setup>
import { computed, ref } from 'vue';
import { get } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import { downloadFile, openBlob } from '@/utils/download';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import DateRangePicker from '@/components/base/DateRangePicker.vue';
import KpiCard from '@/components/charts/KpiCard.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import { palette } from '@/components/charts/theme';
import ScheduleList from './ScheduleList.vue';
import { percent, ms, duration, num, dateOnly } from '@/utils/format';
import { useCatalogStore } from '@/stores/catalog';

const org = useOrgStore();
const ui = useUiStore();
const catalog = useCatalogStore();
const period = ref('week');
const project = ref('');
const sortKey = ref('uptime');
const params = () => ({ period: period.value, projectId: project.value || undefined });
const { data, loading } = useAsync(() => get('/reports', params()), { watch: [period, project] });
catalog.ensure();

const monitors = computed(() => (data.value?.monitors || []).slice().sort((a, b) => (sortKey.value === 'name' ? a.name.localeCompare(b.name) : sortKey.value === 'incidents' ? b.incidents - a.incidents : (a.uptime ?? 101) - (b.uptime ?? 101))));
const worst = computed(() => monitors.value.filter((m) => m.uptime != null).slice(0, 10));
const option = computed(() => {
  const p = palette();
  return {
    legend: { show: false },
    grid: { left: 8, right: 40, top: 8, bottom: 4, containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${v}%` },
    xAxis: { type: 'value', min: (v) => Math.max(0, Math.floor(v.min - 1)), max: 100, axisLabel: { formatter: '{value}%' } },
    yAxis: { type: 'category', inverse: true, data: worst.value.map((m) => m.name), axisLine: { show: false } },
    series: [{ type: 'bar', barMaxWidth: 12, itemStyle: { borderRadius: [0, 4, 4, 0], color: p.series[0] }, label: { show: true, position: 'right', formatter: '{c}%', color: p.muted, fontSize: 11 }, data: worst.value.map((m) => m.uptime) }],
  };
});

const label = computed(() => (data.value ? `${dateOnly(data.value.from)} – ${dateOnly(data.value.to)}` : ''));
const csv = () => downloadFile('/reports/csv', params(), 'vigil-report.csv').catch(ui.error);
const print = () => openBlob('/reports/print', params()).catch(ui.error);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div><h1>Reports</h1><p class="sub">{{ label }}</p></div>
      <div class="row-wrap">
        <BaseSelect v-if="org.projects.length > 1" v-model="project" size="sm" :options="[{ value: '', label: 'All projects' }, ...org.projects.map((p) => ({ value: p.id, label: p.name }))]" aria-label="Project" />
        <DateRangePicker v-model="period" :options="[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'quarter', label: 'Quarter' }]" />
        <BaseButton icon="download" @click="csv">CSV</BaseButton>
        <BaseButton icon="report" @click="print">Print / PDF</BaseButton>
      </div>
    </div>
    <div class="kpis">
      <KpiCard label="Average uptime" :value="percent(data?.totals.uptime, 3)" :loading="loading && !data" />
      <KpiCard label="Monitors" :value="data?.totals.monitors" :loading="loading && !data" />
      <KpiCard label="Incidents" :value="data?.totals.incidents" :tone="data?.totals.incidents ? 'degraded' : 'up'" :loading="loading && !data" />
      <KpiCard label="Total downtime" :value="duration(data?.totals.downtimeSec)" :loading="loading && !data" />
    </div>
    <ChartCard title="Lowest uptime" sub="Ten monitors with the most downtime in this period" :empty="!worst.length" :min-height="260" class="block">
      <BaseChart :option="option" :height="Math.max(160, worst.length * 26 + 20)" label="Lowest uptime monitors" />
    </ChartCard>
    <div class="card block">
      <div class="scroll"><table>
        <thead><tr><th><button class="link-btn" @click="sortKey = 'name'">Monitor</button></th><th>Type</th><th class="r"><button class="link-btn" @click="sortKey = 'uptime'">Uptime</button></th><th class="r">Avg</th><th class="r">p95</th><th class="r">Checks</th><th class="r"><button class="link-btn" @click="sortKey = 'incidents'">Incidents</button></th><th class="r">Downtime</th></tr></thead>
        <tbody>
          <tr v-for="m in monitors" :key="m.id"><td><RouterLink :to="`/monitors/${m.id}`">{{ m.name }}</RouterLink></td><td class="muted">{{ catalog.label(m.type) }}</td><td class="r mono-num">{{ percent(m.uptime, 3) }}</td><td class="r mono-num">{{ ms(m.avgMs) }}</td><td class="r mono-num">{{ ms(m.p95Ms) }}</td><td class="r mono-num">{{ num(m.checks) }}</td><td class="r mono-num">{{ m.incidents }}</td><td class="r mono-num">{{ duration(m.downtimeSec) }}</td></tr>
        </tbody>
      </table></div>
    </div>
    <ScheduleList />
  </div>
</template>

<style scoped>
.kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.block { margin-bottom: 14px; }
.scroll { overflow-x: auto; }
th { text-align: left; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); padding: 0 12px; height: 34px; background: var(--surface-2); border-bottom: 1px solid var(--border); white-space: nowrap; }
th .link-btn { color: inherit; font: inherit; text-transform: inherit; letter-spacing: inherit; }
td { padding: 0 12px; height: 38px; border-bottom: 1px solid var(--border); }
.r { text-align: right; }
@media (max-width: 800px) { .kpis { grid-template-columns: repeat(2, 1fr); } }
</style>
