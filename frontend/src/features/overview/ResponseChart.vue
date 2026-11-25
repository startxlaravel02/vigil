<script setup>
import { ref, computed } from 'vue';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import BaseChart from '@/components/charts/BaseChart.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import DateRangePicker from '@/components/base/DateRangePicker.vue';
import { ms } from '@/utils/format';

const props = defineProps({ projectId: String });
const range = ref('24h');
const { data, loading } = useAsync(() => get('/overview/response-times', { range: range.value, projectId: props.projectId }), { watch: [range, () => props.projectId], events: ['monitor.state'] });

const rows = computed(() => data.value?.data || []);
const fmt = (ts) => {
  const d = new Date(ts);
  return data.value?.bucket === 'day' || range.value !== '24h' ? d.toLocaleDateString('en', { month: 'short', day: 'numeric', ...(range.value === '7d' ? { hour: '2-digit' } : {}) }) : d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
};

const option = computed(() => ({
  tooltip: { valueFormatter: (v) => ms(v) },
  xAxis: { type: 'category', boundaryGap: false, data: rows.value.map((r) => fmt(r.ts)) },
  yAxis: { type: 'value', axisLabel: { formatter: (v) => ms(v) } },
  series: [
    { name: 'Average', type: 'line', showSymbol: false, smooth: 0.2, lineStyle: { width: 2 }, areaStyle: { opacity: 0.08 }, data: rows.value.map((r) => (!r.avgMs ? null : Math.round(r.avgMs))) },
    { name: 'p95', type: 'line', showSymbol: false, smooth: 0.2, lineStyle: { width: 1.5, type: 'dashed' }, data: rows.value.map((r) => r.p95Ms || null) },
  ],
}));
</script>

<template>
  <ChartCard title="Response time" sub="Average and 95th percentile across all monitors" :loading="loading && !data" :empty="!rows.length" :min-height="300">
    <template #actions><DateRangePicker v-model="range" /></template>
    <BaseChart :option="option" :height="230" label="Response time over time" />
  </ChartCard>
</template>
