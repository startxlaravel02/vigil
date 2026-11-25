<script setup>
import { useAttrs, computed } from 'vue';

const model = defineModel();
defineProps({ label: String, hint: String });
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
const rest = computed(() => { const { class: _c, style: _s, ...r } = attrs; return r; });
</script>

<template>
  <label class="sw" :class="$attrs.class" :style="$attrs.style">
    <input v-model="model" type="checkbox" role="switch" v-bind="rest" />
    <span class="track" aria-hidden="true"><span class="thumb" /></span>
    <span v-if="label || $slots.default" class="text"><slot>{{ label }}</slot><small v-if="hint" class="muted"> {{ hint }}</small></span>
  </label>
</template>

<style scoped>
.sw { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; }
input { position: absolute; opacity: 0; width: 0; height: 0; }
.track { flex: none; width: 30px; height: 18px; border-radius: 10px; background: var(--border-strong); position: relative; transition: background 0.15s; }
.thumb { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform 0.15s; box-shadow: 0 1px 2px rgba(0,0,0,.3); }
input:checked + .track { background: var(--primary); }
input:checked + .track .thumb { transform: translateX(12px); }
input:focus-visible + .track { box-shadow: var(--focus); }
input:disabled + .track { opacity: 0.5; }
</style>
