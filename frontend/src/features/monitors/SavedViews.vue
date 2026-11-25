<script setup>
import { ref } from 'vue';
import { get, post, del } from '@/api/http';
import { useAsync } from '@/composables/useAsync';
import { useUiStore } from '@/stores/ui';
import BaseDropdown from '@/components/base/BaseDropdown.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseIcon from '@/components/base/BaseIcon.vue';

const props = defineProps({ scope: String, filters: Object });
const emit = defineEmits(['apply']);
const ui = useUiStore();
const { data, reload } = useAsync(() => get('/saved-views', { scope: props.scope }));
const saving = ref(false);
const name = ref('');

async function save() {
  try {
    await post('/saved-views', { scope: props.scope, name: name.value, filters: props.filters });
    saving.value = false;
    name.value = '';
    reload();
  } catch (e) { ui.error(e); }
}

async function remove(v) {
  await del(`/saved-views/${v.id}`);
  reload();
}
</script>

<template>
  <BaseDropdown align="right" width="220px">
    <template #trigger><BaseButton size="sm" icon="star">Views</BaseButton></template>
    <div v-if="!data?.data.length" class="group">No saved views</div>
    <div v-for="v in data?.data" :key="v.id" class="v">
      <button role="menuitem" type="button" class="grow" @click="emit('apply', v.filters)">{{ v.name }}</button>
      <button class="x" type="button" :aria-label="`Delete view ${v.name}`" @click.stop="remove(v)"><BaseIcon name="x" :size="13" /></button>
    </div>
    <div class="sep" />
    <button role="menuitem" type="button" @click="saving = true"><BaseIcon name="plus" :size="14" />Save current filters</button>
  </BaseDropdown>
  <BaseModal v-model="saving" title="Save view" width="360px">
    <BaseInput v-model="name" label="Name" placeholder="Production incidents" @keyup.enter="name && save()" />
    <template #footer><BaseButton @click="saving = false">Cancel</BaseButton><BaseButton variant="primary" :disabled="!name" @click="save">Save</BaseButton></template>
  </BaseModal>
</template>

<style scoped>
.v { display: flex; align-items: center; }
.x { border: 0; background: none; color: var(--muted); padding: 4px 8px; }
.x:hover { color: var(--down); }
</style>
