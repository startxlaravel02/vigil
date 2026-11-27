<script setup>
import { ref, onBeforeUnmount, nextTick } from 'vue';

const props = defineProps({ align: { type: String, default: 'left' }, width: String, closeOnClick: { type: Boolean, default: true } });
const open = ref(false);
const root = ref(null);
const menu = ref(null);
const pos = ref({ top: 0 });

const outside = (e) => { if (!root.value?.contains(e.target) && !menu.value?.contains(e.target)) close(); };
const onKey = (e) => {
  if (e.key === 'Escape') close();
  if (!['ArrowDown', 'ArrowUp'].includes(e.key) || !menu.value) return;
  e.preventDefault();
  const items = [...menu.value.querySelectorAll('[role=menuitem]:not([disabled])')];
  const i = items.indexOf(document.activeElement);
  items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
};
// Teleported menus can't reposition cheaply on every scroll tick, so just close instead —
// matches how most menus behave once the trigger moves out from under them.
const onScroll = () => close();

async function toggle() {
  open.value = !open.value;
  if (open.value) {
    const r = root.value.getBoundingClientRect();
    pos.value = props.align === 'right' ? { top: r.bottom + 4, right: window.innerWidth - r.right } : { top: r.bottom + 4, left: r.left };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    await nextTick();
    menu.value?.querySelector('[role=menuitem]')?.focus();
  } else close();
}

function close() {
  open.value = false;
  document.removeEventListener('mousedown', outside);
  document.removeEventListener('keydown', onKey);
  window.removeEventListener('scroll', onScroll, true);
  window.removeEventListener('resize', onScroll);
}
onBeforeUnmount(close);
defineExpose({ close });
</script>

<template>
  <div ref="root" class="dd">
    <span class="trigger" @click="toggle"><slot name="trigger" :open="open" /></span>
    <Teleport to="body">
      <div
        v-if="open" ref="menu" class="menu" role="menu"
        :style="{ top: `${pos.top}px`, left: pos.left != null ? `${pos.left}px` : undefined, right: pos.right != null ? `${pos.right}px` : undefined, minWidth: width }"
        @click="closeOnClick && close()"
      >
        <slot />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.dd { position: relative; display: inline-flex; }
.trigger { display: inline-flex; }
.menu { position: fixed; z-index: 200; min-width: 180px; padding: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-md); }
.menu :deep([role=menuitem]) { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: 0; background: none; border-radius: 5px; text-align: left; color: var(--text); text-decoration: none; }
.menu :deep([role=menuitem]:hover), .menu :deep([role=menuitem]:focus) { background: var(--surface-2); outline: none; text-decoration: none; }
.menu :deep([role=menuitem].danger) { color: var(--down); }
.menu :deep(.sep) { height: 1px; background: var(--border); margin: 4px 0; }
.menu :deep(.group) { padding: 6px 10px 2px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
</style>
