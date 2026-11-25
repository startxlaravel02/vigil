<script setup>
import { computed } from 'vue';

const props = defineProps({ status: { type: String, default: 'paused' }, label: String, dot: Boolean, size: { type: String, default: 'md' } });

const META = {
  up: ['Up', 'up'], down: ['Down', 'down'], degraded: ['Degraded', 'degraded'], paused: ['Paused', 'paused'], maintenance: ['Maintenance', 'maintenance'], pending: ['Pending', 'paused'], unknown: ['Unknown', 'paused'],
  open: ['Open', 'down'], acknowledged: ['Acknowledged', 'degraded'], resolved: ['Resolved', 'up'], investigating: ['Investigating', 'down'], identified: ['Identified', 'degraded'], monitoring: ['Monitoring', 'maintenance'],
  operational: ['Operational', 'up'], major: ['Major', 'down'], minor: ['Minor', 'degraded'], critical: ['Critical', 'down'], warning: ['Warning', 'degraded'], info: ['Info', 'maintenance'],
  active: ['Active', 'up'], suspended: ['Suspended', 'down'], trialing: ['Trialing', 'maintenance'], past_due: ['Past due', 'degraded'], canceled: ['Canceled', 'paused'],
  sent: ['Sent', 'up'], failed: ['Failed', 'down'], scheduled: ['Scheduled', 'maintenance'], skipped: ['Skipped', 'paused'],
};
const meta = computed(() => META[props.status] || [props.status, 'paused']);
</script>

<template>
  <span class="badge" :class="[meta[1], size, { dot }]"><i aria-hidden="true" />{{ dot ? '' : label || meta[0] }}<span v-if="dot" class="sr-only">{{ label || meta[0] }}</span></span>
</template>

<style scoped>
.badge { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: 11px; font-size: 12px; font-weight: 500; white-space: nowrap; }
.badge.sm { height: 18px; padding: 0 6px; font-size: 11px; }
.badge i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.badge.dot { padding: 0; height: auto; background: none !important; }
.badge.dot i { width: 9px; height: 9px; }
.up { color: var(--up); background: var(--up-soft); }
.down { color: var(--down); background: var(--down-soft); }
.degraded { color: var(--degraded); background: var(--degraded-soft); }
.maintenance { color: var(--maintenance); background: var(--maintenance-soft); }
.paused { color: var(--muted); background: var(--paused-soft); }
.down.dot i { animation: pulse 1.6s infinite; }
@keyframes pulse { 50% { opacity: 0.4; } }
</style>
