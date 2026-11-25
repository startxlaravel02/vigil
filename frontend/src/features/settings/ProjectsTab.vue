<script setup>
import { computed, ref } from 'vue';
import { get, post, patch, del } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';

const org = useOrgStore();
const ui = useUiStore();
const list = useAsync(() => get('/projects', { pageSize: 100 }));
const policies = useAsync(() => get('/policies', { pageSize: 100 }));
const open = ref(false);
const edit = ref(null);
const f = ref({ name: '', defaultPolicyId: null });
const busy = ref(false);
const removing = ref(null);
const admin = computed(() => org.can('org.admin'));
const policyOptions = computed(() => (policies.data.value?.data || []).map((p) => ({ value: p.id, label: p.name })));

function openForm(p) { edit.value = p; f.value = p ? { name: p.name, defaultPolicyId: p.defaultPolicyId } : { name: '', defaultPolicyId: null }; open.value = true; }

async function save() {
  busy.value = true;
  try {
    const body = { name: f.value.name, defaultPolicyId: f.value.defaultPolicyId || null };
    if (edit.value) await patch(`/projects/${edit.value.id}`, body); else await post('/projects', body);
    open.value = false;
    await Promise.all([list.reload(), org.loadProjects()]);
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

async function remove() {
  try { await del(`/projects/${removing.value.id}`); await Promise.all([list.reload(), org.loadProjects()]); } catch (e) { ui.error(e); }
}
</script>

<template>
  <section class="card">
    <div class="spread card-pad"><div><h2>Projects</h2><p class="muted small">Group monitors by product or environment and scope member access.</p></div><BaseButton v-if="admin" variant="primary" icon="plus" @click="openForm(null)">New project</BaseButton></div>
    <table><tbody>
      <tr v-for="p in list.data.value?.data" :key="p.id"><td><strong>{{ p.name }}</strong><div class="muted small mono">{{ p.slug }}</div></td><td class="muted small">{{ p.monitorCount }} monitors</td>
        <td class="r"><template v-if="admin"><BaseButton size="sm" icon="edit" @click="openForm(p)">Edit</BaseButton> <BaseButton size="sm" variant="ghost" icon="trash" aria-label="Delete project" @click="removing = p" /></template></td></tr>
    </tbody></table>
  </section>
  <BaseModal v-model="open" :title="edit ? 'Edit project' : 'New project'" width="420px">
    <form class="col" style="gap: 12px" @submit.prevent="save"><BaseInput v-model="f.name" label="Name" required autofocus /><BaseSelect v-model="f.defaultPolicyId" label="Default alert policy" :options="policyOptions" placeholder="Organization default" /></form>
    <template #footer><BaseButton @click="open = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="f.name.length < 2" @click="save">Save</BaseButton></template>
  </BaseModal>
  <ConfirmDialog :model-value="!!removing" danger title="Delete project" :message="`Delete “${removing?.name}”? Projects with monitors cannot be deleted.`" confirm-label="Delete" @update:model-value="removing = null" @confirm="remove" />
</template>

<style scoped>
td { padding: 8px 16px; border-top: 1px solid var(--border); }
.r { text-align: right; white-space: nowrap; }
</style>
