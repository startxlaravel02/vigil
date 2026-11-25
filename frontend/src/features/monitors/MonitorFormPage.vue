<script setup>
import { computed, reactive, ref, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post, patch } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useCatalogStore } from '@/stores/catalog';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseTextarea from '@/components/base/BaseTextarea.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseDropdown from '@/components/base/BaseDropdown.vue';
import TagInput from '@/components/base/TagInput.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import SchemaField from './SchemaField.vue';
import ThresholdEditor from './ThresholdEditor.vue';
import { defaultsFor, stripEmpty } from './schema-utils';
import { ms } from '@/utils/format';
import { TYPE_GUIDE } from '../guide/guide-types';

const route = useRoute();
const router = useRouter();
const org = useOrgStore();
const ui = useUiStore();
const catalog = useCatalogStore();
const editing = computed(() => !!route.params.id);
const busy = ref(false);
const testing = ref(false);
const testResult = ref(null);
const errors = ref({});
const groups = ref([]);
const policies = ref([]);
const monitors = ref([]);

const f = reactive({ type: '', name: '', projectId: '', groupId: null, description: '', tags: [], config: {}, thresholds: [], intervalSec: 300, timeoutMs: 10000, locationIds: [], failureThreshold: 2, recoveryThreshold: 1, confirm: true, policyId: null, parentId: null, badgePublic: false });
const def = computed(() => catalog.byType[f.type]);
const push = computed(() => def.value?.kind === 'push');

function pickType(t) {
  const d = catalog.byType[t];
  f.config = defaultsFor(d.configSchema) || {};
  Object.assign(f, d.defaults, { thresholds: [] });
  f.intervalSec = Math.max(d.defaults?.intervalSec || 300, d.minIntervalSec);
  testResult.value = null;
}

watch(() => f.type, (t, old) => { if (t && !editing.value && t !== old) pickType(t); });

onMounted(async () => {
  await catalog.ensure();
  const [g, p, m] = await Promise.all([get('/groups').catch(() => ({ data: [] })), get('/policies', { pageSize: 100 }).catch(() => ({ data: [] })), get('/monitors', { pageSize: 100 }).catch(() => ({ data: [] }))]);
  [groups.value, policies.value, monitors.value] = [g.data, p.data, m.data];
  f.projectId = org.projects[0]?.id || '';
  if (editing.value) Object.assign(f, await get(`/monitors/${route.params.id}`));
  else f.type = catalog.byType[route.query.type] ? route.query.type : 'website';
});

const autoName = () => {
  const c = f.config || {};
  const v = c.url || c.siteUrl || c.uploadUrl || c.host || c.domain || c.target || c.hostname || c.serviceName || (c.smtp && c.smtp.host);
  try { return new URL(/^[a-z]+:\/\//i.test(v) ? v : `https://${v}`).hostname.replace(/^www\./, ''); } catch { return def.value?.label || f.type; }
};

const payload = () => ({
  name: f.name || autoName(), projectId: f.projectId, groupId: f.groupId || null, description: f.description || null, tags: f.tags, config: stripEmpty(f.config), thresholds: f.thresholds,
  ...(push.value ? {} : { intervalSec: f.intervalSec, timeoutMs: f.timeoutMs, locationIds: f.locationIds.length ? f.locationIds : undefined }),
  failureThreshold: f.failureThreshold, recoveryThreshold: f.recoveryThreshold, confirm: f.confirm, policyId: f.policyId || null, parentId: f.parentId || null, badgePublic: f.badgePublic,
});

async function save() {
  busy.value = true;
  errors.value = {};
  try {
    const saved = editing.value ? await patch(`/monitors/${route.params.id}`, payload()) : await post('/monitors', { ...payload(), type: f.type });
    ui.success(editing.value ? 'Monitor updated' : 'Monitor created');
    router.push(`/monitors/${saved.id}`);
  } catch (e) {
    errors.value = e.fieldErrors?.() || {};
    ui.error(Object.keys(errors.value).length ? 'Please fix the highlighted fields' : e);
  } finally { busy.value = false; }
}

async function runTest() {
  testing.value = true;
  testResult.value = null;
  try { testResult.value = await post('/monitors/test', { type: f.type, config: stripEmpty(f.config), timeoutMs: f.timeoutMs, ...(editing.value ? { monitorId: f.id } : {}) }); }
  catch (e) { testResult.value = { ok: false, message: e.message }; } finally { testing.value = false; }
}

const projectOptions = computed(() => org.projects.map((p) => ({ value: p.id, label: p.name })));
const groupOptions = computed(() => groups.value.filter((g) => !f.projectId || g.projectId === f.projectId).map((g) => ({ value: g.id, label: g.name })));
const policyOptions = computed(() => policies.value.map((p) => ({ value: p.id, label: p.name })));
const parentOptions = computed(() => monitors.value.filter((m) => m.id !== f.id).map((m) => ({ value: m.id, label: m.name })));
const toggleLoc = (id, on) => { f.locationIds = on ? [...f.locationIds, id] : f.locationIds.filter((x) => x !== id); };
const locSummary = computed(() => {
  if (!f.locationIds.length) return 'Built-in (this server)';
  const names = catalog.locations.filter((l) => f.locationIds.includes(l.id)).map((l) => l.name);
  return names.length <= 2 ? names.join(', ') : `${names.length} locations`;
});
const guide = computed(() => TYPE_GUIDE[f.type]);
const typeGroups = computed(() => [...catalog.types.reduce((m, t) => m.set(t.group, [...(m.get(t.group) || []), t]), new Map())]);
const locErr = computed(() => Object.entries(errors.value).filter(([k]) => k.startsWith('config.')).length);
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div><h1>{{ editing ? 'Edit monitor' : 'Add monitor' }}</h1><p class="sub">Only the target is required. Everything else has safe defaults.</p></div>
      <div v-if="def" class="row">
        <BaseButton v-if="!push" icon="zap" :loading="testing" @click="runTest">Test now</BaseButton>
        <BaseButton variant="primary" :loading="busy" :disabled="!f.type" @click="save">{{ editing ? 'Save changes' : 'Create monitor' }}</BaseButton>
      </div>
    </div>
    <div class="fg">
      <form class="col" style="gap: 12px" @submit.prevent="save">
        <section class="card card-pad col">
          <div class="g2">
            <BaseSelect v-model="f.type" label="What do you want to monitor?" :disabled="editing">
              <optgroup v-for="[g, list] in typeGroups" :key="g" :label="g"><option v-for="t in list" :key="t.type" :value="t.type">{{ t.label }}{{ t.kind === 'push' ? ' (push)' : '' }}</option></optgroup>
            </BaseSelect>
            <BaseInput v-model="f.name" label="Name (optional)" :error="errors.name" placeholder="Taken from the target" />
          </div>
          <template v-if="def">
            <div class="spread"><h2>Target</h2><p v-if="locErr" class="error-text">{{ locErr }} field(s) need attention</p></div>
            <SchemaField v-model="f.config" :schema="def.configSchema" path="config" name="config" required bare :tabs="def.uiTabs || []" :secrets="def.secrets.map((s) => `config.${s}`)" :errors="errors" class="root" />
            <div v-if="!push" class="row">
              <BaseButton icon="zap" :loading="testing" @click="runTest">Test now</BaseButton>
              <span v-if="testResult" class="row"><StatusBadge :status="testResult.ok ? 'up' : 'down'" /><span class="small muted">{{ testResult.message || testResult.error }} <template v-if="testResult.responseMs">· {{ ms(testResult.responseMs) }}</template></span></span>
            </div>
          </template>
        </section>

        <details v-if="def" class="card adv">
          <summary>Advanced options <span class="muted small">project, tags, schedule, conditions, alerting</span></summary>
          <div class="col adv-body">
            <div class="g3">
              <BaseSelect v-if="org.projects.length > 1" v-model="f.projectId" label="Project" :options="projectOptions" :error="errors.projectId" />
              <BaseSelect v-model="f.groupId" label="Group" :options="groupOptions" placeholder="No group" />
              <TagInput v-model="f.tags" label="Tags" placeholder="production, eu…" />
            </div>
            <BaseTextarea v-model="f.description" label="Description" :rows="2" />
            <template v-if="!push">
              <div class="g3">
                <BaseInput v-model="f.intervalSec" number label="Check every (seconds)" :hint="`Minimum ${def.minIntervalSec}s on your plan`" :error="errors.intervalSec" />
                <BaseInput v-model="f.timeoutMs" number label="Timeout (ms)" :error="errors.timeoutMs" />
                <BaseInput v-model="f.failureThreshold" number label="Failures before alert" />
              </div>
              <div v-if="catalog.locations.length" class="col" style="gap: 6px">
                <span class="lbl">Check from</span>
                <BaseDropdown :close-on-click="false" width="260px">
                  <template #trigger="{ open }">
                    <button type="button" class="loc-trigger" :class="{ open }">
                      <span>{{ locSummary }}</span>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m6 9 6 6 6-6" /></svg>
                    </button>
                  </template>
                  <label v-for="l in catalog.locations" :key="l.id" role="menuitem" tabindex="0" class="loc-row">
                    <input type="checkbox" :checked="f.locationIds.includes(l.id)" @change="toggleLoc(l.id, $event.target.checked)" />
                    <span>{{ l.name }}</span>
                    <span v-if="!l.online" class="muted small">offline</span>
                  </label>
                </BaseDropdown>
                <span class="muted small">Leave empty to use the built-in location. Add more under Settings → Probes.</span>
              </div>
              <BaseSwitch v-model="f.confirm" label="Confirm from a second location before alerting" />
            </template>
            <div class="g3">
              <BaseSelect v-model="f.policyId" label="Alert policy" :options="policyOptions" placeholder="Organization default" />
              <BaseSelect v-model="f.parentId" label="Depends on" :options="parentOptions" placeholder="None" />
              <BaseInput v-model="f.recoveryThreshold" number label="Successes before recovery" />
            </div>
            <span class="lbl">Conditions</span>
            <ThresholdEditor v-model="f.thresholds" :metrics="def.metricNames" />
            <BaseSwitch v-model="f.badgePublic" label="Allow a public uptime badge" />
          </div>
        </details>

        <div class="row">
          <BaseButton variant="primary" type="submit" :loading="busy" :disabled="!f.type">{{ editing ? 'Save changes' : 'Create monitor' }}</BaseButton>
          <BaseButton @click="router.back()">Cancel</BaseButton>
        </div>
      </form>

      <aside v-if="guide" class="card card-pad help">
        <h3>{{ def.label }}</h3><p class="muted small">{{ guide.what }}</p>
        <dl><template v-for="[k, h, ex] in guide.fields.slice(0, 6)" :key="k"><dt>{{ k }}</dt><dd>{{ h }}<span v-if="ex" class="ex"> e.g. {{ ex }}</span></dd></template></dl>
        <RouterLink :to="`/guide/${f.type}`">Full guide for this type</RouterLink>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.fg { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 14px; align-items: start; }
.g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.g3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.loc-trigger { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); font-size: 13.5px; cursor: pointer; }
.loc-trigger:hover, .loc-trigger.open { border-color: var(--primary); }
.loc-trigger svg { flex-shrink: 0; color: var(--muted); }
.loc-row { display: flex; align-items: center; gap: 8px; }
.loc-row input { margin: 0; }
.lbl { font-size: 12px; font-weight: 500; }
.adv summary { cursor: pointer; padding: 10px 16px; font-weight: 600; list-style-position: inside; }
.adv-body { padding: 4px 16px 16px; gap: 12px; }
.help { position: sticky; top: calc(var(--topbar-h) + 12px); font-size: 13px; }
.help h3 { margin-bottom: 4px; }
.help dl { margin: 10px 0; display: flex; flex-direction: column; gap: 6px; }
.help dt { font-family: var(--mono); font-size: 12px; font-weight: 600; }
.help dd { margin: 0; color: var(--muted); }
.ex { font-family: var(--mono); font-size: 11.5px; }
@media (max-width: 1000px) { .fg { grid-template-columns: 1fr; } .help { position: static; } }
@media (max-width: 700px) { .g2, .g3 { grid-template-columns: 1fr; } }
</style>
