<script setup>
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { downloadFile } from '@/utils/download';
import BaseButton from '@/components/base/BaseButton.vue';

const org = useOrgStore();
const ui = useUiStore();
const TABLES = ['projects', 'monitors', 'incidents', 'channels', 'policies', 'maintenance', 'status_pages', 'mail_accounts', 'audit_logs'];
const exportJson = () => downloadFile(`/orgs/${org.currentId}/export`, { format: 'json' }, 'vigil-export.json').catch(ui.error);
const exportCsv = (table) => downloadFile(`/orgs/${org.currentId}/export`, { format: 'csv', table }, `vigil-${table}.csv`).catch(ui.error);
</script>

<template>
  <section class="card card-pad col" style="gap: 12px">
    <h2>Export your data</h2>
    <p class="muted">Download everything in this organization as JSON, or a single table as CSV. Secrets are never included. Owners only.</p>
    <div><BaseButton icon="download" :disabled="!org.can('org.owner')" @click="exportJson">Export everything (JSON)</BaseButton></div>
    <div class="row-wrap"><BaseButton v-for="t in TABLES" :key="t" size="sm" :disabled="!org.can('org.owner')" @click="exportCsv(t)">{{ t.replace('_', ' ') }}.csv</BaseButton></div>
    <p class="muted small">Deleting the organization is available under Settings → Organization.</p>
  </section>
</template>
