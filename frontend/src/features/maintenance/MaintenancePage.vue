<script setup>
import { ref, computed } from 'vue';
import { get, post, del } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import EmptyState from '@/components/base/EmptyState.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';
import { dateTime, titleCase } from '@/utils/format';

const org = useOrgStore();
const ui = useUiStore();
const wins = useAsync(() => get('/maintenance-windows'), { events: ['monitor.state'] });
const monitors = useAsync(() => get('/monitors', { pageSize: 100 }));
const groups = useAsync(() => get('/groups'));
const open = ref(false);
const busy = ref(false);
const removing = ref(null);
const f = ref({});

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const blank = () => ({ name: '', scopeType: 'monitor', scopeId: null, mode: 'once', startsAt: '', endsAt: '', cron: '0 3 * * 0', durationMin: 60, timezone: tz });
const scopeOptions = computed(() => ({
  monitor: (monitors.data.value?.data || []).map((m) => ({ value: m.id, label: m.name })),
  group: (groups.data.value?.data || []).map((g) => ({ value: g.id, label: g.name })),
  project: org.projects.map((p) => ({ value: p.id, label: p.name })),
}[f.value.scopeType] || []));

const openForm = () => { f.value = blank(); open.value = true; };
const iso = (local) => new Date(local).toISOString();

async function save() {
  busy.value = true;
  try {
    const v = f.value;
    const body = { name: v.name, scopeType: v.scopeType, scopeId: v.scopeId, timezone: v.timezone, ...(v.mode === 'once' ? { startsAt: iso(v.startsAt), endsAt: iso(v.endsAt) } : { cron: v.cron, durationMin: v.durationMin }) };
    await post('/maintenance-windows', body);
    open.value = false;
    ui.success('Maintenance window scheduled');
    wins.reload();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

async function remove() {
  await del(`/maintenance-windows/${removing.value.id}`);
  wins.reload();
}
const when = (w) => (w.cron ? `Recurring · ${w.cron} (${w.durationMin} min, ${w.timezone})` : `${dateTime(w.startsAt)} → ${dateTime(w.endsAt)}`);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div><h1>Maintenance</h1><p class="sub">Silence alerts and exclude downtime from uptime during planned work.</p></div>
      <BaseButton v-if="org.can('monitor.write')" variant="primary" icon="plus" @click="openForm">Schedule window</BaseButton>
    </div>
    <EmptyState v-if="wins.data.value && !wins.data.value.data.length" icon="wrench" title="No maintenance windows" text="Schedule one before deploys or infrastructure changes." />
    <div class="col">
      <article v-for="w in wins.data.value?.data" :key="w.id" class="card card-pad row">
        <div class="grow"><div class="row"><strong>{{ w.name }}</strong><StatusBadge :status="w.active ? 'maintenance' : 'scheduled'" :label="w.active ? 'In progress' : 'Scheduled'" size="sm" /></div>
          <div class="muted small">{{ titleCase(w.scopeType) }}: {{ w.scopeName }} · {{ when(w) }}</div></div>
        <BaseButton v-if="org.can('monitor.write')" variant="ghost" size="sm" icon="trash" aria-label="Delete window" @click="removing = w" />
      </article>
    </div>

    <BaseModal v-model="open" title="Schedule maintenance" width="520px">
      <form class="col" style="gap: 12px" @submit.prevent="save">
        <BaseInput v-model="f.name" label="Name" required placeholder="Database upgrade" />
        <div class="g2">
          <BaseSelect v-model="f.scopeType" label="Applies to" :options="[{ value: 'monitor', label: 'A monitor' }, { value: 'group', label: 'A group' }, { value: 'project', label: 'A project' }]" @update:model-value="f.scopeId = null" />
          <BaseSelect v-model="f.scopeId" label="Target" :options="scopeOptions" placeholder="Select…" required />
        </div>
        <BaseSelect v-model="f.mode" label="Schedule" :options="[{ value: 'once', label: 'One time' }, { value: 'cron', label: 'Recurring' }]" />
        <div v-if="f.mode === 'once'" class="g2"><BaseInput v-model="f.startsAt" type="datetime-local" label="Starts" required /><BaseInput v-model="f.endsAt" type="datetime-local" label="Ends" required /></div>
        <div v-else class="g2"><BaseInput v-model="f.cron" label="Cron expression" mono hint="e.g. 0 3 * * 0 = Sundays 03:00" /><BaseInput v-model="f.durationMin" number label="Duration (minutes)" /></div>
        <BaseInput v-model="f.timezone" label="Timezone" />
      </form>
      <template #footer><BaseButton @click="open = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!f.name || !f.scopeId" @click="save">Schedule</BaseButton></template>
    </BaseModal>
    <ConfirmDialog :model-value="!!removing" danger title="Delete window" :message="`Delete “${removing?.name}”?`" confirm-label="Delete" @update:model-value="removing = null" @confirm="remove" />
  </div>
</template>

<style scoped>
.g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
</style>
