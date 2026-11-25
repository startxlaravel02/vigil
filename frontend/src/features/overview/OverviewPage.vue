<script setup>
import { computed } from 'vue';
import { get } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useAsync } from '@/composables/useAsync';
import { useUrlState } from '@/composables/useUrlState';
import KpiCard from '@/components/charts/KpiCard.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import EmptyState from '@/components/base/EmptyState.vue';
import ResponseChart from './ResponseChart.vue';
import StatusDonut from './StatusDonut.vue';
import AttentionList from './AttentionList.vue';
import UptimeStrips from './UptimeStrips.vue';
import IncidentTimeline from './IncidentTimeline.vue';
import OverviewLists from './OverviewLists.vue';
import SideCards from './SideCards.vue';
import QuickAdd from '../monitors/QuickAdd.vue';
import { percent, ms, duration } from '@/utils/format';

const org = useOrgStore();
const { state } = useUrlState({ project: '' });
const projectId = computed(() => state.project || undefined);
const { data: s, loading } = useAsync(() => get('/overview/summary', { projectId: projectId.value }), { watch: [projectId], events: ['monitor.state', 'incident.opened', 'incident.resolved'] });

const delta = (cur, prev) => (cur != null && prev ? ((cur - prev) / prev) * 100 : null);
const projectOptions = computed(() => [{ value: '', label: 'All projects' }, ...org.projects.map((p) => ({ value: p.id, label: p.name }))]);
const m = computed(() => s.value?.monitors);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div><h1>Overview</h1><p class="sub">Health of everything you monitor, at a glance.</p></div>
      <QuickAdd />
      <div class="row">
        <BaseSelect v-if="org.projects.length > 1" v-model="state.project" :options="projectOptions" size="sm" aria-label="Project" />
        <BaseButton v-if="org.can('monitor.write')" variant="primary" icon="plus" to="/monitors/new">Add monitor</BaseButton>
      </div>
    </div>

    <EmptyState v-if="m && !m.total" icon="monitor" title="No monitors yet" text="Create your first monitor to start collecting uptime and response-time data.">
      <BaseButton variant="primary" icon="plus" to="/monitors/new">Create monitor</BaseButton>
    </EmptyState>

    <template v-else>
      <div class="kpis">
        <KpiCard label="Monitors" :value="m?.total" :sub="m ? `${m.up} up · ${m.down} down · ${m.paused} paused` : ''" :loading="loading && !s" to="/monitors" />
        <KpiCard label="Currently down" :value="m?.down" :tone="m?.down ? 'down' : 'up'" :sub="m?.down ? `of ${m.total} monitors${m.degraded ? ` · ${m.degraded} degraded` : ''}` : m?.degraded ? `${m.degraded} degraded` : 'All clear'" :loading="loading && !s" to="/monitors?status=down" />
        <KpiCard label="Uptime (24h)" :value="percent(s?.uptime.value, 3)" :delta="delta(s?.uptime.value, s?.uptime.previous)" sub="vs previous 24h" :loading="loading && !s" />
        <KpiCard label="Avg response" :value="ms(s?.avgResponseMs.value)" :delta="delta(s?.avgResponseMs.value, s?.avgResponseMs.previous)" delta-good="down" sub="vs previous 24h" :loading="loading && !s" />
        <KpiCard label="Open incidents" :value="s?.incidents.open" :tone="s?.incidents.open ? 'down' : undefined" :sub="`${s?.incidents.last24h ?? 0} in last 24h`" :loading="loading && !s" to="/incidents?state=open" />
        <KpiCard label="MTTR (30d)" :value="s?.mttrSec == null ? '–' : duration(s.mttrSec)" :sub="`${s?.checks24h?.toLocaleString() ?? 0} checks / 24h`" :loading="loading && !s" />
      </div>

      <div class="grid g-main">
        <ResponseChart :project-id="projectId" />
        <StatusDonut :counts="m" :loading="loading && !s" />
      </div>
      <div class="grid g-two">
        <AttentionList :project-id="projectId" />
        <UptimeStrips :project-id="projectId" />
      </div>
      <IncidentTimeline :project-id="projectId" class="block" />
      <div class="grid g-four"><OverviewLists :project-id="projectId" /></div>
      <div class="grid g-four"><SideCards :project-id="projectId" /></div>
    </template>
  </div>
</template>

<style scoped>
.kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.g-main { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); margin-bottom: 14px; }
.g-two { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 14px; }
.g-four { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 14px; }
.block { margin-bottom: 14px; }
@media (max-width: 1280px) { .kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 1100px) { .g-main, .g-two, .g-four { grid-template-columns: 1fr; } }
@media (max-width: 600px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
