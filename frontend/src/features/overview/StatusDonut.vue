<script setup>
import { computed } from 'vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import { palette } from '@/components/charts/theme';

const props = defineProps({ counts: Object, loading: Boolean });
const ITEMS = [['up', 'Up'], ['degraded', 'Degraded'], ['down', 'Down'], ['maintenance', 'Maintenance'], ['paused', 'Paused'], ['pending', 'Pending']];

const slices = computed(() => ITEMS.map(([k, name]) => ({ key: k, name, value: props.counts?.[k] || 0 })).filter((s) => s.value));
const option = computed(() => {
  const p = palette();
  return {
    tooltip: { trigger: 'item' },
    xAxis: { show: false },
    yAxis: { show: false },
    legend: { show: false },
    series: [{ type: 'pie', radius: ['62%', '86%'], center: ['50%', '50%'], avoidLabelOverlap: false, label: { show: false }, itemStyle: { borderColor: p.surface, borderWidth: 2, borderRadius: 4 }, data: slices.value.map((s) => ({ name: s.name, value: s.value, itemStyle: { color: p[s.key] || p.paused } })) }],
  };
});
</script>

<template>
  <ChartCard title="Monitor status" :loading="loading" :empty="!counts?.total" empty-text="No monitors yet" :min-height="300">
    <div class="wrap">
      <div class="donut">
        <BaseChart :option="option" :height="170" label="Monitor status distribution" />
        <div class="mid"><strong>{{ counts?.total }}</strong><span class="muted small">monitors</span></div>
      </div>
      <ul class="legend">
        <li v-for="s in slices" :key="s.key"><i :style="{ background: `var(--${s.key})` }" /><span class="grow">{{ s.name }}</span><strong class="mono-num">{{ s.value }}</strong></li>
      </ul>
    </div>
  </ChartCard>
</template>

<style scoped>
.wrap { display: flex; flex-direction: column; gap: 10px; justify-content: center; flex: 1; }
.donut { position: relative; }
.mid { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none; }
.mid strong { font-size: 24px; line-height: 1; }
.legend { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 2px 18px; }
.legend li { display: flex; align-items: center; gap: 8px; font-size: 12.5px; }
.legend i { width: 8px; height: 8px; border-radius: 2px; }
</style>
