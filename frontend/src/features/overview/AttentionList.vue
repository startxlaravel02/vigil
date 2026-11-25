<script setup>
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import ChartCard from '@/components/charts/ChartCard.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import { ago } from '@/utils/format';

const props = defineProps({ projectId: String });
const { data, loading } = useAsync(() => get('/overview/needs-attention', { projectId: props.projectId }), { watch: [() => props.projectId], events: ['monitor.state', 'incident.opened', 'incident.resolved'] });
</script>

<template>
  <ChartCard title="Needs attention" sub="Down, degraded or flapping monitors" :loading="loading && !data" :empty="!data?.data.length" empty-text="Everything is running smoothly 🎉" :min-height="300">
    <ul class="list">
      <li v-for="m in data.data" :key="m.id">
        <StatusBadge :status="m.state" dot />
        <RouterLink :to="`/monitors/${m.id}`" class="grow truncate nm">{{ m.name }}</RouterLink>
        <span v-if="m.flapping" class="flap">flapping</span>
        <span class="muted small msg truncate" :title="m.lastMessage">{{ m.lastMessage }}</span>
        <span class="muted small">{{ ago(m.since) }}</span>
        <RouterLink v-if="m.incidentId" :to="`/incidents/${m.incidentId}`" class="small">Incident</RouterLink>
      </li>
    </ul>
  </ChartCard>
</template>

<style scoped>
.list { list-style: none; margin: 0; padding: 0; overflow: auto; max-height: 240px; }
li { display: flex; align-items: center; gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--border); }
li:last-child { border: 0; }
.nm { font-weight: 500; color: var(--text); }
.msg { max-width: 150px; }
.flap { font-size: 11px; color: var(--maintenance); background: var(--maintenance-soft); border-radius: 8px; padding: 0 6px; }
</style>
