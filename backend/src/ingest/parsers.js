const NAME = /^[A-Za-z][\w]{0,40}$/;

const camelName = (s) => s.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^[^A-Za-z]+/, '').slice(0, 40);

function pick(metrics) {
  const out = {};
  for (const [k, v] of Object.entries(metrics || {})) {
    const name = NAME.test(k) ? k : camelName(k);
    const num = Number(v);
    if (name && Number.isFinite(num)) out[name] = num;
  }
  return out;
}

// Prometheus exposition format: the first sample of every metric family wins
function parsePrometheus(text) {
  const out = {};
  for (const line of String(text).split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const m = /^([a-zA-Z_:][\w:]*)(?:\{[^}]*\})?\s+(-?[\d.eE+-]+|NaN|[+-]Inf)/.exec(line);
    if (m && !(m[1] in out)) out[m[1]] = m[2];
  }
  return pick(out);
}

// OTLP/HTTP JSON: gauges and sums, latest data point per metric
function parseOtlp(body) {
  const out = {};
  for (const rm of body.resourceMetrics || []) {
    for (const sm of rm.scopeMetrics || []) {
      for (const metric of sm.metrics || []) {
        const points = (metric.gauge || metric.sum || {}).dataPoints || [];
        const last = points[points.length - 1];
        if (last) out[metric.name] = last.asDouble ?? last.asInt;
      }
    }
  }
  return pick(out);
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

module.exports = { pick, parsePrometheus, parseOtlp, percentile };
