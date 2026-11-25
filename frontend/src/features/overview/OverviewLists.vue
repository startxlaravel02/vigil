<script setup>
import { computed } from 'vue';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import RankedList from './RankedList.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import { ms, ago, duration, titleCase } from '@/utils/format';

const props = defineProps({ projectId: String });
const opts = { watch: [() => props.projectId] };
const q = () => ({ projectId: props.projectId });
const slow = useAsync(() => get('/overview/slowest', q()), opts);
const fail = useAsync(() => get('/overview/failures', q()), opts);
const exp = useAsync(() => get('/overview/expiring', q()), opts);
const recent = useAsync(() => get('/overview/recent-incidents', q()), { ...opts, events: ['incident.opened', 'incident.resolved'] });

const pct = (v, max) => (max ? (v / max) * 100 : 0);
const slowRows = computed(() => { const d = slow.data.value?.data || []; const max = Math.max(...d.map((r) => +r.avgMs)); return d.map((r) => ({ key: r.id, label: r.name, to: `/monitors/${r.id}`, value: ms(+r.avgMs), pct: pct(+r.avgMs, max) })); });
const locRows = computed(() => { const d = fail.data.value?.locations || []; return d.map((r) => ({ key: r.location, label: r.location, value: `${r.failures} / ${r.checks}`, pct: pct(r.failures, Math.max(...d.map((x) => x.failures))), color: 'var(--down)' })); });
const reasonRows = computed(() => { const d = fail.data.value?.reasons || []; return d.map((r) => ({ key: r.reason, label: titleCase(r.reason), value: r.count, pct: pct(r.count, d[0].count), color: 'var(--series-2)' })); });
const expRows = computed(() => (exp.data.value?.data || []).map((r) => { const d = Math.round(+r.daysLeft); return { key: r.id, label: r.name, to: `/monitors/${r.id}`, value: `${d}d`, pct: 100 - Math.min(100, (d / 60) * 100), color: d <= 7 ? 'var(--down)' : 'var(--degraded)' }; }));
</script>

<template>
  <RankedList title="Slowest endpoints" sub="Average, last 24h" :rows="slowRows" :loading="slow.loading.value && !slow.data.value" empty-text="No response data yet" :min-height="200" />
  <RankedList title="Failures by location" sub="Failed / total checks, last 24h" :rows="locRows" :loading="fail.loading.value && !fail.data.value" empty-text="No failures 🎉" :min-height="200" />
  <RankedList title="Failures by reason" sub="Last 24h" :rows="reasonRows" :loading="fail.loading.value && !fail.data.value" empty-text="No failures 🎉" :min-height="200" />
  <RankedList title="Expiring soon" sub="Certificates and domains within 60 days" :rows="expRows" :loading="exp.loading.value && !exp.data.value" empty-text="Nothing expires in the next 60 days" :min-height="200" />
  <ChartCard class="wide" title="Recent incidents" :loading="recent.loading.value && !recent.data.value" :empty="!recent.data.value?.data.length" empty-text="No incidents recorded" :min-height="200">
    <template #actions><RouterLink to="/incidents" class="small">View all</RouterLink></template>
    <ul class="inc">
      <li v-for="i in recent.data.value.data" :key="i.id">
        <StatusBadge :status="i.state" size="sm" />
        <RouterLink :to="`/incidents/${i.id}`" class="grow truncate nm">{{ i.monitorName }}</RouterLink>
        <span class="muted small truncate cause">{{ titleCase(i.cause || '') }}</span>
        <span class="muted small">{{ i.durationSec ? duration(i.durationSec) : 'ongoing' }}</span>
        <span class="muted small ago">{{ ago(i.startedAt) }}</span>
      </li>
    </ul>
  </ChartCard>
</template>

<style scoped>
.wide { grid-column: span 2; }
.inc { list-style: none; margin: 0; padding: 0; }
li { display: flex; align-items: center; gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--border); }
li:last-child { border: 0; }
.nm { color: var(--text); font-weight: 500; }
.cause { max-width: 130px; }
.ago { min-width: 70px; text-align: right; }
@media (max-width: 1100px) { .wide { grid-column: auto; } }
</style>
