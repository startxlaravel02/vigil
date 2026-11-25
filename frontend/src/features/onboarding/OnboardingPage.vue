<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { post } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseIcon from '@/components/base/BaseIcon.vue';

const auth = useAuthStore();
const org = useOrgStore();
const ui = useUiStore();
const router = useRouter();
const step = ref(org.current && org.projects.length ? 1 : 0);
const busy = ref(false);
const f = ref({ orgName: '', url: 'https://', name: '', email: auth.user?.email || '' });
const STEPS = ['Workspace', 'First monitor', 'Alerts'];
const progress = computed(() => ((step.value + 1) / STEPS.length) * 100);

async function run(fn, next) {
  busy.value = true;
  try { await fn(); if (next === 'done') router.push('/overview'); else step.value = next; } catch (e) { ui.error(e); } finally { busy.value = false; }
}

const createWorkspace = () => run(async () => {
  if (!org.current) await org.create(f.value.orgName);
  if (!org.projects.length) { await post('/projects', { name: 'Default' }); await org.loadProjects(); }
}, 1);

const createMonitor = () => run(async () => {
  const name = f.value.name || new URL(f.value.url).hostname;
  await post('/monitors', { type: 'website', name, projectId: org.projects[0].id, config: { url: f.value.url }, intervalSec: 300 });
}, 2);

const createChannel = () => run(async () => {
  if (f.value.email) await post('/channels', { type: 'email', name: 'Email me', config: { to: [f.value.email] } });
}, 'done');
</script>

<template>
  <div class="ob">
    <div class="box card">
      <div class="bar"><i :style="{ width: `${progress}%` }" /></div>
      <ol class="steps"><li v-for="(s, i) in STEPS" :key="s" :class="{ on: i === step, done: i < step }"><span><BaseIcon v-if="i < step" name="check" :size="12" /><template v-else>{{ i + 1 }}</template></span>{{ s }}</li></ol>

      <form v-if="step === 0" class="col" style="gap: 12px" @submit.prevent="createWorkspace">
        <h1>Set up your workspace</h1><p class="muted">An organization holds your monitors, team and billing.</p>
        <BaseInput v-if="!org.current" v-model="f.orgName" label="Organization name" placeholder="Acme Inc." required autofocus />
        <p v-else class="muted">You are in <strong>{{ org.current.name }}</strong>. We will add a default project.</p>
        <BaseButton type="submit" variant="primary" :loading="busy" :disabled="!org.current && f.orgName.length < 2">Continue</BaseButton>
      </form>

      <form v-else-if="step === 1" class="col" style="gap: 12px" @submit.prevent="createMonitor">
        <h1>Add your first monitor</h1><p class="muted">We will check this URL every 5 minutes and alert you when it fails.</p>
        <BaseInput v-model="f.url" label="Website URL" type="url" required autofocus />
        <BaseInput v-model="f.name" label="Name (optional)" placeholder="Marketing site" />
        <div class="row"><BaseButton type="submit" variant="primary" :loading="busy" :disabled="f.url.length < 10">Create monitor</BaseButton><BaseButton variant="ghost" @click="step = 2">Skip</BaseButton></div>
      </form>

      <form v-else class="col" style="gap: 12px" @submit.prevent="createChannel">
        <h1>Where should alerts go?</h1><p class="muted">Add an email address now; Slack, Telegram and webhooks are available under Alerts.</p>
        <BaseInput v-model="f.email" label="Email" type="email" autofocus />
        <div class="row"><BaseButton type="submit" variant="primary" :loading="busy">Finish</BaseButton><BaseButton variant="ghost" @click="router.push('/overview')">Skip</BaseButton></div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.ob { min-height: 100%; display: grid; place-items: center; padding: 24px 16px; }
.box { width: 100%; max-width: 460px; padding: 0 28px 28px; box-shadow: var(--shadow-md); overflow: hidden; }
.bar { height: 3px; background: var(--border); margin: 0 -28px 20px; }
.bar i { display: block; height: 100%; background: var(--primary); transition: width 0.25s; }
.steps { list-style: none; display: flex; gap: 14px; margin: 0 0 18px; padding: 0; font-size: 12px; color: var(--muted); }
.steps li { display: flex; align-items: center; gap: 6px; }
.steps span { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; border: 1px solid var(--border-strong); font-size: 11px; }
.steps .on { color: var(--text); font-weight: 600; }
.steps .on span { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.steps .done span { background: var(--up); border-color: var(--up); color: #fff; }
</style>
