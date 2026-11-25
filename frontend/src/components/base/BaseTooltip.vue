<script setup>
import { ref, useId } from 'vue';

defineProps({ text: String, placement: { type: String, default: 'top' } });
const show = ref(false);
const id = useId();
</script>

<template>
  <span class="tt" @mouseenter="show = true" @mouseleave="show = false" @focusin="show = true" @focusout="show = false">
    <span :aria-describedby="show ? id : undefined"><slot /></span>
    <span v-if="show && (text || $slots.content)" :id="id" role="tooltip" class="tip" :class="placement"><slot name="content">{{ text }}</slot></span>
  </span>
</template>

<style scoped>
.tt { position: relative; display: inline-flex; }
.tip { position: absolute; left: 50%; transform: translateX(-50%); z-index: 70; background: #101828; color: #f2f4f7; font-size: 12px; line-height: 1.35; padding: 4px 8px; border-radius: 5px; white-space: nowrap; pointer-events: none; box-shadow: var(--shadow-md); }
.tip.top { bottom: calc(100% + 6px); }
.tip.bottom { top: calc(100% + 6px); }
</style>
