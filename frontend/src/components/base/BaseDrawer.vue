<script setup>
import BaseModal from './BaseModal.vue';

const open = defineModel({ type: Boolean, default: false });
defineProps({ title: String, width: { type: String, default: '560px' } });
</script>

<template>
  <BaseModal v-model="open" :title="title" :width="width" drawer>
    <slot />
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </BaseModal>
</template>
