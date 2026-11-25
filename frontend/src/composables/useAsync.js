import { ref, onMounted, onBeforeUnmount, watch, isRef } from 'vue';
import { useRealtimeStore } from '@/stores/realtime';

// Loads data with loading/error state; optionally refetches on watched sources or realtime events.
export function useAsync(fn, { watch: sources = [], immediate = true, events = [], poll = 0, initial = null } = {}) {
  const data = ref(initial);
  const loading = ref(false);
  const error = ref(null);
  let seq = 0;
  let timer;
  const offs = [];

  async function load() {
    const mine = ++seq;
    loading.value = true;
    error.value = null;
    try {
      const res = await fn();
      if (mine === seq) data.value = res;
    } catch (e) {
      if (mine === seq) error.value = e;
    } finally {
      if (mine === seq) loading.value = false;
    }
  }

  let debounce;
  const soon = () => { clearTimeout(debounce); debounce = setTimeout(load, 400); };

  if (sources.length) watch(sources.map((s) => (isRef(s) || typeof s === 'function' ? s : () => s)), load, { deep: true });

  onMounted(() => {
    if (immediate) load();
    if (events.length) offs.push(...events.map((e) => useRealtimeStore().on(e, soon)));
    if (poll) timer = setInterval(load, poll);
  });
  onBeforeUnmount(() => { clearInterval(timer); clearTimeout(debounce); offs.forEach((o) => o()); });

  return { data, loading, error, reload: load };
}
