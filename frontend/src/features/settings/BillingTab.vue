<script setup>
import { computed } from 'vue';
import { get, post } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import { dateOnly, num } from '@/utils/format';

const org = useOrgStore();
const ui = useUiStore();
const plans = useAsync(() => get('/billing/plans'));
const bill = useAsync(() => get('/billing'));
const owner = computed(() => org.can('org.owner'));
const usageRows = computed(() => {
  const b = bill.data.value;
  if (!b) return [];
  const l = b.limits;
  return [['Monitors', b.usage.monitors, l.maxMonitors], ['Team members', b.usage.members, l.maxMembers], ['Status pages', b.usage.statusPages, l.maxStatusPages]];
});
const price = (p) => (p.priceMonthCents ? `$${p.priceMonthCents / 100}` : 'Free');

async function change(p) {
  try {
    const r = await post('/billing/change-plan', { plan: p.code });
    if (r.checkoutUrl) { location.assign(r.checkoutUrl); return; }
    ui.success(r.requested ? 'Plan change requested' : `Switched to ${p.name}`);
    bill.reload();
    org.load(org.currentId);
  } catch (e) { ui.error(e); }
}

async function portal() {
  try { location.assign((await post('/billing/portal')).url); } catch (e) { ui.error(e); }
}
</script>

<template>
  <section v-if="bill.data.value" class="card card-pad col" style="gap: 12px">
    <div class="spread"><div><h2>Current plan: {{ bill.data.value.limits.name }}</h2><p class="muted small">Billing {{ bill.data.value.provider }} · <StatusBadge :status="bill.data.value.billingStatus === 'active' ? 'active' : bill.data.value.billingStatus" size="sm" /><template v-if="bill.data.value.subscription"> · renews {{ dateOnly(bill.data.value.subscription.currentPeriodEnd) }}</template></p></div><BaseButton v-if="owner && bill.data.value.provider === 'stripe'" @click="portal">Manage billing</BaseButton></div>
    <div class="usage">
      <div v-for="[label, used, max] in usageRows" :key="label"><div class="spread small"><span>{{ label }}</span><span class="muted mono-num">{{ used }} / {{ max }}</span></div><div class="bar"><i :class="{ hot: used / max > 0.85 }" :style="{ width: `${Math.min(100, (used / max) * 100)}%` }" /></div></div>
    </div>
    <p class="muted small">{{ num(bill.data.value.usage.checkRuns) }} checks run this month · {{ bill.data.value.usage.mailSentToday }} emails sent today</p>
  </section>
  <div class="grid plans">
    <article v-for="p in plans.data.value?.data" :key="p.code" class="card card-pad col" :class="{ cur: p.code === bill.data.value?.plan }">
      <div class="spread"><h3>{{ p.name }}</h3><strong class="price">{{ price(p) }}<small v-if="p.priceMonthCents" class="muted">/mo</small></strong></div>
      <ul><li>{{ p.maxMonitors }} monitors</li><li>Checks every {{ p.minIntervalSec >= 60 ? `${p.minIntervalSec / 60} min` : `${p.minIntervalSec}s` }}</li><li>{{ p.maxLocations }} locations</li><li>{{ p.maxMembers }} members</li><li>{{ p.maxStatusPages }} status pages</li><li>{{ p.retentionDays }}-day retention</li></ul>
      <BaseButton v-if="p.code === bill.data.value?.plan" disabled>Current plan</BaseButton>
      <BaseButton v-else-if="owner" variant="primary" @click="change(p)">{{ p.priceMonthCents > (plans.data.value.data.find((x) => x.code === bill.data.value?.plan)?.priceMonthCents || 0) ? 'Upgrade' : 'Switch' }}</BaseButton>
    </article>
  </div>
</template>

<style scoped>
.usage { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px 24px; }
.bar { height: 5px; border-radius: 3px; background: var(--surface-2); margin-top: 4px; overflow: hidden; border: 1px solid var(--border); }
.bar i { display: block; height: 100%; background: var(--primary); }
.bar i.hot { background: var(--degraded); }
.plans { grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); }
.plans .cur { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary); }
.price { font-size: 18px; }
ul { list-style: none; margin: 4px 0 8px; padding: 0; display: flex; flex-direction: column; gap: 4px; flex: 1; color: var(--muted); }
</style>
