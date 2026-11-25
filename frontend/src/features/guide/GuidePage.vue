<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useCatalogStore } from '@/stores/catalog';
import CodeBlock from '@/components/base/CodeBlock.vue';
import { TOPICS } from './guide-topics';
import { TYPE_GUIDE } from './guide-types';

const route = useRoute();
const catalog = useCatalogStore();
catalog.ensure();
const topic = computed(() => route.params.topic || 'start');
const general = computed(() => TOPICS.find((t) => t.id === topic.value));
const type = computed(() => catalog.byType[topic.value]);
const guide = computed(() => TYPE_GUIDE[topic.value]);
const groups = computed(() => {
  const map = new Map();
  for (const t of catalog.types) map.set(t.group, [...(map.get(t.group) || []), t]);
  return [...map.entries()];
});
</script>

<template>
  <div class="page">
    <div class="page-head"><div><h1>Guide</h1><p class="sub">How to set everything up and what to enter in each field.</p></div></div>
    <div class="gl">
      <nav class="toc card" aria-label="Guide topics">
        <h3>Getting started</h3>
        <RouterLink v-for="t in TOPICS" :key="t.id" :to="`/guide/${t.id}`" :class="{ on: topic === t.id }">{{ t.title }}</RouterLink>
        <template v-for="[g, list] in groups" :key="g">
          <h3>{{ g }}</h3>
          <RouterLink v-for="t in list" :key="t.type" :to="`/guide/${t.type}`" :class="{ on: topic === t.type }">{{ t.label }}</RouterLink>
        </template>
      </nav>
      <article class="card card-pad doc">
        <template v-if="general">
          <h2>{{ general.title }}</h2><p class="muted">{{ general.intro }}</p>
          <ol><li v-for="s in general.steps" :key="s">{{ s }}</li></ol>
          <ul v-if="general.notes.length" class="notes"><li v-for="n in general.notes" :key="n">{{ n }}</li></ul>
        </template>
        <template v-else-if="type && guide">
          <h2>{{ type.label }}<span v-if="type.kind === 'push'" class="chip">push</span></h2>
          <p class="muted">{{ guide.what }}</p>
          <h3>Steps</h3>
          <ol><li>Monitors > Add monitor, then choose <strong>{{ type.label }}</strong> as the type.</li><li>Fill the fields below. Only fields marked required must be filled; everything else has a safe default.</li><li>{{ type.kind === 'push' ? 'Save, then copy the Ingest URL from the monitor page into your job or app.' : 'Press Test now to try it, then Create monitor.' }}</li></ol>
          <h3>Fields</h3>
          <table><thead><tr><th>Field</th><th>What to enter</th><th>Example</th></tr></thead>
            <tbody><tr v-for="[k, help, ex] in guide.fields" :key="k"><td><code>{{ k }}</code></td><td>{{ help }}</td><td class="ex">{{ ex }}</td></tr></tbody></table>
          <template v-if="guide.tips.length"><h3>Tips</h3><ul class="notes"><li v-for="t in guide.tips" :key="t">{{ t }}</li></ul></template>
          <h3>Common settings (Advanced options)</h3>
          <ul class="notes"><li><strong>Check every</strong>: how often to test, in seconds. Your plan sets the minimum.</li><li><strong>Timeout</strong>: how long to wait before a check counts as failed.</li><li><strong>Failures before alert</strong>: consecutive failures needed to go down.</li><li><strong>Conditions</strong>: extra rules, for example response time above 1500 ms for 3 checks.</li></ul>
          <CodeBlock v-if="type.kind === 'push'" label="Example" :code="topic === 'heartbeat' ? 'curl -fsS https://YOUR-HOST/api/v1/ingest/heartbeat/TOKEN' : 'curl -X POST https://YOUR-HOST/api/v1/ingest/metrics/TOKEN -H content-type:application/json -d &quot;{}&quot;'" />
        </template>
        <p v-else class="muted">Topic not found.</p>
      </article>
    </div>
  </div>
</template>

<style scoped>
.gl { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 14px; align-items: start; }
.toc { position: sticky; top: calc(var(--topbar-h) + 12px); display: flex; flex-direction: column; padding: 8px; max-height: calc(100vh - var(--topbar-h) - 28px); overflow-y: auto; }
.toc h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 10px 8px 4px; }
.toc a { padding: 5px 8px; border-radius: 6px; color: var(--text); text-decoration: none; }
.toc a:hover { background: var(--surface-2); }
.toc a.on { background: var(--primary-soft); color: var(--primary); font-weight: 600; }
.doc h2 { margin: 0 0 4px; display: flex; align-items: center; gap: 8px; }
.doc h3 { margin: 18px 0 6px; font-size: 14px; }
.doc ol, .doc ul { margin: 6px 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
th { font-size: 12px; color: var(--muted); font-weight: 600; }
td:first-child { white-space: nowrap; }
.ex { color: var(--muted); font-family: var(--mono); font-size: 12px; }
code { font-family: var(--mono); background: var(--surface-2); padding: 1px 5px; border-radius: 4px; }
.chip { font-size: 10px; text-transform: uppercase; color: var(--maintenance); border: 1px solid currentColor; border-radius: 8px; padding: 0 6px; }
@media (max-width: 800px) { .gl { grid-template-columns: 1fr; } .toc { position: static; max-height: none; } }
</style>
