<script setup>
import { computed } from 'vue';
import BaseChart from './BaseChart.vue';
import { palette } from './theme';

// items: [{ name, value }]; valueFormatter formats the tooltip/label value (default: raw number)
const props = defineProps({
  items: { type: Array, default: () => [] },
  height: { type: [Number, String], default: 220 },
  label: String,
  valueFormatter: { type: Function, default: (v) => String(v) },
});

const option = computed(() => {
  const p = palette();
  return {
    color: p.series,
    legend: { show: false },
    xAxis: { show: false }, yAxis: { show: false },
    tooltip: { trigger: 'item', valueFormatter: props.valueFormatter },
    series: [{
      type: 'pie', radius: ['38%', '70%'], avoidLabelOverlap: true,
      label: { formatter: '{b}: {d}%', fontSize: 11, color: p.muted },
      labelLine: { length: 8, length2: 6 },
      itemStyle: { borderColor: p.surface, borderWidth: 1 },
      data: props.items.map((i) => ({ name: i.name, value: i.value })),
    }],
  };
});
</script>

<template>
  <BaseChart :option="option" :height="height" :label="label" />
</template>
