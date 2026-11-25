<script setup>
import { get, del } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import { useForm } from '@/composables/useForm';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import TwoFactorCard from './TwoFactorCard.vue';
import { ago } from '@/utils/format';

const auth = useAuthStore();
const ui = useUiStore();
const sessions = useAsync(() => get('/me/sessions'));
const { values, errors, busy, submit } = useForm({ currentPassword: '', newPassword: '' });

const change = () => submit(async (v) => { await auth.updateProfile({ currentPassword: v.currentPassword, newPassword: v.newPassword }); values.currentPassword = ''; values.newPassword = ''; }, { success: 'Password changed. Other sessions were signed out.' });
async function revoke(s) { await del(`/me/sessions/${s.id}`); ui.success('Session revoked'); sessions.reload(); }
</script>

<template>
  <form class="card card-pad col" style="gap: 12px" @submit.prevent="change">
    <h2>Password</h2>
    <BaseInput v-if="auth.user.hasPassword" v-model="values.currentPassword" type="password" label="Current password" autocomplete="current-password" :error="errors.currentPassword" />
    <BaseInput v-model="values.newPassword" type="password" label="New password" autocomplete="new-password" hint="At least 10 characters with upper case, lower case and a digit." :error="errors.newPassword" />
    <div><BaseButton type="submit" variant="primary" :loading="busy" :disabled="!values.newPassword">Change password</BaseButton></div>
  </form>
  <TwoFactorCard />
  <section class="card card-pad col">
    <h2>Active sessions</h2>
    <div v-for="s in sessions.data.value?.data" :key="s.id" class="row ss">
      <div class="grow"><strong class="small">{{ s.userAgent || 'Unknown device' }}</strong><span v-if="s.current" class="cur"> This device</span><div class="muted small">{{ s.ip }} · last active {{ ago(s.lastUsedAt || s.createdAt) }}</div></div>
      <BaseButton v-if="!s.current" size="sm" @click="revoke(s)">Revoke</BaseButton>
    </div>
  </section>
</template>

<style scoped>
.ss { padding: 8px 0; border-top: 1px solid var(--border); }
.cur { font-size: 11px; color: var(--up); background: var(--up-soft); border-radius: 8px; padding: 1px 6px; margin-left: 6px; }
</style>
