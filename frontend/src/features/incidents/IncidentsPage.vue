<script setup>
import { useRouter } from 'vue-router';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import { useUrlState } from '@/composables/useUrlState';
import DataTable from '@/components/base/DataTable.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import SavedViews from '../monitors/SavedViews.vue';
import { ago, duration, titleCase } from '@/utils/format';

const router = useRouter();
const { state, reset } = useUrlState({ status: '', severity: '', q: '', sort: '-startedAt', page: 1, pageSize: 25 });
const params = () => ({ status: state.status || undefined, severity: state.severity || undefined, q: state.q || undefined, sort: state.sort, page: state.page, pageSize: state.pageSize });
const { data, loading } = useAsync(() => get('/incidents', params()), { watch: [() => ({ ...state })], events: ['incident.opened', 'incident.resolved', 'incident.updated'] });

const columns = [
  { key: 'monitorName', label: 'Monitor', sortKey: 'monitor', sortable: true },
  { key: 'state', label: 'State', width: '130px' },
  { key: 'severity', label: 'Severity', sortable: true, width: '120px' },
  { key: 'cause', label: 'Cause' },
  { key: 'startedAt', label: 'Started', sortable: true, width: '120px' },
  { key: 'durationSec', label: 'Duration', sortKey: 'duration', sortable: true, width: '120px' },
  { key: 'assigneeName', label: 'Assignee', width: '130px' },
];
let t;
const onSearch = (v) => { clearTimeout(t); t = setTimeout(() => { state.q = v; state.page = 1; }, 250); };
const applyView = (f) => { reset(); Object.assign(state, f); };
const hasFilters = () => state.status || state.severity || state.q;
</script>

<template>
  <div class="page">
    <div class="page-head"><div><h1>Incidents</h1><p class="sub">Every outage and degradation, with who handled it.</p></div></div>
    <DataTable v-model:page="state.page" v-model:page-size="state.pageSize" v-model:sort="state.sort" :columns="columns" :rows="data?.data || []" :total="data?.meta.total || 0" :loading="loading" clickable empty-icon="incident" empty-title="No incidents" empty-text="Nothing has gone wrong in this view." @row-click="(i) => router.push(`/incidents/${i.id}`)">
      <template #toolbar>
        <BaseInput :model-value="state.q" icon="search" placeholder="Search monitor…" size="sm" style="width: 200px" @update:model-value="onSearch" />
        <BaseSelect v-model="state.status" size="sm" :options="[{ value: '', label: 'Any state' }, { value: 'active', label: 'Active' }, { value: 'open', label: 'Open' }, { value: 'acknowledged', label: 'Acknowledged' }, { value: 'resolved', label: 'Resolved' }]" @update:model-value="state.page = 1" />
        <BaseSelect v-model="state.severity" size="sm" :options="[{ value: '', label: 'Any severity' }, { value: 'down', label: 'Down' }, { value: 'degraded', label: 'Degraded' }]" @update:model-value="state.page = 1" />
        <BaseButton v-if="hasFilters()" size="sm" variant="ghost" @click="reset">Clear</BaseButton>
        <div class="grow" />
        <SavedViews scope="incidents" :filters="{ ...state, page: 1 }" @apply="applyView" />
      </template>
      <template #cell-monitorName="{ row: i }"><strong>{{ i.monitorName }}</strong></template>
      <template #cell-state="{ row: i }"><StatusBadge :status="i.state" /></template>
      <template #cell-severity="{ row: i }"><StatusBadge :status="i.severity === 'down' ? 'down' : 'degraded'" :label="titleCase(i.severity)" size="sm" /></template>
      <template #cell-cause="{ row: i }"><span class="muted">{{ titleCase(i.cause || '–') }}</span></template>
      <template #cell-startedAt="{ row: i }"><span class="muted small">{{ ago(i.startedAt) }}</span></template>
      <template #cell-durationSec="{ row: i }"><span class="mono-num">{{ duration(i.durationSec) }}{{ i.resolvedAt ? '' : '…' }}</span></template>
      <template #cell-assigneeName="{ row: i }"><span class="muted">{{ i.assigneeName || '–' }}</span></template>
    </DataTable>
  </div>
</template>
