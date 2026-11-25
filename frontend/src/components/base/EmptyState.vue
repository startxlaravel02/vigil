<script setup>
import BaseIcon from './BaseIcon.vue';

defineProps({ icon: { type: String, default: 'inbox' }, title: String, text: String });
</script>

<template>
  <div class="empty">
    <span class="ic"><BaseIcon :name="icon" :size="20" /></span>
    <h3>{{ title }}</h3>
    <p v-if="text" class="muted">{{ text }}</p>
    <div v-if="$slots.default" class="act"><slot /></div>
  </div>
</template>

<style scoped>
.empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 36px 16px; }
.ic { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--border); color: var(--muted); margin-bottom: 4px; }
p { max-width: 380px; }
.act { margin-top: 8px; display: flex; gap: 8px; }
</style>
