<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, patch, del } from '@/api/http';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseTabs from '@/components/base/BaseTabs.vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseTextarea from '@/components/base/BaseTextarea.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import ComponentsTab from './ComponentsTab.vue';
import IncidentsTab from './IncidentsTab.vue';
import { dateTime } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const id = computed(() => route.params.id);
const page = useAsync(() => get(`/status-pages/${id.value}`), { watch: [id] });
const subs = useAsync(() => get(`/status-pages/${id.value}/subscribers`), { watch: [id] });
const tab = ref('components');
const f = ref(null);
const busy = ref(false);
const confirmDelete = ref(false);

watch(() => page.data.value, (p) => { if (p) f.value = { name: p.name, slug: p.slug, description: p.description || '', customDomain: p.customDomain || '', published: p.published, accent: p.theme?.accent || '#3b5bdb', logoUrl: p.theme?.logoUrl || '', dark: !!p.theme?.dark }; }, { immediate: true });

const publicUrl = computed(() => `${location.origin}/status/${page.data.value?.slug}`);
const tabs = computed(() => [{ value: 'components', label: 'Components', count: page.data.value?.components.length }, { value: 'incidents', label: 'Posts' }, { value: 'settings', label: 'Settings' }, { value: 'subscribers', label: 'Subscribers', count: subs.data.value?.data?.length }]);

async function save() {
  busy.value = true;
  try {
    const v = f.value;
    await patch(`/status-pages/${id.value}`, { name: v.name, slug: v.slug, description: v.description || null, customDomain: v.customDomain, published: v.published, theme: { accent: v.accent, dark: v.dark, ...(v.logoUrl ? { logoUrl: v.logoUrl } : {}) } });
    ui.success('Status page saved');
    page.reload();
  } catch (e) { ui.error(e); } finally { busy.value = false; }
}

const openPublic = () => window.open(publicUrl.value, '_blank', 'noopener');
async function remove() { await del(`/status-pages/${id.value}`); router.push('/status-pages'); }
async function dropSub(email) { await del(`/status-pages/${id.value}/subscribers`, { params: { email } }); subs.reload(); }
</script>

<template>
  <div class="page">
    <template v-if="page.data.value && f">
      <div class="page-head">
        <div><div class="row"><h1>{{ page.data.value.name }}</h1><StatusBadge :status="page.data.value.published ? 'up' : 'paused'" :label="page.data.value.published ? 'Published' : 'Draft'" size="sm" /></div><p class="sub"><a :href="publicUrl" target="_blank" rel="noopener">{{ publicUrl }}</a></p></div>
        <div class="row"><BaseButton icon="external" @click="openPublic">Open page</BaseButton></div>
      </div>
      <BaseTabs v-model="tab" :tabs="tabs" style="margin-bottom: 16px" />
      <ComponentsTab v-if="tab === 'components'" :page="page.data.value" @saved="page.reload" />
      <IncidentsTab v-else-if="tab === 'incidents'" :page-id="id" />
      <form v-else-if="tab === 'settings'" class="card card-pad col" style="gap: 12px; max-width: 620px" @submit.prevent="save">
        <BaseInput v-model="f.name" label="Name" required />
        <BaseTextarea v-model="f.description" label="Description" :rows="2" />
        <BaseInput v-model="f.slug" label="URL slug" mono />
        <BaseInput v-model="f.customDomain" label="Custom domain" mono placeholder="status.example.com" hint="Point a CNAME at this server, then enter the domain here." />
        <div class="g2"><BaseInput v-model="f.accent" label="Accent colour" type="color" /><BaseInput v-model="f.logoUrl" label="Logo URL" type="url" placeholder="https://…" /></div>
        <BaseSwitch v-model="f.dark" label="Dark theme" />
        <BaseSwitch v-model="f.published" label="Published (visible to everyone)" />
        <div class="row"><BaseButton type="submit" variant="primary" :loading="busy">Save settings</BaseButton><div class="grow" /><BaseButton variant="danger" icon="trash" @click="confirmDelete = true">Delete page</BaseButton></div>
      </form>
      <div v-else class="card">
        <table v-if="subs.data.value?.data.length"><thead><tr><th>Email</th><th>Subscribed</th><th /></tr></thead><tbody><tr v-for="s in subs.data.value.data" :key="s.email"><td>{{ s.email }}</td><td class="muted small">{{ dateTime(s.createdAt) }}</td><td class="r"><BaseButton size="sm" variant="ghost" icon="trash" aria-label="Remove subscriber" @click="dropSub(s.email)" /></td></tr></tbody></table>
        <p v-else class="muted card-pad">No verified subscribers yet.</p>
      </div>
    </template>
    <ConfirmDialog v-model="confirmDelete" danger title="Delete status page" message="The page and its history will be removed permanently." confirm-label="Delete" @confirm="remove" />
  </div>
</template>

<style scoped>
.g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
th { text-align: left; font-size: 11.5px; text-transform: uppercase; color: var(--muted); padding: 8px 12px; background: var(--surface-2); }
td { padding: 8px 12px; border-top: 1px solid var(--border); }
.r { text-align: right; }
</style>
