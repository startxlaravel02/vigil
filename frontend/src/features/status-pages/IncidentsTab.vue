<script setup>
import { ref } from 'vue';
import { get, post, del } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseTextarea from '@/components/base/BaseTextarea.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import EmptyState from '@/components/base/EmptyState.vue';
import { dateTime, titleCase } from '@/utils/format';

const props = defineProps({ pageId: String });
const ui = useUiStore();
const list = useAsync(() => get(`/status-pages/${props.pageId}/incidents`));
const open = ref(false);
const updating = ref(null);
const busy = ref(false);
const f = ref({});
const u = ref({ status: 'investigating', message: '' });

const INCIDENT = ['investigating', 'identified', 'monitoring', 'resolved'];
const MAINT = ['in_progress', 'completed'];
const blank = () => ({ kind: 'incident', title: '', message: '', impact: 'minor', startsAt: '', endsAt: '' });
const iso = (v) => (v ? new Date(v).toISOString() : undefined);
const openForm = () => { f.value = blank(); open.value = true; };

async function create() {
  busy.value = true;
  try {
    const v = f.value;
    await post(`/status-pages/${props.pageId}/incidents`, { kind: v.kind, title: v.title, message: v.message, impact: v.impact, ...(v.kind === 'maintenance' ? { startsAt: iso(v.startsAt), endsAt: iso(v.endsAt) } : {}) });
    open.value = false;
    list.reload();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

function openUpdate(i) { updating.value = i; u.value = { status: i.kind === 'maintenance' ? 'in_progress' : 'investigating', message: '' }; }

async function postUpdate() {
  busy.value = true;
  try {
    await post(`/status-pages/${props.pageId}/incidents/${updating.value.id}/updates`, u.value);
    updating.value = null;
    list.reload();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

async function remove(i) {
  await del(`/status-pages/${props.pageId}/incidents/${i.id}`);
  list.reload();
}
const tone = (s) => ({ resolved: 'up', completed: 'up', monitoring: 'maintenance', in_progress: 'maintenance', scheduled: 'maintenance' }[s] || 'down');
</script>

<template>
  <div class="col" style="gap: 12px">
    <div class="spread"><p class="muted">Post manual incidents and scheduled maintenance. Subscribers are emailed automatically.</p><BaseButton variant="primary" icon="plus" @click="openForm">New post</BaseButton></div>
    <EmptyState v-if="list.data.value && !list.data.value.data.length" icon="incident" title="No posts" text="Automatic incidents appear from monitors; use this for manual announcements." />
    <article v-for="i in list.data.value?.data" :key="i.id" class="card card-pad col" style="gap: 8px">
      <div class="row"><strong class="grow">{{ i.title }}</strong><StatusBadge :status="tone(i.status)" :label="titleCase(i.status)" size="sm" /><span class="muted small">{{ titleCase(i.kind) }} · {{ dateTime(i.startsAt) }}</span></div>
      <ul class="ups"><li v-for="(x, n) in i.updates || []" :key="n"><strong>{{ titleCase(x.status) }}</strong> <span class="muted small">{{ dateTime(x.createdAt) }}</span><p>{{ x.body }}</p></li></ul>
      <div class="row"><BaseButton size="sm" @click="openUpdate(i)">Post update</BaseButton><BaseButton size="sm" variant="ghost" icon="trash" aria-label="Delete post" @click="remove(i)" /></div>
    </article>

    <BaseModal v-model="open" title="New status post" width="520px">
      <form class="col" style="gap: 12px" @submit.prevent="create">
        <BaseSelect v-model="f.kind" label="Type" :options="[{ value: 'incident', label: 'Incident' }, { value: 'maintenance', label: 'Scheduled maintenance' }]" />
        <BaseInput v-model="f.title" label="Title" required />
        <BaseTextarea v-model="f.message" label="Message" :rows="3" required />
        <BaseSelect v-if="f.kind === 'incident'" v-model="f.impact" label="Impact" :options="[{ value: 'none', label: 'None' }, { value: 'minor', label: 'Minor' }, { value: 'major', label: 'Major outage' }]" />
        <div v-else class="g2"><BaseInput v-model="f.startsAt" type="datetime-local" label="Starts" required /><BaseInput v-model="f.endsAt" type="datetime-local" label="Ends" required /></div>
      </form>
      <template #footer><BaseButton @click="open = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!f.title || !f.message" @click="create">Publish</BaseButton></template>
    </BaseModal>
    <BaseModal :model-value="!!updating" title="Post an update" width="480px" @update:model-value="updating = null">
      <div class="col" style="gap: 12px"><BaseSelect v-model="u.status" label="Status" :options="(updating?.kind === 'maintenance' ? MAINT : INCIDENT).map((s) => ({ value: s, label: titleCase(s) }))" /><BaseTextarea v-model="u.message" label="Message" :rows="3" /></div>
      <template #footer><BaseButton @click="updating = null">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!u.message" @click="postUpdate">Post update</BaseButton></template>
    </BaseModal>
  </div>
</template>

<style scoped>
.ups { list-style: none; margin: 0; padding: 0 0 0 10px; border-left: 2px solid var(--border); display: flex; flex-direction: column; gap: 8px; }
.ups p { color: var(--muted); }
.g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
</style>
