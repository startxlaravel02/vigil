<script setup>
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { post } from '@/api/http';
import BaseButton from '@/components/base/BaseButton.vue';
import AuthLayout from './AuthLayout.vue';

const route = useRoute();
const state = ref('working');
const message = ref('');

onMounted(async () => {
  try {
    await post('/auth/verify-email', { token: route.query.token });
    state.value = 'ok';
  } catch (e) {
    state.value = 'error';
    message.value = e.message;
  }
});
</script>

<template>
  <AuthLayout :title="state === 'ok' ? 'Email verified' : state === 'error' ? 'Verification failed' : 'Verifying…'" :sub="message">
    <BaseButton v-if="state !== 'working'" to="/login" variant="primary" block>Continue to sign in</BaseButton>
  </AuthLayout>
</template>
