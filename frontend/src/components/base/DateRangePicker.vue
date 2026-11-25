<script setup>
import { computed } from 'vue';

const model = defineModel({ type: String, default: '24h' });
const props = defineProps({ options: { type: Array, default: () => ['24h', '7d', '30d', '90d'] } });
const label = (o) => ({ '1h': '1h', '6h': '6h', '24h': '24h', '7d': '7d', '30d': '30d', '90d': '90d' })[o] || o;
const items = computed(() => props.options.map((o) => (typeof o === 'object' ? o : { value: o, label: label(o) })));
</script>

<template>
  <div class="seg" role="radiogroup" aria-label="Time range">
    <button v-for="o in items" :key="o.value" type="button" role="radio" :aria-checked="model === o.value" :class="{ on: model === o.value }" @click="model = o.value">{{ o.label }}</button>
  </div>
</template>

<style scoped>
.seg { display: inline-flex; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); overflow: hidden; background: var(--surface); }
button { border: 0; background: none; height: 28px; padding: 0 10px; font-size: 12.5px; color: var(--muted); font-weight: 500; }
button + button { border-left: 1px solid var(--border); }
button:hover { color: var(--text); }
button.on { background: var(--primary-soft); color: var(--primary); }
</style>
