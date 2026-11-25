<script setup>
import { computed } from 'vue';

const props = defineProps({ values: { type: Array, default: () => [] }, width: { type: Number, default: 96 }, height: { type: Number, default: 24 }, color: { type: String, default: 'var(--primary)' } });

const path = computed(() => {
  const v = props.values.filter((x) => x != null);
  if (v.length < 2) return '';
  const [min, max] = [Math.min(...v), Math.max(...v)];
  const span = max - min || 1;
  const step = props.width / (v.length - 1);
  return v.map((y, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(props.height - 2 - ((y - min) / span) * (props.height - 4)).toFixed(1)}`).join('');
});
</script>

<template>
  <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
    <path v-if="path" :d="path" fill="none" :stroke="color" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    <line v-else x1="0" :x2="width" :y1="height / 2" :y2="height / 2" stroke="var(--border-strong)" stroke-dasharray="3 3" />
  </svg>
</template>
