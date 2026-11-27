<script setup>
import { computed } from 'vue';
import { get } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import SkeletonBlock from '@/components/base/SkeletonBlock.vue';
import ChartCard from '@/components/charts/ChartCard.vue';
import PieChart from '@/components/charts/PieChart.vue';
import BaseChart from '@/components/charts/BaseChart.vue';
import { palette } from '@/components/charts/theme';
import { rangeParams, axisLabel } from './rangeUtil';
import { bytes, ms, num } from '@/utils/format';

const props = defineProps({ id: String });

const state = useAsync(() => get(`/monitors/${props.id}/state`), { watch: [() => props.id], events: ['monitor.state'] });
const summary = computed(() => state.data.value?.enrichment?.resourceSummary || null);

const RANGE = '24h';
const trend = useAsync(() => get(`/monitors/${props.id}/webpage-domains`, rangeParams(RANGE)), { watch: [() => props.id], events: ['monitor.state'] });
const domains = computed(() => trend.data.value?.data || {});

// A short list of well-known CDN hostname suffixes — Lighthouse doesn't classify this for us, and
// resolving each domain's actual operator would need an external lookup we don't have.
const CDN_SUFFIXES = ['cloudflare.com', 'cloudfront.net', 'akamaized.net', 'akamai.net', 'fastly.net', 'jsdelivr.net', 'cdnjs.cloudflare.com', 'unpkg.com', 'googleapis.com', 'gstatic.com'];
function domainTag(host, firstParty) {
  if (CDN_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) return { label: 'CDN', cls: 'cdn' };
  return firstParty ? { label: 'First-Party', cls: 'first' } : { label: 'Third-Party', cls: 'third' };
}

const typeRows = computed(() => Object.entries(summary.value?.byType || {}).sort((a, b) => b[1].count - a[1].count));
const domainRows = computed(() => Object.entries(summary.value?.byDomain || {}).sort((a, b) => b[1].count - a[1].count));

const statRow = computed(() => {
  const s = summary.value;
  if (!s) return null;
  const by = (t) => s.byType[t] || { count: 0, size: 0 };
  return {
    requests: s.totalRequests, objects: s.totalRequests, totalSize: s.totalSize,
    images: by('Image'), scripts: by('Script'), css: by('Stylesheet'),
  };
});

const byRequestsOption = computed(() => typeRows.value.map(([name, v]) => ({ name, value: v.count })));
const bySizeOption = computed(() => typeRows.value.map(([name, v]) => ({ name, value: v.size })));
const byResponseTimeOption = computed(() => typeRows.value.map(([name, v]) => ({ name, value: Math.round(v.durationMs || 0) })));
const byDomainRequestsOption = computed(() => domainRows.value.map(([name, v]) => ({ name, value: v.count })));

const domainColors = computed(() => {
  const p = palette();
  const names = Object.keys(domains.value);
  return Object.fromEntries(names.map((n, i) => [n, p.series[i % p.series.length]]));
});

function trendOption(field, formatter) {
  const names = Object.keys(domains.value);
  if (!names.length) return { series: [] };
  const allTs = [...new Set(names.flatMap((n) => domains.value[n].map((p) => p.ts)))].sort();
  return {
    tooltip: { valueFormatter: formatter },
    xAxis: { type: 'category', data: allTs.map((t) => axisLabel(t, RANGE)) },
    yAxis: { type: 'value', axisLabel: { formatter } },
    series: names.map((n) => {
      const byTs = Object.fromEntries(domains.value[n].map((p) => [p.ts, p[field]]));
      return { name: n, type: 'line', showSymbol: allTs.length < 2, symbolSize: 5, lineStyle: { width: 1.8, color: domainColors.value[n] }, itemStyle: { color: domainColors.value[n] }, data: allTs.map((t) => (byTs[t] == null ? null : Math.round(byTs[t]))) };
    }),
  };
}
const requestsTrendOption = computed(() => trendOption('requests', (v) => num(v)));
const durationTrendOption = computed(() => trendOption('durationMs', (v) => ms(v)));
</script>

<template>
  <div class="col" style="gap: 14px">
    <SkeletonBlock v-if="state.loading.value && !state.data.value" h="300" />
    <template v-else-if="!summary">
      <p class="muted small">
        No resource data yet — this fills in after the monitor has run at least one real check
        (a scheduled run, or "Check now" on the saved monitor). "Test now" on the create form
        doesn't populate this.
      </p>
    </template>
    <template v-else>
      <div class="card card-pad stat-row">
        <div><span class="muted small">No. of Requests</span><strong>{{ num(statRow.requests) }}</strong></div>
        <div><span class="muted small">Total Objects</span><strong>{{ num(statRow.objects) }}</strong></div>
        <div><span class="muted small">Images</span><strong>{{ statRow.images.count }} ({{ bytes(statRow.images.size) }})</strong></div>
        <div><span class="muted small">JavaScripts</span><strong>{{ statRow.scripts.count }} ({{ bytes(statRow.scripts.size) }})</strong></div>
        <div><span class="muted small">CSS</span><strong>{{ statRow.css.count }} ({{ bytes(statRow.css.size) }})</strong></div>
        <div><span class="muted small">Total Page Size</span><strong>{{ bytes(statRow.totalSize) }}</strong></div>
      </div>

      <div class="g4">
        <ChartCard title="Content Breakdown by Requests" :min-height="240"><PieChart :items="byRequestsOption" :value-formatter="(v) => `${v} requests`" label="Content breakdown by requests" /></ChartCard>
        <ChartCard title="Content Breakdown by Size" :min-height="240"><PieChart :items="bySizeOption" :value-formatter="(v) => bytes(v)" label="Content breakdown by size" /></ChartCard>
        <ChartCard title="Breakdown by Response Time" :min-height="240"><PieChart :items="byResponseTimeOption" :value-formatter="(v) => ms(v)" label="Breakdown by response time" /></ChartCard>
        <ChartCard title="Request Count Breakdown by Domain" :min-height="240"><PieChart :items="byDomainRequestsOption" :value-formatter="(v) => `${v} requests`" label="Request count breakdown by domain" /></ChartCard>
      </div>

      <h3 class="section-title">Domain Summary</h3>
      <div class="card card-pad">
        <table class="domain-table">
          <thead><tr><th>Domain</th><th></th><th>Requests</th><th>Size</th></tr></thead>
          <tbody>
            <tr v-for="[host, v] in domainRows" :key="host">
              <td class="mono">{{ host }}</td>
              <td><span class="tag" :class="domainTag(host, v.firstParty).cls">{{ domainTag(host, v.firstParty).label }}</span></td>
              <td>{{ num(v.count) }}</td>
              <td>{{ bytes(v.size) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p class="muted small">Trend over the last 24 hours</p>
      <div class="g2">
        <ChartCard title="Total Requests by Domain" :empty="!Object.keys(domains).length" :min-height="250"><BaseChart :option="requestsTrendOption" :height="190" label="Total requests by domain" /></ChartCard>
        <ChartCard title="Duration by Domain" :empty="!Object.keys(domains).length" :min-height="250"><BaseChart :option="durationTrendOption" :height="190" label="Duration by domain" /></ChartCard>
      </div>
    </template>
  </div>
</template>

<style scoped>
.stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; }
.stat-row > div { display: flex; flex-direction: column; gap: 4px; }
.stat-row strong { font-size: 18px; }
.g4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
.g2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; }
.section-title { margin: 4px 0 0; }
.domain-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.domain-table th { text-align: left; color: var(--muted); font-weight: 500; padding: 4px 8px 8px 0; border-bottom: 1px solid var(--border); }
.domain-table td { padding: 6px 8px 6px 0; border-bottom: 1px solid var(--border); }
.domain-table tr:last-child td { border-bottom: 0; }
.tag { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500; }
.tag.first { background: var(--up-soft); color: var(--up); }
.tag.third { background: var(--degraded-soft); color: var(--degraded); }
.tag.cdn { background: var(--surface-2); color: var(--muted); }
</style>
