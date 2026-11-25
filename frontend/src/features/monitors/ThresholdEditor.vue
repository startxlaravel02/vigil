<script setup>
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';

const model = defineModel({ type: Array, default: () => [] });
defineProps({ metrics: Array });

const OPS = ['>', '>=', '<', '<=', '=='];
const MODES = [{ value: 'last_n', label: 'Last N checks' }, { value: 'avg_n', label: 'Average of N' }, { value: 'for_minutes', label: 'For N minutes' }];
const SEV = [{ value: 'degraded', label: 'Degraded' }, { value: 'down', label: 'Down' }];
const add = () => { model.value = [...model.value, { metric: 'responseMs', op: '>', value: 1000, mode: 'last_n', n: 3, severity: 'degraded' }]; };
const set = (i, k, v) => { model.value = model.value.map((t, x) => (x === i ? { ...t, [k]: v } : t)); };
</script>

<template>
  <div class="th">
    <p v-if="!model.length" class="muted small">No extra conditions. The monitor only fails when a check itself fails.</p>
    <div v-for="(t, i) in model" :key="i" class="r">
      <BaseInput :model-value="t.metric" label="Metric" size="sm" mono :list="metrics ? 'metric-names' : undefined" @update:model-value="set(i, 'metric', $event)" />
      <BaseSelect :model-value="t.op" label="Is" :options="OPS" size="sm" @update:model-value="set(i, 'op', $event)" />
      <BaseInput :model-value="t.value" label="Value" number size="sm" @update:model-value="set(i, 'value', $event)" />
      <BaseSelect :model-value="t.mode" label="Evaluate" :options="MODES" size="sm" @update:model-value="set(i, 'mode', $event)" />
      <BaseInput :model-value="t.n" label="N" number size="sm" @update:model-value="set(i, 'n', $event)" />
      <BaseSelect :model-value="t.severity" label="Marks as" :options="SEV" size="sm" @update:model-value="set(i, 'severity', $event)" />
      <BaseButton size="sm" variant="ghost" icon="x" aria-label="Remove condition" class="rm" @click="model = model.filter((_, x) => x !== i)" />
    </div>
    <datalist v-if="metrics" id="metric-names"><option v-for="m in metrics" :key="m" :value="m" /></datalist>
    <BaseButton size="sm" icon="plus" @click="add">Add condition</BaseButton>
  </div>
</template>

<style scoped>
.th { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.r { display: grid; grid-template-columns: 1.3fr 70px 90px 1.3fr 60px 1fr auto; gap: 8px; align-items: end; width: 100%; }
.rm { margin-bottom: 1px; }
@media (max-width: 900px) { .r { grid-template-columns: 1fr 1fr; } }
</style>
