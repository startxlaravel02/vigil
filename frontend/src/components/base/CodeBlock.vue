<script setup>
import { ref } from 'vue';
import BaseIcon from './BaseIcon.vue';
import { useUiStore } from '@/stores/ui';

const props = defineProps({ code: { type: String, default: '' }, label: String });
const done = ref(false);

async function copy() {
  await navigator.clipboard?.writeText(props.code);
  done.value = true;
  useUiStore().success('Copied');
  setTimeout(() => { done.value = false; }, 1500);
}
</script>

<template>
  <div class="cb">
    <div v-if="label" class="lab">{{ label }}</div>
    <pre><code>{{ code }}</code></pre>
    <button type="button" aria-label="Copy" @click="copy"><BaseIcon :name="done ? 'check' : 'copy'" :size="14" /></button>
  </div>
</template>

<style scoped>
.cb { position: relative; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius-sm); }
.lab { padding: 6px 10px 0; font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
pre { margin: 0; padding: 10px 40px 10px 10px; overflow: auto; white-space: pre-wrap; word-break: break-all; }
button { position: absolute; top: 6px; right: 6px; border: 1px solid var(--border); background: var(--surface); color: var(--muted); border-radius: 5px; padding: 4px; display: grid; }
button:hover { color: var(--text); }
</style>
