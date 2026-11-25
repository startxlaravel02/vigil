<script setup>
import { ref, onBeforeUnmount, nextTick } from 'vue';

const props = defineProps({ align: { type: String, default: 'left' }, width: String, closeOnClick: { type: Boolean, default: true } });
const open = ref(false);
const root = ref(null);
const menu = ref(null);

const outside = (e) => { if (!root.value?.contains(e.target)) close(); };
const onKey = (e) => {
  if (e.key === 'Escape') close();
  if (!['ArrowDown', 'ArrowUp'].includes(e.key) || !menu.value) return;
  e.preventDefault();
  const items = [...menu.value.querySelectorAll('[role=menuitem]:not([disabled])')];
  const i = items.indexOf(document.activeElement);
  items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
};

async function toggle() {
  open.value = !open.value;
  if (open.value) {
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', onKey);
    await nextTick();
    menu.value?.querySelector('[role=menuitem]')?.focus();
  } else close();
}

function close() {
  open.value = false;
  document.removeEventListener('mousedown', outside);
  document.removeEventListener('keydown', onKey);
}
onBeforeUnmount(close);
defineExpose({ close });
</script>

<template>
  <div ref="root" class="dd">
    <span class="trigger" @click="toggle"><slot name="trigger" :open="open" /></span>
    <div v-if="open" ref="menu" class="menu" :class="props.align" role="menu" :style="{ minWidth: width }" @click="closeOnClick && close()">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.dd { position: relative; display: inline-flex; }
.trigger { display: inline-flex; }
.menu { position: absolute; top: calc(100% + 4px); z-index: 60; min-width: 180px; padding: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-md); }
.menu.left { left: 0; }
.menu.right { right: 0; }
.menu :deep([role=menuitem]) { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: 0; background: none; border-radius: 5px; text-align: left; color: var(--text); text-decoration: none; }
.menu :deep([role=menuitem]:hover), .menu :deep([role=menuitem]:focus) { background: var(--surface-2); outline: none; text-decoration: none; }
.menu :deep([role=menuitem].danger) { color: var(--down); }
.menu :deep(.sep) { height: 1px; background: var(--border); margin: 4px 0; }
.menu :deep(.group) { padding: 6px 10px 2px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
</style>
