<script setup>
import { computed, ref } from 'vue';
import { get, post, patch, del } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';
import CodeBlock from '@/components/base/CodeBlock.vue';
import { ago, initials, dateOnly } from '@/utils/format';

const org = useOrgStore();
const auth = useAuthStore();
const ui = useUiStore();
const base = computed(() => `/orgs/${org.currentId}`);
const members = useAsync(() => get(`${base.value}/members`, { pageSize: 100 }));
const invites = useAsync(() => get(`${base.value}/invitations`).catch(() => ({ data: [] })));
const admin = computed(() => org.can('org.admin'));
const open = ref(false);
const invite = ref({ email: '', role: 'member' });
const link = ref('');
const busy = ref(false);
const removing = ref(null);
const roles = [{ value: 'admin', label: 'Admin' }, { value: 'member', label: 'Member' }, { value: 'viewer', label: 'Viewer' }];

async function send() {
  busy.value = true;
  try {
    const res = await post(`${base.value}/invitations`, invite.value);
    link.value = res.link || (res.token ? `${location.origin}/invite/${res.token}` : '');
    ui.success('Invitation sent');
    invites.reload();
    if (!link.value) open.value = false;
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

async function setRole(m, role) {
  try { await patch(`${base.value}/members/${m.id}`, { role }); members.reload(); } catch (e) { ui.error(e); members.reload(); }
}

async function remove() { await del(`${base.value}/members/${removing.value.id}`); members.reload(); }
async function revoke(i) { await del(`${base.value}/invitations/${i.id}`); invites.reload(); }
const close = () => { open.value = false; link.value = ''; invite.value = { email: '', role: 'member' }; };
</script>

<template>
  <section class="card">
    <div class="spread card-pad"><div><h2>Members</h2><p class="muted small">{{ members.data.value?.meta.total ?? 0 }} people have access.</p></div><BaseButton v-if="admin" variant="primary" icon="plus" @click="open = true">Invite</BaseButton></div>
    <table>
      <tbody>
        <tr v-for="m in members.data.value?.data" :key="m.id">
          <td class="av"><span>{{ initials(m.name) }}</span></td>
          <td><strong>{{ m.name }}</strong><span v-if="m.id === auth.user.id" class="muted"> (you)</span><div class="muted small">{{ m.email }}<template v-if="m.twoFactor"> · 2FA</template></div></td>
          <td class="muted small">Joined {{ dateOnly(m.joinedAt) }}</td>
          <td class="r"><BaseSelect v-if="admin && m.id !== auth.user.id && m.role !== 'owner'" :model-value="m.role" :options="roles" size="sm" aria-label="Role" @update:model-value="setRole(m, $event)" /><span v-else class="role">{{ m.role }}</span></td>
          <td class="r"><BaseButton v-if="admin && m.id !== auth.user.id && m.role !== 'owner'" size="sm" variant="ghost" icon="trash" aria-label="Remove member" @click="removing = m" /></td>
        </tr>
      </tbody>
    </table>
  </section>
  <section v-if="invites.data.value?.data.length" class="card">
    <div class="card-pad"><h2>Pending invitations</h2></div>
    <table><tbody><tr v-for="i in invites.data.value.data" :key="i.id"><td>{{ i.email }}</td><td class="muted small">{{ i.role }} · expires {{ ago(i.expiresAt) }}</td><td class="r"><BaseButton v-if="admin" size="sm" variant="ghost" @click="revoke(i)">Revoke</BaseButton></td></tr></tbody></table>
  </section>
  <BaseModal :model-value="open" title="Invite a teammate" width="440px" @update:model-value="close">
    <div v-if="link" class="col"><p class="muted small">Email delivery may be unavailable on this server. You can also share the link directly.</p><CodeBlock :code="link" /></div>
    <form v-else class="col" style="gap: 12px" @submit.prevent="send"><BaseInput v-model="invite.email" type="email" label="Email" required autofocus /><BaseSelect v-model="invite.role" label="Role" :options="roles" /></form>
    <template #footer><BaseButton @click="close">{{ link ? 'Done' : 'Cancel' }}</BaseButton><BaseButton v-if="!link" variant="primary" :loading="busy" :disabled="!invite.email" @click="send">Send invite</BaseButton></template>
  </BaseModal>
  <ConfirmDialog :model-value="!!removing" danger title="Remove member" :message="`Remove ${removing?.name} from this organization?`" confirm-label="Remove" @update:model-value="removing = null" @confirm="remove" />
</template>

<style scoped>
td { padding: 8px 12px; border-top: 1px solid var(--border); }
.r { text-align: right; }
.av { width: 44px; } .av span { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--primary-soft); color: var(--primary); font-size: 11px; font-weight: 700; }
.role { text-transform: capitalize; color: var(--muted); }
</style>
