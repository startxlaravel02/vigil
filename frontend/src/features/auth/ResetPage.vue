<script setup>
import { useRoute, useRouter } from 'vue-router';
import { post } from '@/api/http';
import { useForm } from '@/composables/useForm';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import AuthLayout from './AuthLayout.vue';

const route = useRoute();
const router = useRouter();
const { values, errors, busy, formError, submit } = useForm({ password: '' });
const go = () => submit(async (v) => {
  await post('/auth/reset-password', { token: route.query.token, password: v.password });
  router.push('/login');
}, { success: 'Password updated. Sign in with your new password.' });
</script>

<template>
  <AuthLayout title="Choose a new password">
    <form class="col" style="gap: 12px" @submit.prevent="go">
      <BaseInput v-model="values.password" label="New password" type="password" autocomplete="new-password" :error="errors.password" required autofocus />
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
      <BaseButton type="submit" variant="primary" block :loading="busy">Update password</BaseButton>
    </form>
  </AuthLayout>
</template>
