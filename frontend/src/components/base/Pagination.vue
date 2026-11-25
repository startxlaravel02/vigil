<script setup>
import { computed } from 'vue';
import BaseButton from './BaseButton.vue';
import BaseSelect from './BaseSelect.vue';

const page = defineModel('page', { type: Number, default: 1 });
const pageSize = defineModel('pageSize', { type: Number, default: 25 });
const props = defineProps({ total: { type: Number, default: 0 }, sizes: { type: Array, default: () => [10, 25, 50, 100] } });
const pages = computed(() => Math.max(1, Math.ceil(props.total / pageSize.value)));
const from = computed(() => (props.total ? (page.value - 1) * pageSize.value + 1 : 0));
const to = computed(() => Math.min(props.total, page.value * pageSize.value));
</script>

<template>
  <div class="pg">
    <span class="muted small">{{ from }}–{{ to }} of {{ total }}</span>
    <div class="row">
      <BaseSelect v-model="pageSize" :options="sizes.map((s) => ({ value: s, label: `${s} / page` }))" size="sm" aria-label="Page size" @update:model-value="page = 1" />
      <BaseButton size="sm" icon="chevronLeft" :disabled="page <= 1" aria-label="Previous page" @click="page--" />
      <span class="small mono-num">{{ page }} / {{ pages }}</span>
      <BaseButton size="sm" icon="chevronRight" :disabled="page >= pages" aria-label="Next page" @click="page++" />
    </div>
  </div>
</template>

<style scoped>
.pg { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; border-top: 1px solid var(--border); flex-wrap: wrap; }
</style>
