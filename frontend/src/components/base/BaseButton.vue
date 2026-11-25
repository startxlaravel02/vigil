<script setup>
import BaseIcon from './BaseIcon.vue';

defineProps({
  variant: { type: String, default: 'secondary' },
  size: { type: String, default: 'md' },
  icon: String,
  loading: Boolean,
  block: Boolean,
  type: { type: String, default: 'button' },
  to: [String, Object],
});
</script>

<template>
  <component :is="to ? 'router-link' : 'button'" :to="to" :type="to ? undefined : type" class="btn" :class="[variant, size, { block, loading }]" :disabled="!to && (loading || $attrs.disabled)">
    <span v-if="loading" class="spin" aria-hidden="true" />
    <BaseIcon v-else-if="icon" :name="icon" :size="size === 'sm' ? 14 : 15" />
    <span v-if="$slots.default" class="label"><slot /></span>
  </component>
</template>

<style scoped>
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); font-weight: 500; white-space: nowrap; text-decoration: none; transition: background 0.12s, border-color 0.12s; }
.btn:hover { background: var(--surface-2); text-decoration: none; }
.btn.sm { height: 26px; padding: 0 8px; font-size: 12px; }
.btn.block { width: 100%; }
.btn.primary { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.btn.primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.btn.danger { background: var(--down); border-color: var(--down); color: #fff; }
.btn.danger:hover { filter: brightness(0.93); }
.btn.ghost { border-color: transparent; background: transparent; }
.btn.ghost:hover { background: var(--surface-2); }
.btn.icon-only, .btn:not(:has(.label)) { padding: 0 8px; }
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
.spin { width: 13px; height: 13px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 0.7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
