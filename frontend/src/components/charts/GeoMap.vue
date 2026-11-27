<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import echarts from './echarts';
import { palette } from './theme';
import BaseChart from './BaseChart.vue';
import { countryByName } from '@/utils/countries';
import { percent } from '@/utils/format';

const props = defineProps({ points: { type: Array, default: () => [] }, mode: { type: String, default: 'response' } });

const msRaw = (n) => (n == null ? '–' : `${Math.round(n)} ms`);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function mix(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const c = (shift) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * clamp(t, 0, 1));
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}

globalThis.__vigilWorldMap ||= fetch('/world.json').then((r) => r.json()).then((geo) => { echarts.registerMap('world', geo); return true; });
const ready = ref(false);
onMounted(async () => { await globalThis.__vigilWorldMap; ready.value = true; });

const resolved = computed(() => props.points.map((p) => {
  const hasData = !!p.checks;
  const pct = hasData ? 100 * (1 - p.failures / p.checks) : null;
  return { ...p, geo: p.region ? countryByName(p.region) : null, pct, up: hasData && !p.failures, hasData };
}));
const mappable = computed(() => resolved.value.filter((p) => p.geo));
const withData = computed(() => mappable.value.filter((p) => p.hasData));
const pending = computed(() => mappable.value.filter((p) => !p.hasData));
const showMap = computed(() => ready.value && mappable.value.length > 0);

const metricOf = (p) => (props.mode === 'response' ? p.avgMs ?? 0 : props.mode === 'availability' ? p.pct ?? 0 : p.up ? 1 : 0);
const sorted = computed(() => {
  const dir = props.mode === 'response' ? 1 : -1;
  return [...resolved.value].sort((a, b) => (a.hasData === b.hasData ? dir * ((metricOf(a) ?? 0) - (metricOf(b) ?? 0)) : a.hasData ? -1 : 1));
});
const maxMs = computed(() => Math.max(300, ...withData.value.map((m) => m.avgMs || 0)));
const niceMaxMs = computed(() => Math.ceil(maxMs.value / 200) * 200);

const MUTED = { fill: '#e5e7eb', border: '#9ca3af' };
// Response/status read as traffic-light severity. Availability reads as a single green scale
// (pale = low, deep = high) — matching how the reference UI colors that one metric differently.
function styleOf(p) {
  if (!p.hasData) return MUTED;
  if (props.mode === 'status') return p.up ? { fill: '#86efac', border: '#16a34a' } : { fill: '#fca5a5', border: '#dc2626' };
  if (props.mode === 'availability') {
    const t = clamp((p.pct ?? 0) / 100, 0, 1);
    return { fill: mix('#f0fdf4', '#4ade80', t), border: mix('#86efac', '#15803d', t) };
  }
  if (p.avgMs == null) return MUTED;
  if (p.avgMs < 300) return { fill: '#86efac', border: '#16a34a' };
  if (p.avgMs < 1000) return { fill: '#fde68a', border: '#d97706' };
  return { fill: '#fca5a5', border: '#dc2626' };
}

// Keep pan/zoom across re-renders — setOption(..., true) would otherwise snap the map back to center.
// Zoom buttons set this directly rather than via dispatchAction, which some geo `roam` modes ignore.
const geoView = ref({ zoom: 1.3, center: null });
const chartRef = ref(null);
function attachRoam(inst) {
  if (!inst) return;
  inst.off('georoam');
  inst.on('georoam', () => {
    const g = inst.getOption()?.geo?.[0];
    if (g) geoView.value = { zoom: g.zoom, center: g.center };
  });
}
watch(chartRef, (c) => attachRoam(c?.getInstance?.()));
const zoomBy = (factor) => { geoView.value = { ...geoView.value, zoom: clamp(geoView.value.zoom * factor, 1, 10) }; };

const visualMap = computed(() => {
  if (props.mode === 'status') return undefined;
  const p = palette();
  const base = { dimension: 2, type: 'piecewise', splitNumber: 10, show: true, orient: 'horizontal', left: 'center', bottom: 6, itemWidth: 16, itemHeight: 10, showLabel: true, textStyle: { color: p.muted, fontSize: 10 } };
  if (props.mode === 'availability') return { ...base, min: 0, max: 100, inRange: { color: ['#f0fdf4', '#4ade80', '#15803d'] } };
  return { ...base, min: 0, max: niceMaxMs.value, inRange: { color: ['#4ade80', '#fbbf24', '#ef4444'] } };
});

const option = computed(() => {
  const p = palette();
  const sizeOf = (v) => Math.min(28, 9 + Math.sqrt(v || 0) / 5.5);
  return {
    xAxis: { show: false }, yAxis: { show: false },
    tooltip: {
      trigger: 'item',
      formatter: (x) => {
        const d = x.data?.point; if (!d) return x.name;
        if (!d.hasData) return `${d.location}<br/>No data yet`;
        const v = props.mode === 'response' ? msRaw(d.avgMs) : props.mode === 'availability' ? percent(d.pct, 2) : d.up ? 'Up' : 'Down';
        return `${d.location}<br/>${v}`;
      },
    },
    ...(visualMap.value ? { visualMap: visualMap.value } : {}),
    geo: {
      map: 'world', roam: 'move', silent: true, zoom: geoView.value.zoom, center: geoView.value.center || undefined,
      scaleLimit: { min: 1, max: 10 }, itemStyle: { areaColor: p.grid, borderColor: p.border },
    },
    series: [
      {
        name: props.mode === 'response' ? 'Response Time' : props.mode === 'availability' ? 'Availability' : 'Current Status',
        type: 'effectScatter', coordinateSystem: 'geo',
        symbolSize: (val) => sizeOf(val[2]),
        rippleEffect: { scale: 1.8, period: 3 }, showEffectOn: 'render',
        data: withData.value.map((m) => ({
          name: m.location, point: m,
          value: [m.geo.lon, m.geo.lat, props.mode === 'response' ? (m.avgMs || 0) : props.mode === 'availability' ? (m.pct || 0) : (m.up ? 1 : 0.0001)],
          // Per-item itemStyle always wins over the visualMap's own color mapping, unlike a series-level callback.
          itemStyle: { color: styleOf(m).fill, borderColor: styleOf(m).border, borderWidth: 2 },
        })),
      },
      {
        name: 'No data yet', type: 'scatter', coordinateSystem: 'geo', symbolSize: 9,
        itemStyle: { color: MUTED.fill, borderColor: MUTED.border, borderWidth: 2 },
        data: pending.value.map((m) => ({ name: m.location, point: m, value: [m.geo.lon, m.geo.lat, 0] })),
      },
    ],
  };
});

const colLabel = computed(() => (props.mode === 'response' ? 'Response time' : props.mode === 'availability' ? 'Availability' : 'Status'));
</script>

<template>
  <div class="geo-wrap">
    <div v-if="showMap" class="map">
      <BaseChart ref="chartRef" :option="option" height="100%" label="Monitor locations" />
      <div class="zoom-ctrl">
        <button type="button" aria-label="Zoom in" @click="zoomBy(1.5)">+</button>
        <button type="button" aria-label="Zoom out" @click="zoomBy(1 / 1.5)">–</button>
      </div>
    </div>
    <div class="list-col" :class="{ full: !showMap }">
      <p v-if="ready && !mappable.length" class="muted small">Set a country on your probe locations (Settings → Probe locations) to plot them on the map.</p>
      <div v-if="sorted.length" class="loc-head muted small"><span class="grow">Locations</span><span>{{ colLabel }}</span></div>
      <ul class="loc-list">
        <li v-for="l in sorted" :key="l.location">
          <span class="dot" :style="{ background: styleOf(l).fill, borderColor: styleOf(l).border }" />
          <span class="grow">{{ l.location }}</span>
          <span v-if="!l.hasData" class="muted small">No data yet</span>
          <span v-else-if="mode === 'response'" class="mono-num small">{{ msRaw(l.avgMs) }}</span>
          <span v-else-if="mode === 'availability'" class="mono-num small">{{ percent(l.pct, 1) }}</span>
          <span v-else class="mono-num small">{{ l.up ? 'Up' : 'Down' }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.geo-wrap { display: flex; gap: 0; align-items: stretch; height: 460px; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.map { flex: 0 0 75%; min-width: 0; position: relative; }
.list-col { flex: 1 1 auto; min-width: 220px; display: flex; flex-direction: column; gap: 6px; background: var(--surface-2); border-left: 1px solid var(--border); padding: 12px; overflow: hidden; }
.list-col.full { flex: 1 1 100%; background: transparent; border-left: 0; }
.loc-head { display: flex; gap: 8px; padding: 0 0 4px; border-bottom: 1px solid var(--border); }
.loc-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; overflow: auto; flex: 1; min-height: 0; }
.loc-list li { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--border); }
.loc-list li:last-child { border: 0; }
.dot { width: 9px; height: 9px; border-radius: 50%; border: 2px solid; flex: none; }
.zoom-ctrl { position: absolute; right: 10px; top: 10px; display: flex; flex-direction: column; gap: 4px; }
.zoom-ctrl button { width: 26px; height: 26px; border-radius: 6px; border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); font-size: 15px; line-height: 1; cursor: pointer; }
.zoom-ctrl button:hover { background: var(--surface-2); }
@media (max-width: 760px) { .geo-wrap { flex-direction: column; height: auto; } .map { flex: none; height: 320px; } .list-col { border-left: 0; border-top: 1px solid var(--border); max-height: 260px; } }
</style>
