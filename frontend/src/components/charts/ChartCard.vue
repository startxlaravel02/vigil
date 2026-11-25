<script setup>
import SkeletonBlock from '../base/SkeletonBlock.vue';

defineProps({ title: String, sub: String, loading: Boolean, empty: Boolean, emptyText: { type: String, default: 'No data for this period' }, minHeight: { type: Number, default: 0 } });
</script>

<template>
  <section class="card cc" :style="{ minHeight: minHeight ? `${minHeight}px` : undefined }">
    <header>
      <div class="grow"><h3>{{ title }}</h3><p v-if="sub" class="muted small">{{ sub }}</p></div>
      <slot name="actions" />
    </header>
    <div class="body">
      <SkeletonBlock v-if="loading" h="100%" />
      <div v-else-if="empty" class="none muted">{{ emptyText }}</div>
      <slot v-else />
    </div>
  </section>
</template>

<style scoped>
.cc { display: flex; flex-direction: column; min-width: 0; }
header { display: flex; align-items: flex-start; gap: 8px; padding: 12px 14px 0; }
.body { padding: 8px 14px 12px; flex: 1; min-height: 0; display: flex; flex-direction: column; }
.body > :deep(*) { flex: 1; }
.none { display: grid; place-items: center; min-height: 120px; }
</style>
