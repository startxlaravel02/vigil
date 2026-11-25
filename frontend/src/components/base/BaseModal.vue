<script setup>
import { watch, nextTick, ref, onBeforeUnmount } from 'vue';
import BaseIcon from './BaseIcon.vue';

const open = defineModel({ type: Boolean, default: false });
const props = defineProps({ title: String, ariaLabel: String, width: { type: String, default: '480px' }, drawer: Boolean, persistent: Boolean });
const panel = ref(null);
let previous = null;

const close = () => { if (!props.persistent) open.value = false; };

function trap(e) {
  if (e.key === 'Escape') return close();
  if (e.key !== 'Tab' || !panel.value) return;
  const items = [...panel.value.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')];
  if (!items.length) return;
  const [first, last] = [items[0], items[items.length - 1]];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

watch(open, async (v) => {
  if (v) {
    previous = document.activeElement;
    document.addEventListener('keydown', trap);
    document.body.style.overflow = 'hidden';
    await nextTick();
    (panel.value?.querySelector('[autofocus],input,select,textarea') || panel.value)?.focus();
  } else {
    document.removeEventListener('keydown', trap);
    document.body.style.overflow = '';
    previous?.focus?.();
  }
});
onBeforeUnmount(() => { document.removeEventListener('keydown', trap); document.body.style.overflow = ''; });
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="overlay" :class="{ drawer }" @mousedown.self="close">
        <div ref="panel" class="panel" role="dialog" aria-modal="true" :aria-label="ariaLabel || title" tabindex="-1" :style="{ width }">
          <header v-if="title || $slots.header">
            <slot name="header"><h2>{{ title }}</h2></slot>
            <button class="x" type="button" aria-label="Close" @click="open = false"><BaseIcon name="x" /></button>
          </header>
          <div class="body"><slot /></div>
          <footer v-if="$slots.footer"><slot name="footer" /></footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: var(--overlay); display: grid; place-items: center; z-index: 100; padding: 16px; }
.overlay.drawer { place-items: stretch end; padding: 0; }
.panel { max-width: 100%; max-height: calc(100vh - 32px); display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: var(--shadow-md); outline: none; }
.drawer .panel { max-height: 100vh; height: 100vh; border-radius: 0; border-width: 0 0 0 1px; animation: slide 0.18s ease-out; }
header { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid var(--border); }
.x { border: 0; background: none; color: var(--muted); display: grid; padding: 4px; border-radius: 6px; }
.x:hover { background: var(--surface-2); color: var(--text); }
.body { padding: 16px; overflow: auto; flex: 1; }
footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--border); }
.fade-enter-active, .fade-leave-active { transition: opacity 0.12s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
@keyframes slide { from { transform: translateX(24px); opacity: 0; } }
</style>
