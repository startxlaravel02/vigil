<script setup>
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import ChartCard from '@/components/charts/ChartCard.vue';
import { num, ms } from '@/utils/format';

const props = defineProps({ projectId: String });
const rum = useAsync(() => get('/overview/rum', { projectId: props.projectId }), { watch: [() => props.projectId] });
const vital = (v, good, poor) => (v == null ? '' : v <= good ? 'up' : v <= poor ? 'degraded' : 'down');
</script>

<template>
  <ChartCard v-if="rum.loading.value || rum.data.value?.sites" title="Real user monitoring" sub="Core Web Vitals p75, last 24h" :loading="rum.loading.value && !rum.data.value" :empty="!rum.data.value?.sites" empty-text="No RUM sites sending data" :min-height="200">
    <template v-if="rum.data.value">
      <div class="vitals">
        <div><span class="muted small">LCP</span><strong :class="vital(rum.data.value.lcp, 2500, 4000)">{{ ms(rum.data.value.lcp) }}</strong></div>
        <div><span class="muted small">INP</span><strong :class="vital(rum.data.value.inp, 200, 500)">{{ ms(rum.data.value.inp) }}</strong></div>
        <div><span class="muted small">CLS</span><strong :class="vital(rum.data.value.cls, 0.1, 0.25)">{{ rum.data.value.cls == null ? '–' : (+rum.data.value.cls).toFixed(3) }}</strong></div>
      </div>
      <p class="muted small">{{ num(rum.data.value.views) }} page views · {{ num(rum.data.value.errors) }} JS errors · {{ rum.data.value.sites }} sites</p>
    </template>
  </ChartCard>
</template>

<style scoped>
.vitals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 8px; }
.vitals div { display: flex; flex-direction: column; }
.vitals strong { font-size: 20px; }
.up { color: var(--up); }
.degraded { color: var(--degraded); }
.down { color: var(--down); }
</style>
