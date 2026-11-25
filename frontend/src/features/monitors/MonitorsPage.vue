<script setup>
import { computed, ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useCatalogStore } from '@/stores/catalog';
import { useAsync } from '@/composables/useAsync';
import { useUrlState } from '@/composables/useUrlState';
import DataTable from '@/components/base/DataTable.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import QuickAdd from './QuickAdd.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseDropdown from '@/components/base/BaseDropdown.vue';
import Sparkline from '@/components/charts/Sparkline.vue';
import { percent, ms, interval, ago } from '@/utils/format';
import SavedViews from './SavedViews.vue';

const org = useOrgStore();
const ui = useUiStore();
const catalog = useCatalogStore();
const router = useRouter();
const { state, reset } = useUrlState({ q: '', status: '', type: '', tag: '', project: '', sort: 'name', page: 1, pageSize: 25 });
const selected = ref([]);
const confirmDelete = ref(false);
const tagDialog = ref(false);
const newTag = ref('');

const params = () => ({ q: state.q || undefined, status: state.status || undefined, type: state.type || undefined, tag: state.tag || undefined, projectId: state.project || undefined, sort: state.sort || undefined, page: state.page, pageSize: state.pageSize });
const { data, loading, reload } = useAsync(() => get('/monitors', params()), { watch: [() => ({ ...state })], events: ['monitor.state', 'monitor.created', 'monitor.deleted'] });
const tags = useAsync(() => get('/monitors/tags'));

onMounted(() => catalog.ensure());

let t;
const onSearch = (v) => { clearTimeout(t); t = setTimeout(() => { state.q = v; state.page = 1; }, 250); };
const filterChange = () => { state.page = 1; selected.value = []; };

const columns = [
  { key: 'name', label: 'Monitor', sortable: true },
  { key: 'status', label: 'Status', sortable: true, width: '120px' },
  { key: 'uptime24h', label: 'Uptime 24h', width: '100px', align: 'right' },
  { key: 'avgMs24h', label: 'Avg', width: '80px', align: 'right' },
  { key: 'sparkline', label: '24h', width: '110px' },
  { key: 'intervalSec', label: 'Every', sortKey: 'interval', sortable: true, width: '70px' },
  { key: 'lastCheckedAt', label: 'Checked', sortKey: 'lastChecked', sortable: true, width: '110px' },
  { key: 'actions', label: '', width: '44px' },
];

const statusOptions = ['up', 'degraded', 'down', 'paused', 'maintenance', 'pending'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }));
const typeOptions = computed(() => catalog.types.map((t) => ({ value: t.type, label: t.label })));
const projectOptions = computed(() => org.projects.map((p) => ({ value: p.id, label: p.name })));
const tagOptions = computed(() => (tags.data.value?.data || []).map((x) => (typeof x === 'string' ? x : x.tag)));
const target = (m) => m.config?.url || m.config?.host || m.config?.domain || m.config?.address || '';
const hasFilters = computed(() => state.q || state.status || state.type || state.tag || state.project);

async function bulk(action, extra = {}) {
  try {
    await post('/monitors/bulk', { ids: selected.value, action, ...extra });
    ui.success(`${selected.value.length} monitors updated`);
    selected.value = [];
    reload();
  } catch (e) { ui.error(e); }
}

async function row(m, action) {
  try {
    await post(`/monitors/${m.id}/${action}`);
    ui.success(action === 'check' ? 'Check queued' : `Monitor ${action}d`);
    reload();
  } catch (e) { ui.error(e); }
}

const applyView = (filters) => { reset(); Object.assign(state, filters); };
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div><h1>Monitors</h1><p class="sub">{{ data?.meta.total ?? '–' }} monitors across {{ org.projects.length }} projects</p></div>
      <QuickAdd />
      <BaseButton v-if="org.can('monitor.write')" variant="primary" icon="plus" to="/monitors/new">Add monitor</BaseButton>
    </div>

    <DataTable v-model:page="state.page" v-model:page-size="state.pageSize" v-model:sort="state.sort" v-model:selected="selected" :columns="columns" :rows="data?.data || []" :total="data?.meta.total || 0" :loading="loading" selectable clickable empty-icon="monitor" :empty-title="hasFilters ? 'No monitors match' : 'No monitors yet'" :empty-text="hasFilters ? 'Try clearing some filters.' : 'Create a monitor to start tracking uptime.'" @row-click="(m) => router.push(`/monitors/${m.id}`)">
      <template #toolbar>
        <BaseInput :model-value="state.q" icon="search" placeholder="Search name or target…" size="sm" style="width: 220px" @update:model-value="onSearch" />
        <BaseSelect v-model="state.status" :options="statusOptions" placeholder="Any status" size="sm" @update:model-value="filterChange" />
        <BaseSelect v-model="state.type" :options="typeOptions" placeholder="Any type" size="sm" @update:model-value="filterChange" />
        <BaseSelect v-if="org.projects.length > 1" v-model="state.project" :options="projectOptions" placeholder="Any project" size="sm" @update:model-value="filterChange" />
        <BaseSelect v-if="tagOptions.length" v-model="state.tag" :options="tagOptions" placeholder="Any tag" size="sm" @update:model-value="filterChange" />
        <BaseButton v-if="hasFilters" size="sm" variant="ghost" @click="reset(); selected = []">Clear</BaseButton>
        <div class="grow" />
        <SavedViews scope="monitors" :filters="{ ...state, page: 1 }" @apply="applyView" />
      </template>
      <template #bulk>
        <template v-if="org.can('monitor.write')">
          <BaseButton size="sm" icon="pause" @click="bulk('pause')">Pause</BaseButton>
          <BaseButton size="sm" icon="play" @click="bulk('resume')">Resume</BaseButton>
          <BaseButton size="sm" icon="tag" @click="tagDialog = true">Add tag</BaseButton>
          <BaseButton size="sm" variant="danger" icon="trash" @click="confirmDelete = true">Delete</BaseButton>
        </template>
        <BaseButton size="sm" variant="ghost" @click="selected = []">Clear selection</BaseButton>
      </template>

      <template #cell-name="{ row: m }">
        <div class="nm"><StatusBadge :status="m.status" dot /><div class="grow"><strong class="truncate">{{ m.name }}</strong><div class="muted small truncate">{{ catalog.label(m.type) }} · {{ target(m) }}</div></div></div>
      </template>
      <template #cell-status="{ row: m }"><StatusBadge :status="m.status" /></template>
      <template #cell-uptime24h="{ row: m }"><span class="mono-num">{{ percent(m.uptime24h, 2) }}</span></template>
      <template #cell-avgMs24h="{ row: m }"><span class="mono-num">{{ ms(m.avgMs24h) }}</span></template>
      <template #cell-sparkline="{ row: m }"><Sparkline :values="m.sparkline" :color="m.status === 'down' ? 'var(--down)' : 'var(--primary)'" /></template>
      <template #cell-intervalSec="{ row: m }"><span class="muted">{{ interval(m.intervalSec) }}</span></template>
      <template #cell-lastCheckedAt="{ row: m }"><span class="muted small">{{ ago(m.lastCheckedAt) }}</span></template>
      <template #cell-actions="{ row: m }">
        <BaseDropdown align="right" @click.stop>
          <template #trigger><BaseButton size="sm" variant="ghost" icon="more" aria-label="Row actions" /></template>
          <RouterLink role="menuitem" :to="`/monitors/${m.id}`"><span>Open</span></RouterLink>
          <template v-if="org.can('monitor.write')">
            <button role="menuitem" type="button" @click="row(m, 'check')">Check now</button>
            <button role="menuitem" type="button" @click="row(m, m.paused ? 'resume' : 'pause')">{{ m.paused ? 'Resume' : 'Pause' }}</button>
            <RouterLink role="menuitem" :to="`/monitors/${m.id}/edit`">Edit</RouterLink>
          </template>
        </BaseDropdown>
      </template>
    </DataTable>

    <ConfirmDialog v-model="confirmDelete" danger title="Delete monitors" :message="`Permanently delete ${selected.length} monitors and their history?`" confirm-label="Delete" @confirm="bulk('delete')" />
    <BaseModal v-model="tagDialog" title="Add tag" width="360px">
      <BaseInput v-model="newTag" label="Tag" placeholder="production" @keyup.enter="newTag && (bulk('add_tags', { tags: [newTag] }), (tagDialog = false), (newTag = ''))" />
      <template #footer><BaseButton @click="tagDialog = false">Cancel</BaseButton><BaseButton variant="primary" :disabled="!newTag" @click="bulk('add_tags', { tags: [newTag] }); tagDialog = false; newTag = ''">Add</BaseButton></template>
    </BaseModal>
  </div>
</template>

<style scoped>
.nm { display: flex; align-items: center; gap: 10px; min-width: 0; }
.nm strong { display: block; font-weight: 550; }
</style>
