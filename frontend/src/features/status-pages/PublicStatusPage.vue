<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { get, post } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import UptimeStrip from '@/components/charts/UptimeStrip.vue';
import { dateTime, titleCase, percent } from '@/utils/format';

const route = useRoute();
const { data, error } = useAsync(() => get(`/public/status/${route.params.slug}`), { poll: 60000 });
const email = ref('');
const subscribed = ref(false);
const busy = ref(false);
const msg = ref('');

const BANNER = {
  operational: ['All systems operational', 'up'],
  degraded: ['Some systems are degraded', 'degraded'],
  partial_outage: ['Partial outage', 'degraded'],
  major_outage: ['Major outage', 'down'],
  maintenance: ['Scheduled maintenance in progress', 'maintenance'],
};
const banner = computed(() => BANNER[data.value?.status] || BANNER.operational);
const theme = computed(() => data.value?.theme || {});
const style = computed(() => (theme.value.accent ? { '--primary': theme.value.accent } : {}));
const active = computed(() => (data.value?.incidents || []).filter((i) => !i.resolvedAt && i.status !== 'completed'));
const past = computed(() => (data.value?.incidents || []).filter((i) => i.resolvedAt || i.status === 'completed'));
const compTone = (s) => ({ operational: 'up', degraded: 'degraded', partial_outage: 'degraded', major_outage: 'down', maintenance: 'maintenance' }[s] || 'up');

async function subscribe() {
  busy.value = true;
  msg.value = '';
  try { await post(`/public/status/${route.params.slug}/subscribe`, { email: email.value }); subscribed.value = true; } catch (e) { msg.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <div class="ps" :data-theme="theme.dark ? 'dark' : 'light'" :style="style">
    <div class="wrap">
      <header>
        <img v-if="theme.logoUrl" :src="theme.logoUrl" alt="" class="logo" />
        <h1>{{ data?.name || 'Status' }}</h1>
        <p v-if="data?.description" class="muted">{{ data.description }}</p>
      </header>
      <div v-if="error" class="card card-pad"><p>{{ error.status === 404 ? 'This status page does not exist or is not published.' : error.message }}</p></div>
      <template v-else-if="data">
        <div class="banner" :class="banner[1]" role="status"><i /> {{ banner[0] }}</div>

        <section v-for="i in active" :key="i.id" class="card card-pad inc">
          <div class="row"><strong class="grow">{{ i.title }}</strong><span class="chip" :class="i.kind === 'maintenance' ? 'maintenance' : i.impact === 'major' ? 'down' : 'degraded'">{{ titleCase(i.status) }}</span></div>
          <ul><li v-for="(u, n) in i.updates" :key="n"><strong>{{ titleCase(u.status) }}</strong> <span class="muted small">{{ dateTime(u.createdAt) }}</span><p>{{ u.body }}</p></li></ul>
        </section>

        <section class="card comps">
          <div v-for="c in data.components" :key="c.id" class="comp">
            <div class="row"><strong class="grow">{{ c.name }}</strong><span class="st" :class="compTone(c.status)">{{ titleCase(c.status) }}</span></div>
            <p v-if="c.description" class="muted small">{{ c.description }}</p>
            <UptimeStrip :days="c.uptime.days.map((d) => ({ day: d.day, pct: d.uptime }))" :count="90" :height="26" />
            <div class="row small muted"><span>90 days ago</span><span class="grow" /><strong>{{ percent(c.uptime.percent, 3) }} uptime</strong><span class="grow" /><span>Today</span></div>
          </div>
          <p v-if="!data.components.length" class="muted card-pad">No components configured.</p>
        </section>

        <section v-if="past.length"><h2>Past incidents</h2>
          <div v-for="i in past" :key="i.id" class="card card-pad inc"><div class="row"><strong class="grow">{{ i.title }}</strong><span class="muted small">{{ dateTime(i.startsAt) }}</span></div>
            <ul><li v-for="(u, n) in i.updates" :key="n"><strong>{{ titleCase(u.status) }}</strong> <span class="muted small">{{ dateTime(u.createdAt) }}</span><p>{{ u.body }}</p></li></ul></div>
        </section>

        <section class="card card-pad">
          <h2>Subscribe to updates</h2>
          <p v-if="subscribed" class="muted">Check your inbox to confirm your subscription.</p>
          <form v-else class="row sub" @submit.prevent="subscribe"><BaseInput v-model="email" type="email" placeholder="you@example.com" aria-label="Email" required class="grow" /><BaseButton type="submit" variant="primary" :loading="busy">Subscribe</BaseButton></form>
          <p v-if="msg" class="error-text">{{ msg }}</p>
        </section>
      </template>
      <footer class="muted small">Powered by Vigil</footer>
    </div>
  </div>
</template>

<style scoped>
.ps { min-height: 100%; background: var(--bg); color: var(--text); }
.wrap { max-width: 760px; margin: 0 auto; padding: 36px 16px 48px; display: flex; flex-direction: column; gap: 16px; }
header { text-align: center; display: flex; flex-direction: column; gap: 6px; align-items: center; }
.logo { max-height: 44px; }
.banner { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-radius: var(--radius); font-weight: 600; font-size: 15px; }
.banner i { width: 10px; height: 10px; border-radius: 50%; background: currentColor; }
.banner.up { background: var(--up-soft); color: var(--up); }
.banner.degraded { background: var(--degraded-soft); color: var(--degraded); }
.banner.down { background: var(--down-soft); color: var(--down); }
.banner.maintenance { background: var(--maintenance-soft); color: var(--maintenance); }
.comps { display: flex; flex-direction: column; }
.comp { padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid var(--border); }
.comp:last-child { border: 0; }
.st.up { color: var(--up); } .st.degraded { color: var(--degraded); } .st.down { color: var(--down); } .st.maintenance { color: var(--maintenance); }
.chip { font-size: 12px; padding: 1px 8px; border-radius: 10px; } .chip.down { background: var(--down-soft); color: var(--down); } .chip.degraded { background: var(--degraded-soft); color: var(--degraded); } .chip.maintenance { background: var(--maintenance-soft); color: var(--maintenance); }
.inc ul { list-style: none; padding: 0; margin: 10px 0 0; display: flex; flex-direction: column; gap: 8px; }
.inc p { color: var(--muted); }
h2 { margin-bottom: 8px; }
footer { text-align: center; }
</style>
