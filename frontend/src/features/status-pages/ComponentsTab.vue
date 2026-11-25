<script setup>
import { ref, watch, computed } from 'vue';
import { get, put } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';

const props = defineProps({ page: Object });
const emit = defineEmits(['saved']);
const ui = useUiStore();
const monitors = useAsync(() => get('/monitors', { pageSize: 100 }));
const groups = useAsync(() => get('/groups'));
const list = ref([]);
const busy = ref(false);
const dirty = ref(false);

watch(() => props.page, (p) => { list.value = (p?.components || []).map((c) => ({ ...c, kind: c.groupId ? 'group' : 'monitor' })); dirty.value = false; }, { immediate: true });
watch(list, () => { dirty.value = true; }, { deep: true });

const options = computed(() => ({ monitor: (monitors.data.value?.data || []).map((m) => ({ value: m.id, label: m.name })), group: (groups.data.value?.data || []).map((g) => ({ value: g.id, label: g.name })) }));
const ref_ = (c) => (c.kind === 'group' ? c.groupId : c.monitorId);
const setRef = (c, v) => { if (c.kind === 'group') { c.groupId = v; c.monitorId = undefined; } else { c.monitorId = v; c.groupId = undefined; } };
const setKind = (c, k) => { c.kind = k; c.monitorId = undefined; c.groupId = undefined; };
const add = () => list.value.push({ name: '', description: '', kind: 'monitor', monitorId: undefined, groupId: undefined });
const move = (i, d) => { const j = i + d; if (j < 0 || j >= list.value.length) return; [list.value[i], list.value[j]] = [list.value[j], list.value[i]]; };

async function save() {
  busy.value = true;
  try {
    const components = list.value.map((c) => ({ name: c.name, description: c.description || null, ...(c.kind === 'group' ? { groupId: c.groupId } : { monitorId: c.monitorId }) }));
    await put(`/status-pages/${props.page.id}/components`, { components });
    ui.success('Components saved');
    emit('saved');
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}
</script>

<template>
  <div class="col" style="gap: 12px">
    <p class="muted">Each component shows its own status and 90-day uptime. Link it to a monitor or a whole group.</p>
    <div v-for="(c, i) in list" :key="i" class="card card-pad comp">
      <div class="g">
        <BaseInput v-model="c.name" label="Display name" placeholder="API" size="sm" />
        <BaseSelect :model-value="c.kind" label="Source" size="sm" :options="[{ value: 'monitor', label: 'Monitor' }, { value: 'group', label: 'Group' }]" @update:model-value="setKind(c, $event)" />
        <BaseSelect :model-value="ref_(c)" :label="c.kind === 'group' ? 'Group' : 'Monitor'" size="sm" :options="options[c.kind]" placeholder="Select…" @update:model-value="setRef(c, $event)" />
      </div>
      <BaseInput v-model="c.description" label="Description (optional)" size="sm" />
      <div class="row"><BaseButton size="sm" variant="ghost" icon="arrowUp" aria-label="Move up" :disabled="i === 0" @click="move(i, -1)" /><BaseButton size="sm" variant="ghost" icon="arrowDown" aria-label="Move down" :disabled="i === list.length - 1" @click="move(i, 1)" /><div class="grow" /><BaseButton size="sm" variant="ghost" icon="trash" aria-label="Remove component" @click="list.splice(i, 1)">Remove</BaseButton></div>
    </div>
    <div class="row"><BaseButton icon="plus" @click="add">Add component</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!dirty || list.some((c) => !c.name || !ref_(c))" @click="save">Save components</BaseButton></div>
  </div>
</template>

<style scoped>
.comp { display: flex; flex-direction: column; gap: 10px; }
.g { display: grid; grid-template-columns: 1.2fr 0.8fr 1.4fr; gap: 10px; }
@media (max-width: 800px) { .g { grid-template-columns: 1fr; } }
</style>
