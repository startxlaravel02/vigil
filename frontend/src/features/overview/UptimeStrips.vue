<script setup>
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import ChartCard from '@/components/charts/ChartCard.vue';
import UptimeStrip from '@/components/charts/UptimeStrip.vue';

const props = defineProps({ projectId: String });
const { data, loading } = useAsync(() => get('/overview/uptime-strips', { projectId: props.projectId }), { watch: [() => props.projectId] });
const days = (m) => m.days.map((d) => ({ day: d.day, pct: d.uptime }));
const avg = (m) => { const v = m.days.filter((d) => d.uptime != null); return v.length ? (v.reduce((a, d) => a + d.uptime, 0) / v.length).toFixed(2) : '–'; };
</script>

<template>
  <ChartCard title="30-day uptime" sub="Daily availability per monitor" :loading="loading && !data" :empty="!data?.data.length" :min-height="260">
    <div class="rows">
      <div v-for="m in data.data" :key="m.id" class="r">
        <RouterLink :to="`/monitors/${m.id}`" class="nm truncate">{{ m.name }}</RouterLink>
        <UptimeStrip :days="days(m)" :height="18" />
        <span class="pct mono-num small">{{ avg(m) }}%</span>
      </div>
    </div>
  </ChartCard>
</template>

<style scoped>
.rows { display: flex; flex-direction: column; gap: 8px; overflow: auto; max-height: 300px; }
.r { display: grid; grid-template-columns: minmax(90px, 160px) 1fr 58px; gap: 12px; align-items: center; }
.nm { color: var(--text); font-weight: 500; }
.pct { text-align: right; color: var(--muted); }
</style>
