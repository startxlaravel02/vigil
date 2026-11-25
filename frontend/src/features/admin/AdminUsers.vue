<script setup>
import { get, patch } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import { useUrlState } from '@/composables/useUrlState';
import DataTable from '@/components/base/DataTable.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import { ago } from '@/utils/format';

const ui = useUiStore();
const { state } = useUrlState({ q: '', page: 1, pageSize: 25 });
const { data, loading, reload } = useAsync(() => get('/admin/users', { q: state.q || undefined, page: state.page, pageSize: state.pageSize }), { watch: [() => ({ ...state })] });
const columns = [{ key: 'name', label: 'User' }, { key: 'status', label: 'Status', width: '110px' }, { key: 'orgs', label: 'Orgs', width: '70px', align: 'right' }, { key: 'lastLoginAt', label: 'Last login', width: '120px' }, { key: 'actions', label: '', width: '230px' }];
let t;
const onSearch = (v) => { clearTimeout(t); t = setTimeout(() => { state.q = v; state.page = 1; }, 250); };
async function update(u, body) { try { await patch(`/admin/users/${u.id}`, body); reload(); } catch (e) { ui.error(e); } }
</script>

<template>
  <DataTable v-model:page="state.page" v-model:page-size="state.pageSize" :columns="columns" :rows="data?.data || []" :total="data?.meta.total || 0" :loading="loading" empty-icon="users" empty-title="No users">
    <template #toolbar><BaseInput :model-value="state.q" icon="search" placeholder="Search name or email…" size="sm" style="width: 260px" @update:model-value="onSearch" /></template>
    <template #cell-name="{ row: u }"><strong>{{ u.name }}</strong><span v-if="u.isStaff" class="staff">staff</span><div class="muted small">{{ u.email }}</div></template>
    <template #cell-status="{ row: u }"><StatusBadge :status="u.status" size="sm" /></template>
    <template #cell-lastLoginAt="{ row: u }"><span class="muted small">{{ ago(u.lastLoginAt) }}</span></template>
    <template #cell-actions="{ row: u }"><BaseButton size="sm" @click="update(u, { status: u.status === 'active' ? 'suspended' : 'active' })">{{ u.status === 'active' ? 'Suspend' : 'Reinstate' }}</BaseButton> <BaseButton size="sm" variant="ghost" @click="update(u, { isStaff: !u.isStaff })">{{ u.isStaff ? 'Revoke staff' : 'Make staff' }}</BaseButton></template>
  </DataTable>
</template>

<style scoped>
.staff { margin-left: 6px; font-size: 10px; text-transform: uppercase; background: var(--maintenance-soft); color: var(--maintenance); border-radius: 8px; padding: 1px 6px; }
</style>
