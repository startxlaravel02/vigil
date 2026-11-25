<script setup>
import { clone } from '@/utils/clone';
import { ref, computed } from 'vue';
import { get, post, patch, del } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseCheckbox from '@/components/base/BaseCheckbox.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import EmptyState from '@/components/base/EmptyState.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';

const props = defineProps({ refreshKey: Number });
const org = useOrgStore();
const ui = useUiStore();
const policies = useAsync(() => get('/policies', { pageSize: 100 }), { watch: [() => props.refreshKey] });
const channels = useAsync(() => get('/channels', { pageSize: 100 }), { watch: [() => props.refreshKey] });
const members = useAsync(() => get(`/orgs/${org.currentId}/members`, { pageSize: 100 }));
const open = ref(false);
const edit = ref(null);
const busy = ref(false);
const removing = ref(null);
const quiet = ref(false);
const f = ref({});

const blank = () => ({ name: '', steps: [{ delayMin: 0, channelIds: [], userIds: [] }], quietHours: { start: '22:00', end: '07:00', timezone: 'UTC', allowCritical: true }, repeatMinutes: null, repeatMax: 0 });
const canManage = computed(() => org.can('alert.manage'));
const chName = (id) => channels.data.value?.data.find((c) => c.id === id)?.name || '?';

function openForm(p) {
  edit.value = p;
  f.value = p ? clone({ ...p, quietHours: p.quietHours || blank().quietHours }) : blank();
  quiet.value = !!p?.quietHours;
  open.value = true;
}

const toggle = (list, id, on) => (on ? [...list, id] : list.filter((x) => x !== id));
const addStep = () => f.value.steps.push({ delayMin: (f.value.steps.at(-1)?.delayMin || 0) + 10, channelIds: [], userIds: [] });

async function save() {
  busy.value = true;
  try {
    const v = f.value;
    const body = { name: v.name, steps: v.steps, quietHours: quiet.value ? v.quietHours : null, repeatMinutes: v.repeatMinutes || null, repeatMax: v.repeatMax || 0 };
    if (edit.value) await patch(`/policies/${edit.value.id}`, body);
    else await post('/policies', body);
    open.value = false;
    ui.success('Policy saved');
    policies.reload();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

async function remove() {
  await del(`/policies/${removing.value.id}`);
  policies.reload();
}
</script>

<template>
  <div class="col" style="gap: 12px">
    <div class="spread"><p class="muted">Escalation steps decide who is notified, and when.</p><BaseButton v-if="canManage" variant="primary" icon="plus" @click="openForm(null)">New policy</BaseButton></div>
    <EmptyState v-if="policies.data.value && !policies.data.value.data.length" icon="layers" title="No policies yet" text="Create a policy, then assign it to monitors." />
    <article v-for="p in policies.data.value?.data" :key="p.id" class="card card-pad">
      <div class="spread"><div><strong>{{ p.name }}</strong><span class="muted small"> · used by {{ p.monitorCount }} monitors</span></div>
        <div v-if="canManage" class="row"><BaseButton size="sm" icon="edit" @click="openForm(p)">Edit</BaseButton><BaseButton size="sm" variant="ghost" icon="trash" aria-label="Delete policy" @click="removing = p" /></div></div>
      <ol class="steps">
        <li v-for="(s, i) in p.steps" :key="i"><span class="when">{{ s.delayMin ? `After ${s.delayMin} min` : 'Immediately' }}</span><span>{{ [...s.channelIds.map(chName), ...(s.userIds.length ? [`${s.userIds.length} people`] : [])].join(', ') || 'No recipients' }}</span></li>
      </ol>
      <p v-if="p.quietHours" class="muted small">Quiet hours {{ p.quietHours.start }}–{{ p.quietHours.end }} {{ p.quietHours.timezone }}<template v-if="p.quietHours.allowCritical"> · critical alerts still sent</template></p>
    </article>

    <BaseModal v-model="open" :title="edit ? 'Edit policy' : 'New policy'" width="640px">
      <div class="col" style="gap: 14px">
        <BaseInput v-model="f.name" label="Name" required placeholder="Production on-call" />
        <div v-for="(s, i) in f.steps" :key="i" class="step">
          <div class="spread"><strong>Step {{ i + 1 }}</strong><button v-if="f.steps.length > 1" class="link-btn small" type="button" @click="f.steps.splice(i, 1)">Remove</button></div>
          <BaseInput v-model="s.delayMin" number label="Notify after (minutes)" style="max-width: 200px" />
          <div><span class="lbl">Channels</span><div class="row-wrap"><BaseCheckbox v-for="c in channels.data.value?.data" :key="c.id" :model-value="s.channelIds.includes(c.id)" :label="c.name" @update:model-value="s.channelIds = toggle(s.channelIds, c.id, $event)" /></div></div>
          <div><span class="lbl">People</span><div class="row-wrap"><BaseCheckbox v-for="m in members.data.value?.data" :key="m.id" :model-value="s.userIds.includes(m.id)" :label="m.name" @update:model-value="s.userIds = toggle(s.userIds, m.id, $event)" /></div></div>
        </div>
        <div><BaseButton size="sm" icon="plus" :disabled="f.steps.length >= 8" @click="addStep">Add escalation step</BaseButton></div>
        <div class="g2"><BaseInput v-model="f.repeatMinutes" number label="Repeat reminder every (min)" hint="Empty for no reminders" /><BaseInput v-model="f.repeatMax" number label="Max reminders" /></div>
        <BaseSwitch v-model="quiet" label="Quiet hours" />
        <div v-if="quiet" class="g3"><BaseInput v-model="f.quietHours.start" label="From" placeholder="22:00" /><BaseInput v-model="f.quietHours.end" label="To" placeholder="07:00" /><BaseInput v-model="f.quietHours.timezone" label="Timezone" /></div>
        <BaseSwitch v-if="quiet" v-model="f.quietHours.allowCritical" label="Still send critical (down) alerts" />
      </div>
      <template #footer><BaseButton @click="open = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!f.name" @click="save">Save</BaseButton></template>
    </BaseModal>
    <ConfirmDialog :model-value="!!removing" danger title="Delete policy" :message="`Delete “${removing?.name}”?`" confirm-label="Delete" @update:model-value="removing = null" @confirm="remove" />
  </div>
</template>

<style scoped>
.steps { list-style: none; margin: 10px 0 4px; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.steps li { display: flex; gap: 10px; }
.when { min-width: 110px; color: var(--muted); }
.step { border: 1px solid var(--border); border-radius: var(--radius); padding: 12px; display: flex; flex-direction: column; gap: 10px; background: var(--surface-2); }
.lbl { display: block; font-size: 12px; font-weight: 500; margin-bottom: 4px; }
.g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.g3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
</style>
