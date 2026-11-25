<script setup>
defineProps({ h: { type: [Number, String], default: 16 }, w: { type: [Number, String], default: '100%' } });
const px = (v) => (typeof v === 'number' ? `${v}px` : v);
</script>

<template><div class="sk" :style="{ height: px(h), width: px(w) }" aria-hidden="true" /></template>

<style scoped>
.sk { border-radius: 6px; background: linear-gradient(90deg, var(--surface-2), var(--border), var(--surface-2)); background-size: 200% 100%; animation: sh 1.4s infinite linear; }
@keyframes sh { to { background-position: -200% 0; } }
</style>
