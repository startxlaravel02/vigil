<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { get, post } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useAsync } from '@/composables/useAsync';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseTextarea from '@/components/base/BaseTextarea.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import StatusBadge from '@/components/base/StatusBadge.vue';
import CodeBlock from '@/components/base/CodeBlock.vue';
import BaseIcon from '@/components/base/BaseIcon.vue';
import { dateTime, duration, titleCase, ago } from '@/utils/format';

const route = useRoute();
const org = useOrgStore();
const ui = useUiStore();
const id = computed(() => route.params.id);
const { data: inc, error, reload } = useAsync(() => get(`/incidents/${id.value}`), { watch: [id], events: ['incident.updated', 'incident.resolved'] });
const members = useAsync(() => get(`/orgs/${org.currentId}/members`));
const comment = ref('');
const busy = ref(false);

const ICON = { opened: 'incident', acknowledged: 'check', resolved: 'check', comment: 'mail', assigned: 'user', notified: 'bell', escalated: 'zap' };
const memberOptions = computed(() => [{ value: null, label: 'Unassigned' }, ...(members.data.value?.data || []).map((m) => ({ value: m.userId || m.id, label: m.name }))]);

async function run(fn, ok) {
  busy.value = true;
  try { await fn(); if (ok) ui.success(ok); await reload(); } catch (e) { ui.error(e); } finally { busy.value = false; }
}
const ack = () => run(() => post(`/incidents/${id.value}/acknowledge`), 'Incident acknowledged');
const send = () => run(async () => { await post(`/incidents/${id.value}/comments`, { body: comment.value }); comment.value = ''; });
const assign = (userId) => run(() => post(`/incidents/${id.value}/assign`, { userId }));
</script>

<template>
  <div class="page">
    <p v-if="error" class="error-text">{{ error.message }}</p>
    <template v-else-if="inc">
      <div class="page-head">
        <div>
          <div class="row"><h1>{{ inc.monitorName }}</h1><StatusBadge :status="inc.state" /><StatusBadge :status="inc.severity === 'down' ? 'down' : 'degraded'" :label="titleCase(inc.severity)" size="sm" /></div>
          <p class="sub">Started {{ dateTime(inc.startedAt) }} · {{ inc.resolvedAt ? `lasted ${duration(inc.durationSec)}` : `ongoing for ${duration(inc.durationSec)}` }} · <RouterLink :to="`/monitors/${inc.monitorId}`">Open monitor</RouterLink></p>
        </div>
        <div class="row">
          <BaseSelect v-if="org.can('incident.ack')" :model-value="inc.assigneeId" :options="memberOptions" size="sm" aria-label="Assignee" @update:model-value="assign" />
          <BaseButton v-if="inc.state === 'open' && org.can('incident.ack')" variant="primary" icon="check" :loading="busy" @click="ack">Acknowledge</BaseButton>
        </div>
      </div>

      <div class="grid g">
        <section class="card card-pad">
          <h2>Timeline</h2>
          <ol class="tl">
            <li v-for="e in inc.timeline" :key="e.id">
              <span class="ic" :class="e.type"><BaseIcon :name="ICON[e.type] || 'info'" :size="13" /></span>
              <div class="grow"><div><strong>{{ titleCase(e.type) }}</strong><span v-if="e.actor" class="muted"> · {{ e.actor }}</span></div><p v-if="e.body" class="body">{{ e.body }}</p></div>
              <span class="muted small" :title="dateTime(e.createdAt)">{{ ago(e.createdAt) }}</span>
            </li>
          </ol>
          <form v-if="org.can('incident.ack')" class="col cf" @submit.prevent="send">
            <BaseTextarea v-model="comment" :rows="2" placeholder="Add a note for your team…" aria-label="Comment" />
            <div><BaseButton type="submit" :disabled="!comment.trim()" :loading="busy">Add note</BaseButton></div>
          </form>
        </section>
        <aside class="col">
          <section class="card card-pad col">
            <h2>Details</h2>
            <dl>
              <dt>Cause</dt><dd>{{ titleCase(inc.cause || 'unknown') }}</dd>
              <dt>Acknowledged</dt><dd>{{ inc.acknowledgedAt ? `${dateTime(inc.acknowledgedAt)} by ${inc.acknowledgedBy}` : 'No' }}</dd>
              <dt>Assignee</dt><dd>{{ inc.assigneeName || 'Unassigned' }}</dd>
              <dt v-if="inc.suppressed">Notifications</dt><dd v-if="inc.suppressed">Suppressed (parent down or maintenance)</dd>
            </dl>
          </section>
          <CodeBlock v-if="inc.trigger" label="Triggering check" :code="JSON.stringify(inc.trigger, null, 2)" />
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.g { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); align-items: start; }
.tl { list-style: none; margin: 12px 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.tl li { display: flex; gap: 10px; align-items: flex-start; }
.ic { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--surface-2); border: 1px solid var(--border); color: var(--muted); flex: none; }
.ic.opened { color: var(--down); }
.ic.resolved { color: var(--up); }
.ic.acknowledged { color: var(--degraded); }
.body { white-space: pre-wrap; color: var(--muted); margin-top: 2px; }
.cf { border-top: 1px solid var(--border); padding-top: 12px; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 0; }
dt { color: var(--muted); }
dd { margin: 0; }
@media (max-width: 900px) { .g { grid-template-columns: 1fr; } }
</style>
