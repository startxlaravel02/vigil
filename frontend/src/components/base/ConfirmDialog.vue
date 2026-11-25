<script setup>
import { ref } from 'vue';
import BaseModal from './BaseModal.vue';
import BaseButton from './BaseButton.vue';
import BaseInput from './BaseInput.vue';

const open = defineModel({ type: Boolean, default: false });
const props = defineProps({ title: { type: String, default: 'Are you sure?' }, message: String, confirmLabel: { type: String, default: 'Confirm' }, danger: Boolean, typeToConfirm: String });
const emit = defineEmits(['confirm']);
const typed = ref('');
const busy = ref(false);

async function go() {
  busy.value = true;
  try { await emit('confirm'); } finally { busy.value = false; open.value = false; typed.value = ''; }
}
const blocked = () => props.typeToConfirm && typed.value !== props.typeToConfirm;
</script>

<template>
  <BaseModal v-model="open" :title="title" width="420px">
    <p class="muted"><slot>{{ message }}</slot></p>
    <BaseInput v-if="typeToConfirm" v-model="typed" :label="`Type “${typeToConfirm}” to confirm`" class="mt" />
    <template #footer>
      <BaseButton @click="open = false">Cancel</BaseButton>
      <BaseButton :variant="danger ? 'danger' : 'primary'" :loading="busy" :disabled="blocked()" @click="go">{{ confirmLabel }}</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.mt { margin-top: 12px; }
</style>
