const H = 3600000;
export const RANGES = { '1h': H, '6h': 6 * H, '24h': 24 * H, '7d': 168 * H, '30d': 720 * H, '90d': 2160 * H };

export function rangeParams(key) {
  const to = new Date();
  return { from: new Date(to.getTime() - (RANGES[key] || RANGES['24h'])).toISOString(), to: to.toISOString() };
}

export function axisLabel(ts, key) {
  const d = new Date(ts);
  if (RANGES[key] <= 24 * H) return d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric', ...(RANGES[key] <= 168 * H ? { hour: '2-digit' } : {}) });
}
