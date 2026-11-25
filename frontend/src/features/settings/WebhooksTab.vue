<script setup>
import { ref } from 'vue';
import { get, post, patch, del } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseCheckbox from '@/components/base/BaseCheckbox.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseDrawer from '@/components/base/BaseDrawer.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import CodeBlock from '@/components/base/CodeBlock.vue';
import { dateTime } from '@/utils/format';

const ui = useUiStore();
const list = useAsync(() => get('/webhooks'));
const open = ref(false);
const f = ref({ url: '', events: ['*'] });
const secret = ref(null);
const busy = ref(false);
const log = ref(null);
const deliveries = ref([]);

async function create() {
  busy.value = true;
  try { const w = await post('/webhooks', f.value); secret.value = w.secret; list.reload(); } catch (e) { ui.error(e); } finally { busy.value = false; }
}

const close = () => { open.value = false; secret.value = null; f.value = { url: '', events: ['*'] }; };
async function toggle(w, active) { await patch(`/webhooks/${w.id}`, { active }); list.reload(); }
async function remove(w) { await del(`/webhooks/${w.id}`); list.reload(); }
async function ping(w) { await post(`/webhooks/${w.id}/ping`); ui.success('Ping queued'); }
async function showLog(w) { log.value = w; deliveries.value = (await get(`/webhooks/${w.id}/deliveries`)).data; }
const toggleEvent = (e, on) => { f.value.events = on ? [...f.value.events.filter((x) => x !== '*'), e] : f.value.events.filter((x) => x !== e); };
const tone = (s) => ({ sent: 'up', delivered: 'up', failed: 'down' }[s] || 'paused');
</script>

<template>
  <section class="card">
    <div class="spread card-pad"><div><h2>Webhooks</h2><p class="muted small">Receive signed JSON events (HMAC-SHA256 in <code>X-Vigil-Signature</code>).</p></div><BaseButton variant="primary" icon="plus" @click="open = true">Add endpoint</BaseButton></div>
    <table><tbody>
      <tr v-for="w in list.data.value?.data" :key="w.id"><td class="url"><strong class="mono small">{{ w.url }}</strong><div class="muted small">{{ w.events.join(', ') }}</div></td><td><BaseSwitch :model-value="w.active" aria-label="Active" @update:model-value="toggle(w, $event)" /></td>
        <td class="r"><BaseButton size="sm" @click="ping(w)">Ping</BaseButton> <BaseButton size="sm" @click="showLog(w)">Deliveries</BaseButton> <BaseButton size="sm" variant="ghost" icon="trash" aria-label="Delete webhook" @click="remove(w)" /></td></tr>
    </tbody></table>
    <p v-if="list.data.value && !list.data.value.data.length" class="muted small card-pad" style="padding-top: 0">No endpoints yet.</p>
  </section>
  <BaseModal :model-value="open" title="Add webhook endpoint" width="500px" @update:model-value="close">
    <div v-if="secret" class="col"><p><strong>Signing secret</strong> — shown once. Use it to verify signatures.</p><CodeBlock :code="secret" /></div>
    <form v-else class="col" style="gap: 12px" @submit.prevent="create"><BaseInput v-model="f.url" type="url" label="Endpoint URL" required placeholder="https://example.com/hooks/vigil" autofocus />
      <div><span class="lbl">Events</span><div class="row-wrap"><BaseCheckbox :model-value="f.events.includes('*')" label="All events" @update:model-value="f.events = $event ? ['*'] : []" /><BaseCheckbox v-for="e in list.data.value?.events || []" :key="e" :model-value="f.events.includes(e)" :label="e" :disabled="f.events.includes('*')" @update:model-value="toggleEvent(e, $event)" /></div></div></form>
    <template #footer><BaseButton @click="close">{{ secret ? 'Done' : 'Cancel' }}</BaseButton><BaseButton v-if="!secret" variant="primary" :loading="busy" :disabled="!f.url || !f.events.length" @click="create">Create</BaseButton></template>
  </BaseModal>
  <BaseDrawer :model-value="!!log" title="Recent deliveries" width="520px" @update:model-value="log = null">
    <p v-if="!deliveries.length" class="muted">No deliveries yet.</p>
    <div v-for="d in deliveries" :key="d.id" class="del"><div class="row"><StatusBadge :status="tone(d.status)" :label="d.status" size="sm" /><strong class="small">{{ d.event }}</strong><span class="grow" /><span class="muted small">{{ dateTime(d.createdAt) }}</span></div><div class="muted small">Attempts {{ d.attempts }}<template v-if="d.responseStatus"> · HTTP {{ d.responseStatus }}</template><template v-if="d.response"> · {{ d.response }}</template></div></div>
  </BaseDrawer>
</template>

<style scoped>
td { padding: 8px 16px; border-top: 1px solid var(--border); }
.url { max-width: 380px; word-break: break-all; }
.r { text-align: right; white-space: nowrap; }
.lbl { display: block; font-size: 12px; font-weight: 500; margin-bottom: 4px; }
.del { padding: 10px 0; border-bottom: 1px solid var(--border); }
</style>
