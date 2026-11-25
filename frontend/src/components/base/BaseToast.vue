<script setup>
import { useUiStore } from '@/stores/ui';
import BaseIcon from './BaseIcon.vue';

const ui = useUiStore();
const ICON = { success: 'check', error: 'alertCircle', info: 'info' };
</script>

<template>
  <Teleport to="body">
    <div class="toasts" aria-live="polite">
      <TransitionGroup name="t">
        <div v-for="t in ui.toasts" :key="t.id" class="toast" :class="t.type" :role="t.type === 'error' ? 'alert' : 'status'">
          <BaseIcon :name="ICON[t.type]" :size="15" />
          <span class="grow">{{ t.message }}</span>
          <button type="button" aria-label="Dismiss" @click="ui.dismiss(t.id)"><BaseIcon name="x" :size="13" /></button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toasts { position: fixed; right: 16px; bottom: 16px; z-index: 200; display: flex; flex-direction: column; gap: 8px; width: min(380px, calc(100vw - 32px)); }
.toast { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; background: var(--surface); border: 1px solid var(--border); border-left-width: 3px; border-radius: var(--radius); box-shadow: var(--shadow-md); }
.toast.success { border-left-color: var(--up); }
.toast.error { border-left-color: var(--down); }
.toast.info { border-left-color: var(--primary); }
.toast.success svg { color: var(--up); }
.toast.error svg { color: var(--down); }
button { border: 0; background: none; color: var(--muted); padding: 2px; display: grid; }
.t-enter-active, .t-leave-active { transition: all 0.18s; }
.t-enter-from, .t-leave-to { opacity: 0; transform: translateY(8px); }
</style>
