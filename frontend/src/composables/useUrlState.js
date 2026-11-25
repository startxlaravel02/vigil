import { reactive, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Keeps a flat filter object in sync with the query string. defaults decide types (number/array/string).
export function useUrlState(defaults) {
  const route = useRoute();
  const router = useRouter();
  const state = reactive({ ...defaults });

  const parse = (key, raw) => {
    const d = defaults[key];
    if (raw === undefined) return d;
    if (typeof d === 'number') return Number(raw) || d;
    if (typeof d === 'boolean') return raw === '1';
    if (Array.isArray(d)) return String(raw).split(',').filter(Boolean);
    return raw;
  };

  for (const key of Object.keys(defaults)) state[key] = parse(key, route.query[key]);

  watch(state, () => {
    const query = { ...route.query };
    for (const [k, v] of Object.entries(state)) {
      const empty = v === '' || v == null || v === defaults[k] || (Array.isArray(v) && !v.length);
      if (empty) delete query[k];
      else query[k] = Array.isArray(v) ? v.join(',') : typeof v === 'boolean' ? '1' : String(v);
    }
    router.replace({ query });
  }, { deep: true });

  const reset = () => Object.assign(state, defaults);
  return { state, reset };
}
