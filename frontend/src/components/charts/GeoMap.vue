<script setup>
import { ref, computed, onMounted } from 'vue';
import echarts from './echarts';
import { palette } from './theme';
import BaseChart from './BaseChart.vue';
import BaseSelect from '../base/BaseSelect.vue';
import { countryByName } from '@/utils/countries';
import { ms, percent } from '@/utils/format';

const props = defineProps({ points: { type: Array, default: () => [] } });

globalThis.__vigilWorldMap ||= fetch('/world.json').then((r) => r.json()).then((geo) => { echarts.registerMap('world', geo); return true; });
const ready = ref(false);
onMounted(async () => { await globalThis.__vigilWorldMap; ready.value = true; });

const MODES = [
  { value: 'response', label: 'Response Time' },
  { value: 'status', label: 'Current Status' },
  { value: 'availability', label: 'Availability' },
];
const mode = ref('response');

const resolved = computed(() => props.points.map((p) => {
  const hasData = !!p.checks;
  const pct = hasData ? 100 * (1 - p.failures / p.checks) : null;
  return { ...p, geo: p.region ? countryByName(p.region) : null, pct, up: hasData && !p.failures, hasData };
}));
const mappable = computed(() => resolved.value.filter((p) => p.geo));
const withData = computed(() => mappable.value.filter((p) => p.hasData));
const pending = computed(() => mappable.value.filter((p) => !p.hasData));
const showMap = computed(() => ready.value && mappable.value.length > 0);

const metricOf = (p) => (mode.value === 'response' ? p.avgMs ?? 0 : mode.value === 'availability' ? p.pct ?? 0 : p.up ? 1 : 0);
const sorted = computed(() => {
  const dir = mode.value === 'response' ? 1 : -1;
  return [...resolved.value].sort((a, b) => (a.hasData === b.hasData ? dir * ((metricOf(a) ?? 0) - (metricOf(b) ?? 0)) : a.hasData ? -1 : 1));
});
const maxMs = computed(() => Math.max(300, ...withData.value.map((m) => m.avgMs || 0)));

function dotColor(p) {
  const pal = palette();
  if (!p.hasData) return pal.muted;
  if (mode.value === 'status') return p.up ? pal.up : pal.down;
  if (mode.value === 'availability') return p.pct >= 99 ? pal.up : p.pct >= 95 ? pal.degraded : pal.down;
  if (p.avgMs == null) return pal.muted;
  return p.avgMs < 300 ? pal.up : p.avgMs < 1000 ? pal.degraded : pal.down;
}

const chartRef = ref(null);
function zoomBy(factor) {
  chartRef.value?.getInstance?.()?.dispatchAction({ type: 'geoRoam', zoom: factor });
}

const option = computed(() => {
  const p = palette();
  const useVisualMap = mode.value !== 'status';
  const sizeOf = (v) => Math.min(42, 11 + Math.sqrt(v || 0) / 2.2);
  return {
    xAxis: { show: false }, yAxis: { show: false },
    tooltip: {
      trigger: 'item',
      formatter: (x) => {
        const d = x.data?.point; if (!d) return x.name;
        if (!d.hasData) return `${d.location}<br/>No data yet`;
        const v = mode.value === 'response' ? ms(d.avgMs) : mode.value === 'availability' ? percent(d.pct, 2) : d.up ? 'Up' : 'Down';
        return `${d.location}<br/>${v}`;
      },
    },
    visualMap: useVisualMap ? {
      min: 0, max: mode.value === 'availability' ? 100 : maxMs.value, dimension: 2, show: true, left: 10, bottom: 10, calculable: false,
      itemWidth: 10, itemHeight: 90, seriesIndex: 0,
      inRange: { color: mode.value === 'availability' ? ['#eafaf0', p.up] : [p.up, p.degraded, p.down] },
      textStyle: { color: p.muted, fontSize: 10 },
    } : undefined,
    geo: { map: 'world', roam: 'move', silent: true, zoom: 1.15, scaleLimit: { min: 1, max: 8 }, itemStyle: { areaColor: p.grid, borderColor: p.border } },
    series: [
      {
        name: MODES.find((m) => m.value === mode.value).label, type: 'effectScatter', coordinateSystem: 'geo',
        symbolSize: (val) => sizeOf(val[2]),
        rippleEffect: { scale: 2 }, showEffectOn: 'render',
        itemStyle: useVisualMap ? undefined : { color: (p2) => dotColor(p2.data.point) },
        data: withData.value.map((m) => ({
          name: m.location, point: m,
          value: [m.geo.lon, m.geo.lat, mode.value === 'response' ? (m.avgMs || 0) : mode.value === 'availability' ? (m.pct || 0) : (m.up ? 1 : 0.0001)],
          itemStyle: useVisualMap ? undefined : { color: dotColor(m) },
        })),
      },
      {
        name: 'No data yet', type: 'scatter', coordinateSystem: 'geo', symbolSize: 10,
        itemStyle: { color: p.muted, opacity: 0.6 },
        data: pending.value.map((m) => ({ name: m.location, point: m, value: [m.geo.lon, m.geo.lat, 0] })),
      },
    ],
  };
});

const colLabel = computed(() => (mode.value === 'response' ? 'Response time' : mode.value === 'availability' ? 'Availability' : 'Status'));
</script>

<template>
  <div class="col" style="gap: 10px">
    <div class="view-by"><span class="muted small">View by</span><BaseSelect v-model="mode" size="sm" :options="MODES" /></div>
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
            <span class="dot" :style="{ background: dotColor(l) }" />
            <span class="grow">{{ l.location }}</span>
            <span v-if="!l.hasData" class="muted small">No data yet</span>
            <span v-else-if="mode === 'response'" class="mono-num small">{{ ms(l.avgMs) }}</span>
            <span v-else-if="mode === 'availability'" class="mono-num small">{{ percent(l.pct, 1) }}</span>
            <span v-else class="mono-num small">{{ l.up ? 'Up' : 'Down' }}</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.view-by { display: flex; align-items: center; gap: 8px; justify-content: flex-end; }
.view-by :deep(select) { width: auto; }
.geo-wrap { display: flex; gap: 0; align-items: stretch; height: 460px; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.map { flex: 0 0 75%; min-width: 0; position: relative; }
.list-col { flex: 1 1 auto; min-width: 220px; display: flex; flex-direction: column; gap: 6px; background: var(--surface-2); border-left: 1px solid var(--border); padding: 12px; overflow: hidden; }
.list-col.full { flex: 1 1 100%; background: transparent; border-left: 0; }
.loc-head { display: flex; gap: 8px; padding: 0 0 4px; border-bottom: 1px solid var(--border); }
.loc-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; overflow: auto; flex: 1; min-height: 0; }
.loc-list li { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--border); }
.loc-list li:last-child { border: 0; }
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.zoom-ctrl { position: absolute; right: 10px; bottom: 10px; display: flex; flex-direction: column; gap: 4px; }
.zoom-ctrl button { width: 26px; height: 26px; border-radius: 6px; border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); font-size: 15px; line-height: 1; cursor: pointer; }
.zoom-ctrl button:hover { background: var(--surface-2); }
@media (max-width: 760px) { .geo-wrap { flex-direction: column; height: auto; } .map { flex: none; height: 320px; } .list-col { border-left: 0; border-top: 1px solid var(--border); max-height: 260px; } }
</style>
