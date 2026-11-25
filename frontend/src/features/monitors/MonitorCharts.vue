<script setup>
import { computed } from 'vue';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import BaseChart from '@/components/charts/BaseChart.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import { palette } from '@/components/charts/theme';
import { rangeParams, axisLabel } from './rangeUtil';
import { ms, titleCase } from '@/utils/format';

const props = defineProps({ id: String, range: String, type: String });
const params = () => rangeParams(props.range);
const series = useAsync(() => get(`/monitors/${props.id}/series`, params()), { watch: [() => props.range, () => props.id], events: ['monitor.state'] });
const metrics = useAsync(() => get(`/monitors/${props.id}/metrics`, params()), { watch: [() => props.range, () => props.id] });

const rows = computed(() => series.data.value?.data || []);
const x = computed(() => rows.value.map((r) => axisLabel(r.ts, props.range)));
const num = (v) => (v == null ? null : Math.round(+v));
const hasPhases = computed(() => rows.value.some((r) => r.dnsMs != null || r.connectMs != null || r.ttfbMs != null));

const responseOption = computed(() => ({
  tooltip: { valueFormatter: (v) => ms(v) },
  xAxis: { type: 'category', boundaryGap: false, data: x.value },
  yAxis: { type: 'value', axisLabel: { formatter: (v) => ms(v) } },
  series: [
    { name: 'Average', type: 'line', showSymbol: x.value.length < 2, symbolSize: 6, lineStyle: { width: 2 }, areaStyle: { opacity: 0.08 }, data: rows.value.map((r) => num(r.avgMs)) },
    { name: 'Max', type: 'line', showSymbol: x.value.length < 2, symbolSize: 6, lineStyle: { width: 1.2, type: 'dashed' }, data: rows.value.map((r) => num(r.maxMs)) },
  ],
}));

const phaseOption = computed(() => ({
  tooltip: { valueFormatter: (v) => ms(v) },
  xAxis: { type: 'category', data: x.value },
  yAxis: { type: 'value', axisLabel: { formatter: (v) => ms(v) } },
  series: [['dnsMs', 'DNS'], ['connectMs', 'Connect'], ['tlsMs', 'TLS'], ['ttfbMs', 'Wait (TTFB)']].map(([k, name]) => ({ name, type: 'bar', stack: 'p', barMaxWidth: 14, itemStyle: { borderColor: 'transparent' }, data: rows.value.map((r) => num(r[k])) })),
}));

const failOption = computed(() => ({
  xAxis: { type: 'category', data: x.value },
  yAxis: { type: 'value', minInterval: 1 },
  legend: { show: false },
  series: [{ name: 'Failed checks', type: 'bar', barMaxWidth: 14, itemStyle: { color: palette().down, borderRadius: [3, 3, 0, 0] }, data: rows.value.map((r) => r.failures || 0) }],
}));

const metricNames = computed(() => Object.keys(metrics.data.value?.data || {}));
const metricOption = (name) => {
  const pts = metrics.data.value.data[name];
  return { legend: { show: false }, tooltip: { valueFormatter: (v) => (v == null ? '–' : (+v).toFixed(2)) }, xAxis: { type: 'category', boundaryGap: false, data: pts.map((p) => axisLabel(p.ts, props.range)) }, yAxis: { type: 'value', scale: true }, series: [{ name: titleCase(name), type: 'line', showSymbol: pts.length < 2, symbolSize: 6, lineStyle: { width: 1.8 }, areaStyle: { opacity: 0.07 }, data: pts.map((p) => +(+p.value).toFixed(3)) }] };
};
</script>

<template>
  <div class="col" style="gap: 14px">
    <ChartCard title="Response time" :loading="series.loading.value && !series.data.value" :empty="!rows.some((r) => r.avgMs)" :min-height="290">
      <BaseChart :option="responseOption" :height="220" label="Response time" />
    </ChartCard>
    <div class="g2">
      <ChartCard v-if="hasPhases" title="Timing phases" sub="Where the time goes" :min-height="250"><BaseChart :option="phaseOption" :height="190" label="Timing phases" /></ChartCard>
      <ChartCard title="Failed checks" :empty="!rows.length" :min-height="250"><BaseChart :option="failOption" :height="190" label="Failed checks" /></ChartCard>
    </div>
    <div v-if="metricNames.length" class="g2">
      <ChartCard v-for="n in metricNames" :key="n" :title="titleCase(n)" :min-height="230"><BaseChart :option="metricOption(n)" :height="170" :label="n" /></ChartCard>
    </div>
  </div>
</template>

<style scoped>
.g2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; }
</style>
