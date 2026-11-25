<script setup>
import { useId, useAttrs, computed } from 'vue';
import BaseField from './BaseField.vue';

const model = defineModel();

defineProps({ label: String, hint: String, error: String, options: { type: Array, default: () => [] }, placeholder: String, size: { type: String, default: 'md' }, required: Boolean });
const id = useId();
const val = (o) => (typeof o === 'object' ? o.value : o);
const text = (o) => (typeof o === 'object' ? o.label : o);
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
const rest = computed(() => { const { class: _c, style: _s, ...r } = attrs; return r; });
</script>

<template>
  <BaseField :class="$attrs.class" :style="$attrs.style" :label="label" :hint="hint" :error="error" :required="required" :for="id">
    <select :id="id" v-bind="rest" v-model="model" :class="{ invalid: error, sm: size === 'sm' }">
      <option v-if="placeholder !== undefined" :value="model === null || model === undefined ? null : ''">{{ placeholder }}</option>
      <slot>
        <option v-for="o in options" :key="val(o)" :value="val(o)" :disabled="o.disabled">{{ text(o) }}</option>
      </slot>
    </select>
  </BaseField>
</template>

<style scoped>
select { width: 100%; height: 32px; padding: 0 28px 0 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); outline: none; appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23667085' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 9px center; }
select.sm { height: 28px; font-size: 12.5px; }
select:focus { border-color: var(--primary); box-shadow: var(--focus); }
select.invalid { border-color: var(--down); }
</style>
