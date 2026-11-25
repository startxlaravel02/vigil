<script setup>
import { useId, useAttrs, computed } from 'vue';
import BaseField from './BaseField.vue';

const model = defineModel();
defineProps({ label: String, hint: String, error: String, rows: { type: Number, default: 4 }, mono: Boolean, placeholder: String, required: Boolean });
const id = useId();
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
const rest = computed(() => { const { class: _c, style: _s, ...r } = attrs; return r; });
</script>

<template>
  <BaseField :class="$attrs.class" :style="$attrs.style" :label="label" :hint="hint" :error="error" :required="required" :for="id">
    <textarea :id="id" v-bind="rest" v-model="model" :rows="rows" :placeholder="placeholder" :class="{ mono, invalid: error }" />
  </BaseField>
</template>

<style scoped>
textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); outline: none; resize: vertical; line-height: 1.5; }
textarea.mono { font-family: var(--mono); font-size: 12.5px; }
textarea:focus { border-color: var(--primary); box-shadow: var(--focus); }
textarea.invalid { border-color: var(--down); }
</style>
