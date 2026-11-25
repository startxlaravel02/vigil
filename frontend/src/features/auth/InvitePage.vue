<script setup>
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import { useForm } from '@/composables/useForm';
import { useAuthStore } from '@/stores/auth';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import AuthLayout from './AuthLayout.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const { data: inv, error } = useAsync(() => get(`/auth/invitations/${route.params.token}`));
const { values, errors, busy, formError, submit } = useForm({ name: '', password: '' });

const accept = () => submit(async (v) => {
  const body = { token: route.params.token, ...(inv.value.hasAccount ? {} : { name: v.name, password: v.password }) };
  const res = await post('/auth/invitations/accept', body);
  if (res.accessToken) { auth.token = res.accessToken; auth.user = res.user; }
  await auth.init();
  router.push('/overview');
});
</script>

<template>
  <AuthLayout :title="error ? 'Invitation not found' : inv ? `Join ${inv.orgName}` : 'Loading…'" :sub="error ? error.message : inv ? `You were invited as ${inv.role} (${inv.email}).` : ''">
    <form v-if="inv" class="col" style="gap: 12px" @submit.prevent="accept">
      <template v-if="!inv.hasAccount">
        <BaseInput v-model="values.name" label="Your name" :error="errors.name" required />
        <BaseInput v-model="values.password" label="Password" type="password" autocomplete="new-password" :error="errors.password" required />
      </template>
      <p v-else class="muted small">Sign in with {{ inv.email }} first, then open this link again.</p>
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
      <BaseButton v-if="!inv.hasAccount || auth.isAuthed" type="submit" variant="primary" block :loading="busy">Accept invitation</BaseButton>
      <BaseButton v-else to="/login" variant="primary" block>Sign in</BaseButton>
    </form>
  </AuthLayout>
</template>
