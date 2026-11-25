<script setup>
import ChartCard from '@/components/charts/ChartCard.vue';

defineProps({ title: String, sub: String, rows: Array, loading: Boolean, emptyText: String, minHeight: { type: Number, default: 0 } });
</script>

<template>
  <ChartCard :title="title" :sub="sub" :loading="loading" :empty="!rows?.length" :empty-text="emptyText" :min-height="minHeight">
    <ul class="list">
      <li v-for="r in rows" :key="r.key">
        <div class="top"><RouterLink v-if="r.to" :to="r.to" class="nm truncate">{{ r.label }}</RouterLink><span v-else class="nm truncate">{{ r.label }}</span><strong class="mono-num small">{{ r.value }}</strong></div>
        <div class="bar"><i :style="{ width: `${Math.max(2, r.pct)}%`, background: r.color || 'var(--series-1)' }" /></div>
      </li>
    </ul>
  </ChartCard>
</template>

<style scoped>
.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
.top { display: flex; justify-content: space-between; gap: 8px; }
.nm { color: var(--text); }
.bar { height: 4px; border-radius: 2px; background: var(--surface-2); margin-top: 3px; overflow: hidden; }
.bar i { display: block; height: 100%; border-radius: 2px; }
</style>
