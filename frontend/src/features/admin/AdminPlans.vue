<script setup>
import { ref } from 'vue';
import { get, patch } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import TagInput from '@/components/base/TagInput.vue';

const ui = useUiStore();
const plans = useAsync(() => get('/admin/plans'));
const edit = ref(null);
const f = ref({});
const busy = ref(false);
const FIELDS = [['priceMonthCents', 'Price (cents / month)'], ['maxMonitors', 'Max monitors'], ['minIntervalSec', 'Min interval (sec)'], ['maxLocations', 'Max locations'], ['maxMembers', 'Max members'], ['maxStatusPages', 'Max status pages'], ['retentionDays', 'Retention (days)']];

function open(p) { edit.value = p; f.value = { ...p }; }
async function save() {
  busy.value = true;
  try {
    const body = Object.fromEntries(Object.entries(f.value).filter(([k]) => !['code', 'id', 'sortOrder', 'createdAt'].includes(k)));
    await patch(`/admin/plans/${edit.value.code}`, Object.fromEntries(['name', 'active', 'channelTypes', ...FIELDS.map(([k]) => k)].filter((k) => body[k] !== undefined).map((k) => [k, body[k]])));
    edit.value = null;
    plans.reload();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}
</script>

<template>
  <div class="card">
    <table>
      <thead><tr><th>Plan</th><th class="r">Price</th><th class="r">Monitors</th><th class="r">Interval</th><th class="r">Members</th><th class="r">Retention</th><th /></tr></thead>
      <tbody><tr v-for="p in plans.data.value?.data" :key="p.code"><td><strong>{{ p.name }}</strong> <span class="muted small mono">{{ p.code }}</span><span v-if="!p.active" class="muted small"> · hidden</span></td><td class="r mono-num">${{ p.priceMonthCents / 100 }}</td><td class="r">{{ p.maxMonitors }}</td><td class="r">{{ p.minIntervalSec }}s</td><td class="r">{{ p.maxMembers }}</td><td class="r">{{ p.retentionDays }}d</td><td class="r"><BaseButton size="sm" icon="edit" @click="open(p)">Edit</BaseButton></td></tr></tbody>
    </table>
  </div>
  <BaseModal :model-value="!!edit" :title="`Edit ${edit?.name}`" width="560px" @update:model-value="edit = null">
    <div class="g"><BaseInput v-model="f.name" label="Name" /><BaseInput v-for="[k, l] in FIELDS" :key="k" v-model="f[k]" number :label="l" /></div>
    <TagInput v-model="f.channelTypes" label="Channel types" class="mt" /><BaseSwitch v-model="f.active" label="Visible to customers" class="mt" />
    <template #footer><BaseButton @click="edit = null">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" @click="save">Save</BaseButton></template>
  </BaseModal>
</template>

<style scoped>
th { text-align: left; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); padding: 0 12px; height: 34px; background: var(--surface-2); }
td { padding: 8px 12px; border-top: 1px solid var(--border); }
.r { text-align: right; }
.g { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.mt { margin-top: 12px; display: flex; }
</style>
