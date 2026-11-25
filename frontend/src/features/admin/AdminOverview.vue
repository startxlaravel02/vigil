<script setup>
import { computed } from 'vue';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import KpiCard from '@/components/charts/KpiCard.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import { num } from '@/utils/format';

const { data: d, loading } = useAsync(() => get('/admin/overview'));
const signups = computed(() => ({
  legend: { show: false },
  xAxis: { type: 'category', data: (d.value?.signups || []).map((s) => s.day.slice(5)) },
  yAxis: { type: 'value', minInterval: 1 },
  series: [{ name: 'New organizations', type: 'bar', barMaxWidth: 14, itemStyle: { borderRadius: [3, 3, 0, 0] }, data: (d.value?.signups || []).map((s) => s.n) }],
}));
const plans = computed(() => ({
  legend: { show: false },
  grid: { left: 8, right: 30, top: 8, bottom: 4, containLabel: true },
  xAxis: { type: 'value', minInterval: 1 },
  yAxis: { type: 'category', inverse: true, data: (d.value?.byPlan || []).map((p) => p.code) },
  tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
  series: [{ name: 'Organizations', type: 'bar', barMaxWidth: 14, itemStyle: { borderRadius: [0, 3, 3, 0] }, label: { show: true, position: 'right' }, data: (d.value?.byPlan || []).map((p) => p.n) }],
}));
</script>

<template>
  <div class="kpis">
    <KpiCard label="Organizations" :value="num(d?.organizations)" :loading="loading && !d" />
    <KpiCard label="Active users" :value="num(d?.users)" :loading="loading && !d" />
    <KpiCard label="Monitors" :value="num(d?.monitors)" :loading="loading && !d" />
    <KpiCard label="Open incidents" :value="num(d?.openIncidents)" :tone="d?.openIncidents ? 'down' : undefined" :loading="loading && !d" />
  </div>
  <div class="grid g">
    <ChartCard title="New organizations" sub="Last 30 days" :empty="!d?.signups.length" empty-text="No sign-ups in this period" :min-height="260"><BaseChart :option="signups" :height="200" label="Sign-ups per day" /></ChartCard>
    <ChartCard title="Organizations by plan" :empty="!d?.byPlan.length" :min-height="260"><BaseChart :option="plans" :height="200" label="Organizations by plan" /></ChartCard>
  </div>
</template>

<style scoped>
.kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.g { grid-template-columns: 1.5fr 1fr; }
@media (max-width: 900px) { .kpis { grid-template-columns: repeat(2, 1fr); } .g { grid-template-columns: 1fr; } }
</style>
