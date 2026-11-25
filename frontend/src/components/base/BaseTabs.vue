<script setup>
const model = defineModel();
defineProps({ tabs: { type: Array, required: true } });

function onKey(e, tabs) {
  const i = tabs.findIndex((t) => t.value === model.value);
  const next = { ArrowRight: i + 1, ArrowLeft: i - 1 }[e.key];
  if (next === undefined) return;
  model.value = tabs[(next + tabs.length) % tabs.length].value;
}
</script>

<template>
  <div class="tabs" role="tablist" @keydown="onKey($event, tabs)">
    <button v-for="t in tabs" :key="t.value" role="tab" type="button" :aria-selected="model === t.value" :tabindex="model === t.value ? 0 : -1" :class="{ on: model === t.value }" @click="model = t.value">
      {{ t.label }}<span v-if="t.count != null" class="count">{{ t.count }}</span>
    </button>
  </div>
</template>

<style scoped>
.tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--border); overflow-x: auto; scrollbar-width: none; -ms-overflow-style: none; }
.tabs::-webkit-scrollbar { display: none; }
button { border: 0; background: none; padding: 8px 12px; color: var(--muted); font-weight: 500; border-bottom: 2px solid transparent; margin-bottom: -1px; white-space: nowrap; }
button:hover { color: var(--text); }
button.on { color: var(--text); border-bottom-color: var(--primary); }
.count { margin-left: 6px; font-size: 11px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 0 6px; }
</style>
