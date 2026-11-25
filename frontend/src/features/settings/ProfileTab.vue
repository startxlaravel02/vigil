<script setup>
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { useForm } from '@/composables/useForm';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import { post } from '@/api/http';

const auth = useAuthStore();
const ui = useUiStore();
const { values, errors, busy, submit } = useForm(() => ({ name: auth.user.name, timezone: auth.user.timezone || 'UTC', locale: auth.user.locale || 'en', theme: auth.user.theme || 'system' }));
const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC'];

const save = () => submit(async (v) => { await auth.updateProfile(v); ui.setTheme(v.theme); }, { success: 'Profile updated' });
const resend = () => post('/auth/resend-verification', { email: auth.user.email }).then(() => ui.success('Verification email sent'), ui.error);
</script>

<template>
  <form class="card card-pad col" style="gap: 14px" @submit.prevent="save">
    <h2>Profile</h2>
    <BaseInput v-model="values.name" label="Name" required :error="errors.name" />
    <BaseInput :model-value="auth.user.email" label="Email" disabled :hint="auth.user.emailVerified ? 'Verified' : undefined">
      <template v-if="!auth.user.emailVerified" #suffix><button class="link-btn small" type="button" style="margin-left: 8px" @click="resend">Verify</button></template>
    </BaseInput>
    <div class="g2">
      <BaseSelect v-model="values.timezone" label="Timezone" :options="zones" />
      <BaseSelect v-model="values.theme" label="Theme" :options="[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]" />
    </div>
    <div><BaseButton type="submit" variant="primary" :loading="busy">Save profile</BaseButton></div>
  </form>
</template>

<style scoped>
.g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
</style>
