<script setup>
import { ref, watch } from 'vue';
import QRCode from 'qrcode';
import { post } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import CodeBlock from '@/components/base/CodeBlock.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';

const auth = useAuthStore();
const ui = useUiStore();
const setup = ref(null);
const qr = ref('');
const code = ref('');
const password = ref('');
const codes = ref(null);
const busy = ref(false);
const disabling = ref(false);

watch(setup, async (s) => { qr.value = s ? await QRCode.toDataURL(s.otpauthUrl, { margin: 1, width: 168 }) : ''; });

async function run(fn) {
  busy.value = true;
  try { await fn(); } catch (e) { ui.error(e); } finally { busy.value = false; }
}

const start = () => run(async () => { setup.value = await post('/auth/2fa/setup'); });
const enable = () => run(async () => { codes.value = (await post('/auth/2fa/enable', { code: code.value })).recoveryCodes; setup.value = null; code.value = ''; auth.user.twoFactor = true; });
const disable = () => run(async () => { await post('/auth/2fa/disable', { password: password.value, code: code.value }); auth.user.twoFactor = false; disabling.value = false; code.value = ''; password.value = ''; ui.success('Two-factor authentication disabled'); });
</script>

<template>
  <section class="card card-pad col" style="gap: 12px">
    <div class="spread"><div><h2>Two-factor authentication</h2><p class="muted small">Require a code from an authenticator app when you sign in.</p></div><StatusBadge :status="auth.user.twoFactor ? 'up' : 'paused'" :label="auth.user.twoFactor ? 'Enabled' : 'Off'" /></div>
    <div v-if="codes" class="col"><p><strong>Save your recovery codes.</strong> Each can be used once if you lose your device.</p><CodeBlock :code="codes.join('\n')" /><BaseButton @click="codes = null">I saved them</BaseButton></div>
    <template v-else-if="setup">
      <div class="row" style="align-items: flex-start; gap: 16px"><img :src="qr" alt="2FA QR code" width="168" height="168" /><div class="col grow"><p class="muted small">Scan with Google Authenticator, 1Password or similar, or enter this key manually.</p><CodeBlock :code="setup.secret" /></div></div>
      <div class="row" style="align-items: flex-end"><BaseInput v-model="code" label="6-digit code" placeholder="123456" style="max-width: 180px" /><BaseButton variant="primary" :loading="busy" :disabled="code.length < 6" @click="enable">Enable</BaseButton><BaseButton variant="ghost" @click="setup = null">Cancel</BaseButton></div>
    </template>
    <div v-else-if="auth.user.twoFactor">
      <div v-if="disabling" class="row" style="align-items: flex-end"><BaseInput v-model="password" type="password" label="Password" /><BaseInput v-model="code" label="Code" style="max-width: 140px" /><BaseButton variant="danger" :loading="busy" @click="disable">Disable</BaseButton><BaseButton variant="ghost" @click="disabling = false">Cancel</BaseButton></div>
      <BaseButton v-else @click="disabling = true">Disable 2FA</BaseButton>
    </div>
    <div v-else><BaseButton variant="primary" :loading="busy" @click="start">Set up 2FA</BaseButton></div>
  </section>
</template>
