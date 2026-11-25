<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { post } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import BaseIcon from '@/components/base/BaseIcon.vue';
import BaseButton from '@/components/base/BaseButton.vue';

const router = useRouter();
const org = useOrgStore();
const ui = useUiStore();
const url = ref('');
const busy = ref(false);

const normalize = (v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);

async function add() {
  const raw = url.value.trim();
  if (!raw) return;
  let parsed;
  try { parsed = new URL(normalize(raw)); } catch { ui.error('Enter a valid address, for example example.com'); return; }
  busy.value = true;
  try {
    const m = await post('/monitors', { type: 'website', name: parsed.hostname.replace(/^www\./, ''), projectId: org.projects[0]?.id, config: { url: parsed.href }, tags: [] });
    url.value = '';
    ui.success('Monitoring started');
    router.push(`/monitors/${m.id}`);
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}
</script>

<template>
  <form v-if="org.can('monitor.write')" class="qa" role="search" @submit.prevent="add">
    <BaseIcon name="globe" :size="16" />
    <input v-model="url" type="text" inputmode="url" placeholder="Paste a website address to start monitoring, e.g. example.com" aria-label="Website address" />
    <BaseButton type="submit" variant="primary" size="sm" :loading="busy" :disabled="!url.trim()">Add</BaseButton>
  </form>
</template>

<style scoped>
.qa { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 5px 0 12px; border: 1px solid var(--border-strong); border-radius: var(--radius); background: var(--surface); color: var(--muted); flex: 1; min-width: 260px; max-width: 560px; }
.qa:focus-within { border-color: var(--primary); box-shadow: var(--focus); }
input { flex: 1; border: 0; outline: 0; background: none; color: var(--text); min-width: 0; }
</style>
