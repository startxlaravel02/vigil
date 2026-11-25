<script setup>
import { computed } from 'vue';

const props = defineProps({ days: { type: Array, default: () => [] }, height: { type: Number, default: 22 }, count: { type: Number, default: 30 } });

const cells = computed(() => {
  const list = props.days.slice(-props.count);
  const pad = Array.from({ length: Math.max(0, props.count - list.length) }, () => ({ pct: null }));
  return [...pad, ...list];
});

const tone = (pct) => (pct == null ? 'none' : pct >= 99.9 ? 'up' : pct >= 99 ? 'ok' : pct >= 95 ? 'degraded' : 'down');
const title = (c) => (c.pct == null ? 'No data' : `${c.day || ''} · ${Number(c.pct).toFixed(2)}% uptime`);
</script>

<template>
  <div class="strip" :style="{ height: `${height}px` }" role="img" :aria-label="`Uptime for the last ${count} days`">
    <i v-for="(c, i) in cells" :key="i" :class="tone(c.pct)" :title="title(c)" />
  </div>
</template>

<style scoped>
.strip { display: flex; gap: 2px; align-items: stretch; min-width: 120px; }
i { flex: 1; min-width: 2px; border-radius: 2px; background: var(--border); }
i.up { background: var(--up); }
i.ok { background: color-mix(in srgb, var(--up) 60%, var(--degraded)); }
i.degraded { background: var(--degraded); }
i.down { background: var(--down); }
i:hover { outline: 2px solid var(--surface); filter: brightness(1.1); transform: scaleY(1.12); }
</style>
