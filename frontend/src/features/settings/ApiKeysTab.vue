<script setup>
import { ref } from 'vue';
import { get, post, del } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseCheckbox from '@/components/base/BaseCheckbox.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import CodeBlock from '@/components/base/CodeBlock.vue';
import { ago } from '@/utils/format';

const ui = useUiStore();
const list = useAsync(() => get('/api-keys', { pageSize: 100 }));
const open = ref(false);
const f = ref({ name: '', scopes: ['read'] });
const created = ref(null);
const busy = ref(false);
const SCOPES = [['read', 'Read'], ['write', 'Write'], ['ingest', 'Ingest']];

async function create() {
  busy.value = true;
  try { created.value = await post('/api-keys', f.value); list.reload(); } catch (e) { ui.error(e); } finally { busy.value = false; }
}
async function revoke(k) { await del(`/api-keys/${k.id}`); list.reload(); }
const close = () => { open.value = false; created.value = null; f.value = { name: '', scopes: ['read'] }; };
</script>

<template>
  <section class="card">
    <div class="spread card-pad"><div><h2>API keys</h2><p class="muted small">Authenticate with <code>Authorization: Bearer vgl_…</code>. Docs at <a href="/api/docs" target="_blank" rel="noopener">/api/docs</a>.</p></div><BaseButton variant="primary" icon="plus" @click="open = true">Create key</BaseButton></div>
    <p v-if="list.data.value && !list.data.value.data.length" class="muted card-pad small" style="padding-top: 0">No API keys yet.</p>
    <table v-else><tbody>
      <tr v-for="k in list.data.value?.data" :key="k.id"><td><strong>{{ k.name }}</strong><div class="muted small mono">{{ k.prefix }}…</div></td><td class="muted small">{{ k.scopes.join(', ') }}</td><td class="muted small">{{ k.lastUsedAt ? `Used ${ago(k.lastUsedAt)}` : 'Never used' }}</td><td class="r"><BaseButton size="sm" variant="ghost" @click="revoke(k)">Revoke</BaseButton></td></tr>
    </tbody></table>
  </section>
  <BaseModal :model-value="open" title="Create API key" width="460px" @update:model-value="close">
    <div v-if="created" class="col"><p><strong>Copy your key now.</strong> You will not be able to see it again.</p><CodeBlock :code="created.key" /></div>
    <form v-else class="col" style="gap: 12px" @submit.prevent="create"><BaseInput v-model="f.name" label="Name" required placeholder="CI pipeline" autofocus /><div><span class="lbl">Scopes</span><div class="row-wrap"><BaseCheckbox v-for="[v, l] in SCOPES" :key="v" v-model="f.scopes" :value="v" :label="l" /></div></div></form>
    <template #footer><BaseButton @click="close">{{ created ? 'Done' : 'Cancel' }}</BaseButton><BaseButton v-if="!created" variant="primary" :loading="busy" :disabled="f.name.length < 2 || !f.scopes.length" @click="create">Create</BaseButton></template>
  </BaseModal>
</template>

<style scoped>
td { padding: 8px 16px; border-top: 1px solid var(--border); }
.r { text-align: right; }
.lbl { display: block; font-size: 12px; font-weight: 500; margin-bottom: 4px; }
</style>
