<script setup>
import { useAttrs, computed } from 'vue';

const model = defineModel();
defineProps({ label: String, hint: String, value: null });
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
const rest = computed(() => { const { class: _c, style: _s, ...r } = attrs; return r; });
</script>

<template>
  <label class="cb" :class="$attrs.class" :style="$attrs.style">
    <input v-model="model" type="checkbox" :value="value" v-bind="rest" />
    <span class="box" aria-hidden="true" />
    <span v-if="label || $slots.default" class="text"><slot>{{ label }}</slot><small v-if="hint" class="muted"> {{ hint }}</small></span>
  </label>
</template>

<style scoped>
.cb { display: inline-flex; align-items: flex-start; gap: 8px; cursor: pointer; }
input { position: absolute; opacity: 0; width: 0; height: 0; }
.box { flex: none; width: 16px; height: 16px; margin-top: 1px; border: 1.5px solid var(--border-strong); border-radius: 4px; background: var(--surface); display: grid; place-items: center; transition: 0.1s; }
input:checked + .box { background: var(--primary); border-color: var(--primary); }
input:checked + .box::after { content: ''; width: 8px; height: 4px; border-left: 2px solid var(--on-primary); border-bottom: 2px solid var(--on-primary); transform: rotate(-45deg) translate(1px, -1px); }
input:focus-visible + .box { box-shadow: var(--focus); }
input:disabled + .box { opacity: 0.5; }
</style>
