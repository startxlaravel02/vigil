<script setup>
import { computed, ref } from 'vue';
import { post, patch, del } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useOrgStore } from '@/stores/org';
import { useCatalogStore } from '@/stores/catalog';
import { useUiStore } from '@/stores/ui';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import CodeBlock from '@/components/base/CodeBlock.vue';
import { ago } from '@/utils/format';
import { COUNTRIES } from '@/utils/countries';

const countryOptions = COUNTRIES.map((c) => ({ value: c.name, label: c.name }));

const auth = useAuthStore();
const org = useOrgStore();
const catalog = useCatalogStore();
const ui = useUiStore();
catalog.ensure();
const open = ref(false);
const f = ref({ name: '', region: '', allowPrivate: false });
const token = ref(null);
const busy = ref(false);
const admin = computed(() => org.can('org.admin'));
const canSetCountry = (l) => (l.builtin ? auth.isStaff : admin.value);

async function create() {
  busy.value = true;
  try {
    const p = await post('/locations', { name: f.value.name, ...(f.value.region ? { region: f.value.region } : {}), allowPrivate: f.value.allowPrivate });
    token.value = p.token;
    await catalog.reloadLocations();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

async function setCountry(l, region) {
  try {
    if (l.builtin) await patch(`/admin/locations/${l.id}`, { region: region || null });
    else await patch(`/locations/${l.id}`, { region: region || null });
    await catalog.reloadLocations();
  } catch (e) { ui.error(e); }
}

async function rotate(l) { token.value = (await post(`/locations/${l.id}/rotate-token`)).token; open.value = true; }
async function remove(l) { try { await del(`/locations/${l.id}`); await catalog.reloadLocations(); } catch (e) { ui.error(e); } }
const close = () => { open.value = false; token.value = null; f.value = { name: '', region: '', allowPrivate: false }; };
const isWindows = navigator.platform?.startsWith('Win') || navigator.userAgent.includes('Windows');
const shell = ref(isWindows ? 'ps' : 'sh');
const cmdSh = computed(() => `VIGIL_URL=${location.origin} VIGIL_PROBE_TOKEN=${token.value} node probe/agent.js`);
const cmdPs = computed(() => `$env:VIGIL_URL="${location.origin}"; $env:VIGIL_PROBE_TOKEN="${token.value}"; node probe/agent.js`);
</script>

<template>
  <section class="card">
    <div class="spread card-pad"><div><h2>Probe locations</h2><p class="muted small">Run checks from your own network with the standalone probe agent.</p></div><BaseButton v-if="admin" variant="primary" icon="plus" @click="open = true">Add private probe</BaseButton></div>
    <table><tbody>
      <tr v-for="l in catalog.locations" :key="l.id"><td><strong>{{ l.name }}</strong><div class="muted small">{{ l.builtin ? 'Built-in' : 'Private' }}{{ l.allowPrivate ? ' · private targets allowed' : '' }}</div></td>
        <td class="country">
          <BaseSelect v-if="canSetCountry(l)" :model-value="l.region || ''" placeholder="No country set" :options="countryOptions" size="sm" @update:model-value="setCountry(l, $event)" />
          <span v-else class="muted small">{{ l.region || '—' }}</span>
        </td>
        <td><StatusBadge :status="l.online ? 'up' : 'down'" :label="l.online ? 'Online' : 'Offline'" size="sm" /></td><td class="muted small">{{ l.builtin ? '' : `Seen ${ago(l.lastSeenAt)}` }}</td>
        <td class="r"><template v-if="admin && !l.builtin"><BaseButton size="sm" @click="rotate(l)">Rotate token</BaseButton> <BaseButton size="sm" variant="ghost" icon="trash" aria-label="Delete probe" @click="remove(l)" /></template></td></tr>
    </tbody></table>
  </section>
  <BaseModal :model-value="open" title="Private probe" width="560px" @update:model-value="close">
    <div v-if="token" class="col" style="gap: 10px">
      <p><strong>Run the agent</strong> on a machine inside your network. The token is shown once.</p>
      <div class="shell-toggle"><button type="button" :class="{ active: shell === 'sh' }" @click="shell = 'sh'">macOS / Linux</button><button type="button" :class="{ active: shell === 'ps' }" @click="shell = 'ps'">Windows PowerShell</button></div>
      <CodeBlock label="Command" :code="shell === 'ps' ? cmdPs : cmdSh" />
      <p class="muted small">Run this from inside the <code>backend</code> folder on that machine (it needs the project's code and dependencies, not just this one file).</p>
    </div>
    <form v-else class="col" style="gap: 12px" @submit.prevent="create"><BaseInput v-model="f.name" label="Name" required placeholder="e.g. Karachi VPS" autofocus /><BaseSelect v-model="f.region" label="Country (optional)" placeholder="No country set" :options="countryOptions" /><p class="muted small">The probe agent must actually run on a machine physically in this country — picking a country here doesn't move the check there by itself.</p><BaseSwitch v-model="f.allowPrivate" label="Allow checking private IP ranges" /></form>
    <template #footer><BaseButton @click="close">{{ token ? 'Done' : 'Cancel' }}</BaseButton><BaseButton v-if="!token" variant="primary" :loading="busy" :disabled="!f.name" @click="create">Create</BaseButton></template>
  </BaseModal>
</template>

<style scoped>
td { padding: 8px 16px; border-top: 1px solid var(--border); }
.r { text-align: right; white-space: nowrap; }
.country { min-width: 170px; }
.shell-toggle { display: flex; gap: 6px; }
.shell-toggle button { border: 1px solid var(--border-strong); background: var(--surface); border-radius: var(--radius-sm); padding: 5px 10px; font-size: 12.5px; cursor: pointer; color: var(--muted); }
.shell-toggle button.active { background: var(--primary); border-color: var(--primary); color: #fff; }
</style>
