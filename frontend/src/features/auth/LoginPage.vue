<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useForm } from '@/composables/useForm';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import AuthLayout from './AuthLayout.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const needCode = ref(false);
const { values, errors, busy, formError, submit } = useForm({ email: '', password: '', totpCode: '' });

const go = () => submit(async (v) => {
  try {
    await auth.login({ email: v.email, password: v.password, ...(v.totpCode ? { totpCode: v.totpCode } : {}) });
  } catch (e) {
    if (e.code === 'TWO_FACTOR_REQUIRED') { needCode.value = true; return; }
    throw e;
  }
  router.push(route.query.next || '/overview');
});
</script>

<template>
  <AuthLayout title="Sign in" sub="Welcome back to your monitoring console.">
    <form class="col" style="gap: 12px" @submit.prevent="go">
      <BaseInput v-model="values.email" label="Email" type="email" autocomplete="username" :error="errors.email" required autofocus />
      <BaseInput v-model="values.password" label="Password" type="password" autocomplete="current-password" :error="errors.password" required />
      <BaseInput v-if="needCode" v-model="values.totpCode" label="Authentication code" placeholder="123456" autocomplete="one-time-code" hint="From your authenticator app, or a recovery code." autofocus />
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
      <BaseButton type="submit" variant="primary" block :loading="busy">Sign in</BaseButton>
      <RouterLink class="small" to="/forgot-password">Forgot your password?</RouterLink>
    </form>
    <template #footer>New to Vigil? <RouterLink to="/register">Create an account</RouterLink></template>
  </AuthLayout>
</template>
