<script setup>
import Sparkline from './Sparkline.vue';
import SkeletonBlock from '../base/SkeletonBlock.vue';

defineProps({ label: String, hint: String, value: [String, Number], sub: String, delta: Number, deltaGood: { type: String, default: 'up' }, spark: Array, tone: String, loading: Boolean, to: [String, Object] });
const good = (d, dir) => (dir === 'up' ? d >= 0 : d <= 0);
</script>

<template>
  <component :is="to ? 'router-link' : 'div'" :to="to" class="kpi card" :class="tone">
    <div class="label" :title="hint">{{ label }}</div>
    <SkeletonBlock v-if="loading" h="28" w="70%" />
    <div v-else class="value mono-num">{{ value ?? '–' }}</div>
    <div class="foot">
      <span v-if="delta != null && !loading" class="delta" :class="good(delta, deltaGood) ? 'ok' : 'bad'">{{ delta >= 0 ? '▲' : '▼' }} {{ Math.abs(delta).toFixed(1) }}%</span>
      <span class="sub muted small">{{ sub }}</span>
      <Sparkline v-if="spark?.length" :values="spark" class="spark" :color="tone ? `var(--${tone})` : 'var(--primary)'" />
    </div>
  </component>
</template>

<style scoped>
.kpi { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; color: var(--text); text-decoration: none; min-width: 0; }
a.kpi:hover { border-color: var(--border-strong); text-decoration: none; }
.label { font-size: 12px; color: var(--muted); font-weight: 500; }
.value { font-size: 24px; font-weight: 650; letter-spacing: -0.02em; line-height: 1.2; }
.up .value { color: var(--up); }
.down .value { color: var(--down); }
.degraded .value { color: var(--degraded); }
.foot { display: flex; align-items: center; gap: 8px; min-height: 22px; }
.delta { font-size: 11.5px; font-weight: 600; }
.delta.ok { color: var(--up); }
.delta.bad { color: var(--down); }
.spark { margin-left: auto; }
</style>
