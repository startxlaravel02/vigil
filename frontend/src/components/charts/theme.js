const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const SERIES = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5', '--series-6', '--series-7', '--series-8'];

export function palette() {
  return {
    series: SERIES.map(css),
    text: css('--text'),
    muted: css('--muted'),
    grid: css('--grid'),
    surface: css('--surface'),
    border: css('--border'),
    primary: css('--primary'),
    up: css('--up'),
    degraded: css('--degraded'),
    down: css('--down'),
    paused: css('--paused'),
    maintenance: css('--maintenance'),
  };
}

export function baseOption(p) {
  return {
    color: p.series,
    textStyle: { fontFamily: 'Inter Variable, Inter, system-ui, sans-serif', color: p.muted },
    grid: { left: 8, right: 12, top: 28, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: p.surface,
      borderColor: p.border,
      textStyle: { color: p.text, fontSize: 12 },
      axisPointer: { type: 'line', lineStyle: { color: p.muted, type: 'dashed' } },
      extraCssText: 'box-shadow:0 8px 24px rgba(16,24,40,.18);border-radius:8px;',
    },
    legend: { top: 0, right: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 3, textStyle: { color: p.muted, fontSize: 12 } },
    xAxis: { axisLine: { lineStyle: { color: p.border } }, axisTick: { show: false }, axisLabel: { color: p.muted, fontSize: 11 } },
    yAxis: { splitLine: { lineStyle: { color: p.grid } }, axisLabel: { color: p.muted, fontSize: 11 } },
  };
}

export function merge(a, b) {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b === undefined ? a : b;
  const out = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
  for (const k of Object.keys(b)) out[k] = merge(out[k], b[k]);
  return out;
}
