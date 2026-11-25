<script setup>
import { useId, useAttrs, computed } from 'vue';
import BaseField from './BaseField.vue';
import BaseIcon from './BaseIcon.vue';

const model = defineModel();
defineProps({ label: String, hint: String, error: String, type: { type: String, default: 'text' }, placeholder: String, required: Boolean, icon: String, mono: Boolean, number: Boolean, size: { type: String, default: 'md' } });
const id = useId();

function onInput(e, isNumber) {
  const v = e.target.value;
  model.value = isNumber ? (v === '' ? null : Number(v)) : v;
}
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
const rest = computed(() => { const { class: _c, style: _s, ...r } = attrs; return r; });
</script>

<template>
  <BaseField :class="$attrs.class" :style="$attrs.style" :label="label" :hint="hint" :error="error" :required="required" :for="id">
    <div class="wrap" :class="{ invalid: error, sm: size === 'sm' }">
      <BaseIcon v-if="icon" :name="icon" :size="14" class="lead" />
      <input :id="id" v-bind="rest" :value="model" :type="number ? 'number' : type" :placeholder="placeholder" :required="required" :class="{ mono, pad: icon }" @input="onInput($event, number)" />
      <slot name="suffix" />
    </div>
  </BaseField>
</template>

<style scoped>
.wrap { position: relative; display: flex; align-items: center; }
input { width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); outline: none; }
.sm input { height: 28px; font-size: 12.5px; }
input.pad { padding-left: 30px; }
input.mono { font-family: var(--mono); font-size: 12.5px; }
input:focus { border-color: var(--primary); box-shadow: var(--focus); }
input::placeholder { color: var(--muted); opacity: 0.8; }
input:disabled { background: var(--surface-2); color: var(--muted); }
.invalid input { border-color: var(--down); }
.lead { position: absolute; left: 10px; color: var(--muted); pointer-events: none; }
</style>
