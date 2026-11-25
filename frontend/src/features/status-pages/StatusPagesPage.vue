<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useAsync } from '@/composables/useAsync';
import { useForm } from '@/composables/useForm';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import EmptyState from '@/components/base/EmptyState.vue';

const org = useOrgStore();
const router = useRouter();
const pages = useAsync(() => get('/status-pages'));
const open = ref(false);
const { values, errors, busy, submit } = useForm({ name: '', slug: '', projectId: '' });
const projects = computed(() => org.projects.map((p) => ({ value: p.id, label: p.name })));
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function openForm() { Object.assign(values, { name: '', slug: '', projectId: org.projects[0]?.id || '' }); open.value = true; }
const create = () => submit(async (v) => { const p = await post('/status-pages', { name: v.name, slug: v.slug, projectId: v.projectId, published: false }); router.push(`/status-pages/${p.id}`); });
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div><h1>Status pages</h1><p class="sub">Public pages that keep your customers informed.</p></div>
      <BaseButton v-if="org.can('status.manage')" variant="primary" icon="plus" @click="openForm">New status page</BaseButton>
    </div>
    <EmptyState v-if="pages.data.value && !pages.data.value.data.length" icon="globe" title="No status pages yet" text="Publish a page with the components customers care about." />
    <div class="grid cards">
      <RouterLink v-for="p in pages.data.value?.data" :key="p.id" :to="`/status-pages/${p.id}`" class="card card-pad pg">
        <div class="row"><strong class="grow">{{ p.name }}</strong><StatusBadge :status="p.published ? 'up' : 'paused'" :label="p.published ? 'Published' : 'Draft'" size="sm" /></div>
        <div class="muted small mono">/status/{{ p.slug }}<span v-if="p.customDomain"> · {{ p.customDomain }}</span></div>
        <div class="muted small">{{ p.componentCount }} components · {{ p.subscriberCount }} subscribers</div>
      </RouterLink>
    </div>
    <BaseModal v-model="open" title="New status page" width="440px">
      <form class="col" style="gap: 12px" @submit.prevent="create">
        <BaseInput v-model="values.name" label="Name" required placeholder="Acme Status" :error="errors.name" @update:model-value="values.slug = slugify($event)" />
        <BaseInput v-model="values.slug" label="URL slug" mono :error="errors.slug" hint="Page will live at /status/your-slug" required />
        <BaseSelect v-model="values.projectId" label="Project" :options="projects" required />
      </form>
      <template #footer><BaseButton @click="open = false">Cancel</BaseButton><BaseButton variant="primary" :loading="busy" :disabled="!values.name || !values.slug" @click="create">Create</BaseButton></template>
    </BaseModal>
  </div>
</template>

<style scoped>
.cards { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
.pg { display: flex; flex-direction: column; gap: 6px; color: var(--text); }
.pg:hover { border-color: var(--border-strong); text-decoration: none; }
</style>
