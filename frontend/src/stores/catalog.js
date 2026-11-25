import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { get } from '@/api/http';

export const useCatalogStore = defineStore('catalog', () => {
  const types = ref([]);
  const locations = ref([]);
  const loaded = ref(false);
  let pending = null;

  const byType = computed(() => Object.fromEntries(types.value.map((t) => [t.type, t])));
  const label = (type) => byType.value[type]?.label || type;

  function ensure() {
    pending ||= Promise.all([get('/monitors/types'), get('/locations').catch(() => ({ data: [] }))]).then(([t, l]) => {
      types.value = t.data;
      locations.value = l.data;
      loaded.value = true;
    });
    return pending;
  }

  const reloadLocations = async () => { locations.value = (await get('/locations')).data; };
  const reset = () => { pending = null; loaded.value = false; };

  return { types, locations, loaded, byType, label, ensure, reloadLocations, reset };
});
