<script setup>
import { ref } from 'vue';
import BaseField from './BaseField.vue';

const model = defineModel({ type: Array, default: () => [] });
const props = defineProps({ label: String, hint: String, error: String, placeholder: { type: String, default: 'Type and press Enter' }, validate: Function, number: Boolean });
const draft = ref('');

function add() {
  const parts = draft.value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const next = [...model.value];
  for (const p of parts) {
    const v = props.number ? Number(p) : p;
    if (props.number && !Number.isFinite(v)) continue;
    if (props.validate && !props.validate(v)) continue;
    if (!next.includes(v)) next.push(v);
  }
  model.value = next;
  draft.value = '';
}

function onKey(e) {
  if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
  else if (e.key === 'Backspace' && !draft.value && model.value.length) model.value = model.value.slice(0, -1);
}
</script>

<template>
  <BaseField :label="label" :hint="hint" :error="error">
    <div class="box" :class="{ invalid: error }" @click="$refs.inp.focus()">
      <span v-for="t in model" :key="t" class="chip">{{ t }}<button type="button" :aria-label="`Remove ${t}`" @click.stop="model = model.filter((x) => x !== t)">×</button></span>
      <input ref="inp" v-model="draft" :placeholder="model.length ? '' : placeholder" @keydown="onKey" @blur="add" />
    </div>
  </BaseField>
</template>

<style scoped>
.box { display: flex; flex-wrap: wrap; gap: 4px; min-height: 32px; padding: 3px 6px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); }
.box:focus-within { border-color: var(--primary); box-shadow: var(--focus); }
.box.invalid { border-color: var(--down); }
.chip { display: inline-flex; align-items: center; gap: 4px; background: var(--primary-soft); color: var(--primary); border-radius: 4px; padding: 0 6px; font-size: 12px; line-height: 22px; }
.chip button { border: 0; background: none; color: inherit; padding: 0; line-height: 1; font-size: 14px; }
input { flex: 1; min-width: 100px; border: 0; outline: none; background: transparent; height: 24px; }
</style>
