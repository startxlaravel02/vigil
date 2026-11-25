<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import BaseDropdown from '../base/BaseDropdown.vue';
import BaseIcon from '../base/BaseIcon.vue';
import BaseModal from '../base/BaseModal.vue';
import BaseInput from '../base/BaseInput.vue';
import BaseButton from '../base/BaseButton.vue';
import { initials } from '@/utils/format';

const org = useOrgStore();
const ui = useUiStore();
const router = useRouter();
const creating = ref(false);
const name = ref('');
const busy = ref(false);

async function switchTo(id) {
  if (id === org.currentId) return;
  await org.switchTo(id);
  router.go(0);
}

async function create() {
  busy.value = true;
  try {
    await org.create(name.value);
    creating.value = false;
    name.value = '';
    router.go(0);
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}
</script>

<template>
  <BaseDropdown width="240px">
    <template #trigger>
      <button class="sw" type="button" aria-haspopup="menu">
        <span class="av">{{ initials(org.current?.name) }}</span>
        <span class="nm truncate">{{ org.current?.name }}</span>
        <BaseIcon name="chevronDown" :size="14" />
      </button>
    </template>
    <div class="group">Organizations</div>
    <button v-for="o in org.orgs" :key="o.id" role="menuitem" type="button" @click="switchTo(o.id)">
      <span class="av sm">{{ initials(o.name) }}</span><span class="grow truncate">{{ o.name }}</span><BaseIcon v-if="o.id === org.currentId" name="check" :size="14" />
    </button>
    <div class="sep" />
    <button role="menuitem" type="button" @click="creating = true"><BaseIcon name="plus" :size="14" />New organization</button>
  </BaseDropdown>
  <BaseModal v-model="creating" title="New organization" width="400px">
    <BaseInput v-model="name" label="Name" placeholder="Acme Inc." @keyup.enter="name && create()" />
    <template #footer><BaseButton @click="creating = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!name" @click="create">Create</BaseButton></template>
  </BaseModal>
</template>

<style scoped>
.sw { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); max-width: 220px; }
.sw:hover { background: var(--surface-2); }
.av { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 5px; background: var(--primary-soft); color: var(--primary); font-size: 10px; font-weight: 700; flex: none; }
.av.sm { width: 18px; height: 18px; }
.nm { font-weight: 500; }
</style>
