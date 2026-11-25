<script setup>
import { ref } from 'vue';
import { post } from '@/api/http';
import { useForm } from '@/composables/useForm';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import AuthLayout from './AuthLayout.vue';

const sent = ref(false);
const { values, errors, busy, submit } = useForm({ email: '' });
const go = () => submit(async (v) => { await post('/auth/forgot-password', v); sent.value = true; });
</script>

<template>
  <AuthLayout title="Reset your password" :sub="sent ? 'If that email has an account, a reset link is on its way.' : 'We will email you a link to choose a new one.'">
    <form v-if="!sent" class="col" style="gap: 12px" @submit.prevent="go">
      <BaseInput v-model="values.email" label="Email" type="email" :error="errors.email" required autofocus />
      <BaseButton type="submit" variant="primary" block :loading="busy">Send reset link</BaseButton>
    </form>
    <template #footer><RouterLink to="/login">Back to sign in</RouterLink></template>
  </AuthLayout>
</template>
