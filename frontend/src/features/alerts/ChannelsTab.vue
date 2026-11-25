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
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseIcon from '@/components/base/BaseIcon.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import EmptyState from '@/components/base/EmptyState.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';
import SchemaField from '../monitors/SchemaField.vue';
import { defaultsFor, stripEmpty } from '../monitors/schema-utils';
import { CHANNELS, channelTypeOptions } from './channel-schemas';
import { ago } from '@/utils/format';

const emit = defineEmits(['changed']);
const org = useOrgStore();
const ui = useUiStore();
const { data, reload } = useAsync(() => get('/channels', { pageSize: 100 }));
const open = ref(false);
const edit = ref(null);
const form = ref({ type: 'email', name: '', config: {} });
const errors = ref({});
const busy = ref(false);
const removing = ref(null);
const testing = ref(null);

const def = computed(() => CHANNELS[form.value.type]);
const canManage = computed(() => org.can('alert.manage'));

function openForm(ch) {
  edit.value = ch;
  form.value = ch ? { type: ch.type, name: ch.name, config: clone(ch.config) } : { type: 'email', name: '', config: defaultsFor(CHANNELS.email.schema) };
  errors.value = {};
  open.value = true;
}

const setType = (t) => { form.value.type = t; form.value.config = defaultsFor(CHANNELS[t].schema) || {}; };

async function save() {
  busy.value = true;
  errors.value = {};
  try {
    const body = { name: form.value.name, config: stripEmpty(form.value.config) };
    if (edit.value) await patch(`/channels/${edit.value.id}`, body);
    else await post('/channels', { ...body, type: form.value.type });
    open.value = false;
    ui.success('Channel saved');
    reload();
    emit('changed');
  } catch (e) { errors.value = e.fieldErrors?.() || {}; if (!Object.keys(errors.value).length) ui.error(e); } finally { busy.value = false; }
}

async function test(ch) {
  testing.value = ch.id;
  try {
    const r = await post(`/channels/${ch.id}/test`);
    r.ok ? ui.success('Test notification sent') : ui.error(r.error || 'Test failed');
    reload();
  } catch (e) { ui.error(e); } finally { testing.value = null; }
}

async function remove() {
  await del(`/channels/${removing.value.id}`);
  reload();
  emit('changed');
}
</script>

<template>
  <div class="col" style="gap: 12px">
    <div class="spread"><p class="muted">Where alerts are delivered. Reuse channels across policies.</p><BaseButton v-if="canManage" variant="primary" icon="plus" @click="openForm(null)">Add channel</BaseButton></div>
    <EmptyState v-if="data && !data.data.length" icon="bell" title="No channels yet" text="Add email to receive alerts — in-app notifications already work out of the box." />
    <div class="grid cards">
      <article v-for="c in data?.data" :key="c.id" class="card card-pad ch">
        <div class="row"><span class="ic"><BaseIcon :name="CHANNELS[c.type]?.icon || 'bell'" :size="16" /></span><div class="grow"><strong>{{ c.name }}</strong><div class="muted small">{{ CHANNELS[c.type]?.label || c.type }}</div></div><StatusBadge :status="c.lastError ? 'failed' : c.verified ? 'up' : 'paused'" :label="c.lastError ? 'Error' : c.verified ? 'Verified' : 'Untested'" size="sm" /></div>
        <p v-if="c.lastError" class="error-text small">{{ c.lastError }}</p>
        <p class="muted small">{{ c.lastTestAt ? `Tested ${ago(c.lastTestAt)}` : 'Never tested' }}</p>
        <div v-if="canManage" class="row">
          <BaseButton size="sm" :loading="testing === c.id" icon="send" @click="test(c)">Test</BaseButton>
          <BaseButton size="sm" icon="edit" @click="openForm(c)">Edit</BaseButton>
          <BaseButton size="sm" variant="ghost" icon="trash" aria-label="Delete channel" @click="removing = c" />
        </div>
      </article>
    </div>

    <BaseModal v-model="open" :title="edit ? 'Edit channel' : 'Add channel'" width="520px">
      <form class="col" style="gap: 12px" @submit.prevent="save">
        <BaseSelect :model-value="form.type" label="Type" :options="channelTypeOptions" :disabled="!!edit" @update:model-value="setType" />
        <BaseInput v-model="form.name" label="Name" required placeholder="On-call email" :error="errors.name" />
        <SchemaField v-model="form.config" :schema="def.schema" path="config" name="config" required bare :secrets="def.secrets" :errors="errors" />
        <button type="submit" hidden />
      </form>
      <template #footer><BaseButton @click="open = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!form.name" @click="save">Save</BaseButton></template>
    </BaseModal>
    <ConfirmDialog :model-value="!!removing" danger title="Delete channel" :message="`Delete “${removing?.name}”? Policies using it will stop notifying here.`" confirm-label="Delete" @update:model-value="removing = null" @confirm="remove" />
  </div>
</template>

<style scoped>
.cards { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.ch { display: flex; flex-direction: column; gap: 8px; }
.ic { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; background: var(--primary-soft); color: var(--primary); }
</style>
