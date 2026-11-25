<script setup>
defineProps({ label: String, hint: String, error: String, required: Boolean, for: String });
</script>

<template>
  <div class="field">
    <label v-if="label" class="lbl" :for="$props.for">{{ label }}<span v-if="required" class="req" aria-hidden="true"> *</span></label>
    <slot />
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <p v-else-if="hint" class="hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.lbl { font-size: 12px; font-weight: 500; color: var(--text); }
.req { color: var(--down); }
.hint { font-size: 12px; color: var(--muted); }
.err { font-size: 12px; color: var(--down); }
</style>
