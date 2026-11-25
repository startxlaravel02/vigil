<script setup>
import { ref } from 'vue';
import { get, post, del } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import TagInput from '@/components/base/TagInput.vue';
import { ago, titleCase } from '@/utils/format';

const org = useOrgStore();
const ui = useUiStore();
const list = useAsync(() => get('/reports/schedules'));
const open = ref(false);
const busy = ref(false);
const f = ref({ frequency: 'weekly', recipients: [], projectId: null });
const isEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

async function save() {
  busy.value = true;
  try {
    await post('/reports/schedules', { frequency: f.value.frequency, recipients: f.value.recipients, projectId: f.value.projectId || null });
    open.value = false;
    list.reload();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

async function sendNow(s) {
  try { await post(`/reports/schedules/${s.id}/send`); ui.success('Report sent'); } catch (e) { ui.error(e); }
}

async function remove(s) { await del(`/reports/schedules/${s.id}`); list.reload(); }
</script>

<template>
  <section class="card card-pad col">
    <div class="spread"><div><h2>Scheduled delivery</h2><p class="muted small">Email a PDF-ready summary on a schedule.</p></div><BaseButton v-if="org.can('org.admin')" icon="plus" @click="open = true">Add schedule</BaseButton></div>
    <p v-if="list.data.value && !list.data.value.data.length" class="muted small">No schedules yet.</p>
    <div v-for="s in list.data.value?.data" :key="s.id" class="row it">
      <div class="grow"><strong>{{ titleCase(s.frequency) }}</strong><div class="muted small">{{ s.recipients.join(', ') }} · last sent {{ ago(s.lastSentAt) }}</div></div>
      <template v-if="org.can('org.admin')"><BaseButton size="sm" icon="send" @click="sendNow(s)">Send now</BaseButton><BaseButton size="sm" variant="ghost" icon="trash" aria-label="Delete schedule" @click="remove(s)" /></template>
    </div>
    <BaseModal v-model="open" title="Schedule report" width="460px">
      <div class="col" style="gap: 12px">
        <BaseSelect v-model="f.frequency" label="Frequency" :options="[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]" />
        <BaseSelect v-model="f.projectId" label="Project" :options="org.projects.map((p) => ({ value: p.id, label: p.name }))" placeholder="All projects" />
        <TagInput v-model="f.recipients" label="Recipients" placeholder="name@company.com" :validate="isEmail" />
      </div>
      <template #footer><BaseButton @click="open = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!f.recipients.length" @click="save">Save</BaseButton></template>
    </BaseModal>
  </section>
</template>

<style scoped>
.it { padding: 8px 0; border-top: 1px solid var(--border); }
</style>
