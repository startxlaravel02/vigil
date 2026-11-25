<script setup>
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseField from '@/components/base/BaseField.vue';

const model = defineModel({ type: Object, default: () => ({}) });
defineProps({ label: String, keyLabel: { type: String, default: 'Name' }, valueLabel: { type: String, default: 'Value' }, secret: Boolean });

const pairs = () => Object.entries(model.value || {});
const write = (list) => { model.value = Object.fromEntries(list.filter(([k]) => k !== '')); };
const update = (i, pos, v) => { const l = pairs(); l[i][pos] = v; model.value = Object.fromEntries(l); };
const add = () => { model.value = { ...model.value, '': '' }; };
const remove = (i) => write(pairs().filter((_, x) => x !== i));
</script>

<template>
  <BaseField :label="label">
    <div class="kv">
      <div v-for="([k, v], i) in pairs()" :key="i" class="r">
        <BaseInput :model-value="k" :placeholder="keyLabel" size="sm" mono @update:model-value="update(i, 0, $event)" />
        <BaseInput :model-value="v" :placeholder="valueLabel" :type="secret ? 'password' : 'text'" size="sm" mono @update:model-value="update(i, 1, $event)" />
        <BaseButton size="sm" variant="ghost" icon="x" aria-label="Remove" @click="remove(i)" />
      </div>
      <BaseButton size="sm" icon="plus" @click="add">Add</BaseButton>
    </div>
  </BaseField>
</template>

<style scoped>
.kv { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
.r { display: grid; grid-template-columns: 1fr 1.4fr auto; gap: 6px; width: 100%; }
</style>
