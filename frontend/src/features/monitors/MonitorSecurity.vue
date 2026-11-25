<script setup>
import { computed } from 'vue';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import StatusBadge from '@/components/base/StatusBadge.vue';
import SkeletonBlock from '@/components/base/SkeletonBlock.vue';
import { dateTime, ago } from '@/utils/format';

const props = defineProps({ id: String });
const state = useAsync(() => get(`/monitors/${props.id}/state`), { watch: [() => props.id], events: ['monitor.state'] });
const enrichment = computed(() => state.data.value?.enrichment || {});

const sections = computed(() => [
  {
    key: 'domainExpiry', title: 'Domain & Registration', aspect: enrichment.value.domainExpiry,
    rows: (a) => [
      ['Registrar', a.details?.registrar || '—'],
      ['Registered on', a.details?.registeredAt ? dateTime(a.details.registeredAt) : '—'],
      ['Expires on', a.details?.expiresAt ? dateTime(a.details.expiresAt) : '—'],
      ['Days left', a.metrics?.daysLeft ?? '—'],
    ],
  },
  {
    key: 'ssl', title: 'SSL Certificate', aspect: enrichment.value.ssl,
    rows: (a) => [
      ['Issuer', a.details?.issuer || '—'],
      ['Protocol', a.details?.protocol || '—'],
      ['Valid until', a.details?.validTo ? dateTime(a.details.validTo) : '—'],
      ['Days left', a.metrics?.daysLeft ?? '—'],
    ],
  },
  {
    key: 'blocklist', title: 'Site block & spam (DNS blocklists)', aspect: enrichment.value.blocklist,
    rows: (a) => [
      ['Resolved IP', a.details?.ip || '—'],
      ['Zones checked', a.metrics?.zonesChecked ?? '—'],
      ['Listed on', a.details?.results?.filter((r) => r.listed).map((r) => r.zone).join(', ') || 'None'],
    ],
  },
  {
    key: 'safeBrowsing', title: 'Malware & Phishing (Google Safe Browsing)', aspect: enrichment.value.safeBrowsing, notConfigured: !enrichment.value.safeBrowsing,
    rows: (a) => [['Flagged as', a.details?.matches?.length ? a.details.matches.join(', ') : 'Nothing found']],
  },
]);
</script>

<template>
  <div class="col" style="gap: 14px">
    <SkeletonBlock v-if="state.loading.value && !state.data.value" h="200" />
    <template v-else>
      <section v-for="s in sections" :key="s.key" class="card card-pad">
        <div class="head">
          <h3>{{ s.title }}</h3>
          <StatusBadge v-if="s.aspect" :status="s.aspect.ok ? 'up' : 'down'" :label="s.aspect.ok ? 'OK' : 'Issue'" size="sm" />
          <span v-else class="muted small">Not checked yet</span>
        </div>
        <template v-if="s.aspect">
          <p class="msg">{{ s.aspect.message }}</p>
          <dl v-if="s.rows" class="grid">
            <template v-for="[k, v] in s.rows(s.aspect)" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template>
          </dl>
          <p class="muted small">Last checked {{ ago(s.aspect.checkedAt) }}</p>
        </template>
        <p v-else-if="s.notConfigured" class="muted small">
          Detecting malware/phishing needs a Google Safe Browsing API key — add <code>GOOGLE_SAFE_BROWSING_API_KEY</code> to the backend's <code>.env</code> and restart. It's free (no credit card) from Google Cloud Console.
        </p>
        <p v-else class="muted small">Runs automatically after the first few checks — check back shortly.</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.head h3 { flex: 1; margin: 0; }
.msg { margin: 0 0 8px; }
.grid { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 0 0 8px; font-size: 12.5px; }
.grid dt { color: var(--muted); }
.grid dd { margin: 0; }
</style>
