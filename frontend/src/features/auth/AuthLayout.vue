<script setup>
defineProps({ title: String, sub: String });
</script>

<template>
  <div class="auth">
    <div class="box card">
      <div class="logo">
        <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--primary)" /><path d="M6 17h5l3-8 4 14 3-6h5" fill="none" stroke="var(--on-primary)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
        <strong>Vigil</strong>
      </div>
      <h1>{{ title }}</h1>
      <p v-if="sub" class="muted sub">{{ sub }}</p>
      <slot />
    </div>
    <p class="foot muted small"><slot name="footer" /></p>
  </div>
</template>

<style scoped>
.auth { min-height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px 16px; gap: 14px; }
.box { width: 100%; max-width: 400px; padding: 28px; display: flex; flex-direction: column; gap: 14px; box-shadow: var(--shadow-md); }
.logo { display: flex; align-items: center; gap: 10px; font-size: 18px; }
.sub { margin-top: -8px; }
.foot { text-align: center; }
</style>
