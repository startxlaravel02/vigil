<script setup>
import { computed } from 'vue';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import ChartCard from '@/components/charts/ChartCard.vue';
import { dateTime, duration } from '@/utils/format';

const props = defineProps({ projectId: String });
const { data, loading } = useAsync(() => get('/overview/incident-timeline', { projectId: props.projectId }), { watch: [() => props.projectId], events: ['incident.opened', 'incident.resolved'] });

const DAY = 86400000;
const span = 7 * DAY;
const start = computed(() => Date.now() - span);

const lanes = computed(() => {
  const ends = [];
  return (data.value?.data || []).slice().reverse().map((i) => {
    const s = Math.max(new Date(i.startedAt).getTime(), start.value);
    const e = i.resolvedAt ? new Date(i.resolvedAt).getTime() : Date.now();
    let lane = ends.findIndex((x) => x <= s);
    if (lane < 0) lane = ends.push(0) - 1;
    ends[lane] = e + 3600000;
    return { ...i, lane, left: ((s - start.value) / span) * 100, width: Math.max(0.6, ((e - s) / span) * 100) };
  });
});

const ticks = computed(() => Array.from({ length: 7 }, (_, i) => ({ left: (i / 7) * 100, label: new Date(start.value + i * DAY).toLocaleDateString('en', { weekday: 'short' }) })));
const height = computed(() => Math.max(1, Math.max(0, ...lanes.value.map((l) => l.lane)) + 1) * 18 + 22);
</script>

<template>
  <ChartCard title="Incident timeline" sub="Last 7 days" :loading="loading && !data" :empty="!lanes.length" empty-text="No incidents in the last 7 days" :min-height="150">
    <div class="tl" :style="{ height: `${height}px` }">
      <i v-for="t in ticks" :key="t.label" class="tick" :style="{ left: `${t.left}%` }"><span>{{ t.label }}</span></i>
      <RouterLink v-for="i in lanes" :key="i.id" :to="`/incidents/${i.id}`" class="bar" :class="[i.severity, { open: !i.resolvedAt }]" :style="{ left: `${i.left}%`, width: `${i.width}%`, top: `${i.lane * 18 + 20}px` }" :title="`${i.monitorName} · ${dateTime(i.startedAt)}${i.resolvedAt ? ` · ${duration((new Date(i.resolvedAt) - new Date(i.startedAt)) / 1000)}` : ' · ongoing'}`"><span class="sr-only">{{ i.monitorName }}</span></RouterLink>
    </div>
  </ChartCard>
</template>

<style scoped>
.tl { position: relative; margin-top: 4px; }
.tick { position: absolute; top: 0; bottom: 0; border-left: 1px dashed var(--border); }
.tick span { position: absolute; top: 0; left: 4px; font-size: 11px; color: var(--muted); font-style: normal; }
.bar { position: absolute; height: 12px; border-radius: 3px; background: var(--degraded); min-width: 5px; }
.bar.critical, .bar.major { background: var(--down); }
.bar.open { outline: 2px solid color-mix(in srgb, var(--down) 35%, transparent); }
.bar:hover { filter: brightness(1.12); }
</style>
