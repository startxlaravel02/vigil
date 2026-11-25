<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { get, patch } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import { useUrlState } from '@/composables/useUrlState';
import DataTable from '@/components/base/DataTable.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import { dateOnly } from '@/utils/format';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();
const { state } = useUrlState({ q: '', plan: '', page: 1, pageSize: 25 });
const { data, loading, reload } = useAsync(() => get('/admin/orgs', { q: state.q || undefined, plan: state.plan || undefined, page: state.page, pageSize: state.pageSize }), { watch: [() => ({ ...state })] });
const plans = ref([]);
onMounted(async () => { plans.value = (await get('/admin/plans')).data.map((p) => ({ value: p.code, label: p.name })); });

const columns = [{ key: 'name', label: 'Organization' }, { key: 'plan', label: 'Plan', width: '150px' }, { key: 'billingStatus', label: 'Billing', width: '110px' }, { key: 'members', label: 'Members', width: '90px', align: 'right' }, { key: 'monitors', label: 'Monitors', width: '90px', align: 'right' }, { key: 'createdAt', label: 'Created', width: '110px' }, { key: 'actions', label: '', width: '120px' }];
let t;
const onSearch = (v) => { clearTimeout(t); t = setTimeout(() => { state.q = v; state.page = 1; }, 250); };
async function setPlan(o, plan) { try { await patch(`/admin/orgs/${o.id}`, { plan }); ui.success('Plan updated'); reload(); } catch (e) { ui.error(e); } }
async function impersonate(o) { try { await auth.impersonate(o.id); router.push('/overview'); } catch (e) { ui.error(e); } }
</script>

<template>
  <DataTable v-model:page="state.page" v-model:page-size="state.pageSize" :columns="columns" :rows="data?.data || []" :total="data?.meta.total || 0" :loading="loading" empty-icon="building" empty-title="No organizations">
    <template #toolbar>
      <BaseInput :model-value="state.q" icon="search" placeholder="Search name or slug…" size="sm" style="width: 240px" @update:model-value="onSearch" />
      <BaseSelect v-model="state.plan" :options="plans" placeholder="Any plan" size="sm" @update:model-value="state.page = 1" />
    </template>
    <template #cell-name="{ row: o }"><strong>{{ o.name }}</strong> <span class="muted small mono">{{ o.slug }}</span><span v-if="o.deletionScheduledAt" class="muted small"> · deleting</span></template>
    <template #cell-plan="{ row: o }"><BaseSelect :model-value="o.plan" :options="plans" size="sm" aria-label="Plan" @update:model-value="setPlan(o, $event)" /></template>
    <template #cell-billingStatus="{ row: o }"><StatusBadge :status="o.billingStatus" size="sm" /></template>
    <template #cell-createdAt="{ row: o }"><span class="muted small">{{ dateOnly(o.createdAt) }}</span></template>
    <template #cell-actions="{ row: o }"><BaseButton size="sm" @click="impersonate(o)">Impersonate</BaseButton></template>
  </DataTable>
</template>
