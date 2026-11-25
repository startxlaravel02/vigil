<script setup>
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useForm } from '@/composables/useForm';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import AuthLayout from './AuthLayout.vue';
import { ref } from 'vue';

const auth = useAuthStore();
const router = useRouter();
const sent = ref(false);
const { values, errors, busy, formError, submit } = useForm({ name: '', email: '', password: '', orgName: '' });

const go = () => submit(async (v) => {
  const body = { name: v.name, email: v.email, password: v.password, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(v.orgName ? { orgName: v.orgName } : {}) };
  const res = await auth.register(body);
  if (res.accessToken) router.push('/onboarding');
  else sent.value = true;
});
</script>

<template>
  <AuthLayout :title="sent ? 'Check your inbox' : 'Create your account'" :sub="sent ? `We sent a verification link to ${values.email}.` : 'Start monitoring in under two minutes.'">
    <form v-if="!sent" class="col" style="gap: 12px" @submit.prevent="go">
      <BaseInput v-model="values.name" label="Your name" autocomplete="name" :error="errors.name" required autofocus />
      <BaseInput v-model="values.email" label="Work email" type="email" autocomplete="email" :error="errors.email" required />
      <BaseInput v-model="values.password" label="Password" type="password" autocomplete="new-password" hint="At least 10 characters with upper case, lower case and a digit." :error="errors.password" required />
      <BaseInput v-model="values.orgName" label="Organization (optional)" placeholder="Acme Inc." :error="errors.orgName" />
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
      <BaseButton type="submit" variant="primary" block :loading="busy">Create account</BaseButton>
    </form>
    <BaseButton v-else to="/login" block>Back to sign in</BaseButton>
    <template #footer>Already have an account? <RouterLink to="/login">Sign in</RouterLink></template>
  </AuthLayout>
</template>
