<script setup>
import { computed, ref } from 'vue';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import BaseTextarea from '@/components/base/BaseTextarea.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import TagInput from '@/components/base/TagInput.vue';
import KeyValueEditor from './KeyValueEditor.vue';
import { humanize, isSecretPath, isRecord, discriminated, primitiveUnion, defaultsFor, coerceMixed } from './schema-utils';

defineOptions({ name: 'SchemaField' });
const model = defineModel();
const props = defineProps({ schema: Object, path: String, name: String, required: Boolean, secrets: { type: Array, default: () => [] }, errors: { type: Object, default: () => ({}) }, bare: Boolean, tabs: { type: Array, default: () => [] } });

const prim = computed(() => primitiveUnion(props.schema));
const s = computed(() => prim.value || props.schema);
const label = computed(() => props.schema.title || humanize(props.name));
const error = computed(() => props.errors[props.path]);
const secret = computed(() => isSecretPath(props.path, props.secrets));
const kind = computed(() => {
  const x = s.value;
  if (discriminated(x)) return 'variant';
  if (isRecord(x)) return 'record';
  if (x.properties) return 'object';
  if (x.type === 'array') return x.items?.type === 'object' ? 'list' : 'tags';
  if (x.enum) return 'enum';
  if (x.type === 'boolean') return 'bool';
  if (x.type === 'integer' || x.type === 'number') return 'number';
  return x.type === 'mixed' ? 'mixed' : (x.maxLength || 0) >= 1000 && !x.format ? 'textarea' : 'text';
});
const hint = computed(() => {
  const x = s.value;
  return x.minimum !== undefined && x.maximum !== undefined ? `${x.minimum} – ${x.maximum}` : undefined;
});

const variantType = computed(() => model.value?.type);
const variantOptions = computed(() => (props.schema.anyOf || []).map((v) => ({ value: v.properties.type.const, label: humanize(v.properties.type.const) })));
const currentVariant = computed(() => props.schema.anyOf?.find((v) => v.properties.type.const === variantType.value) || props.schema.anyOf?.[0]);
const setVariant = (t) => { model.value = defaultsFor(props.schema.anyOf.find((v) => v.properties.type.const === t)); };
const fields = (sch) => Object.entries(sch.properties || {}).filter(([k, p]) => !(p.const !== undefined && k === 'type'));
const req = (sch, k) => (sch.required || []).includes(k);
const setKey = (k, v) => { const next = { ...(model.value || {}) }; if (v === undefined) delete next[k]; else next[k] = v; model.value = next; };
const addItem = () => { model.value = [...(model.value || []), defaultsFor(s.value.items) || {}]; };
const removeItem = (i) => { model.value = model.value.filter((_, x) => x !== i); };
const setItem = (i, v) => { const next = [...model.value]; next[i] = v; model.value = next; };
const optionalObject = computed(() => kind.value === 'object' && !props.required && props.schema.default === undefined);

const tabbed = computed(() => props.bare && props.tabs && props.tabs.length > 0);
const tabbedKeys = computed(() => new Set(props.tabs.flatMap((t) => t.fields)));
const alwaysFields = computed(() => fields(s.value).filter(([k]) => !tabbedKeys.value.has(k)));
const activeTab = ref(props.tabs[0]?.label);
const tabFields = (label) => {
  const all = Object.fromEntries(fields(s.value));
  const t = props.tabs.find((x) => x.label === label);
  return (t?.fields || []).filter((k) => all[k]).map((k) => [k, all[k]]);
};
</script>

<template>
  <div class="sf">
    <template v-if="kind === 'variant'">
      <BaseSelect :model-value="variantType" :label="label" :options="variantOptions" @update:model-value="setVariant" />
      <div v-if="currentVariant" class="nest">
        <SchemaField v-for="[k, p] in fields(currentVariant)" :key="k" :model-value="model?.[k]" :schema="p" :name="k" :path="`${path}.${k}`" :required="req(currentVariant, k)" :secrets="secrets" :errors="errors" @update:model-value="setKey(k, $event)" />
      </div>
    </template>

    <template v-else-if="kind === 'object' && bare && tabbed">
      <SchemaField v-for="[k, p] in alwaysFields" :key="k" :model-value="model?.[k]" :schema="p" :name="k" :path="`${path}.${k}`" :required="req(s, k)" :secrets="secrets" :errors="errors" @update:model-value="setKey(k, $event)" />
      <div class="tabstrip" role="tablist">
        <button v-for="t in tabs" :key="t.label" type="button" class="tab" :class="{ active: activeTab === t.label }" role="tab" :aria-selected="activeTab === t.label" @click="activeTab = t.label">{{ t.label }}</button>
      </div>
      <div class="tabpanel">
        <SchemaField v-for="[k, p] in tabFields(activeTab)" :key="k" :model-value="model?.[k]" :schema="p" :name="k" :path="`${path}.${k}`" :required="req(s, k)" :secrets="secrets" :errors="errors" @update:model-value="setKey(k, $event)" />
      </div>
    </template>

    <template v-else-if="kind === 'object' && bare">
      <SchemaField v-for="[k, p] in fields(s)" :key="k" :model-value="model?.[k]" :schema="p" :name="k" :path="`${path}.${k}`" :required="req(s, k)" :secrets="secrets" :errors="errors" @update:model-value="setKey(k, $event)" />
    </template>

    <template v-else-if="kind === 'object'">
      <div v-if="optionalObject && model === undefined" class="opt"><span class="lbl">{{ label }}</span><BaseButton size="sm" icon="plus" @click="model = defaultsFor(s) || {}">Add</BaseButton></div>
      <fieldset v-else class="obj">
        <legend>{{ label }}<button v-if="optionalObject" class="link-btn small" type="button" @click="model = undefined">Remove</button></legend>
        <SchemaField v-for="[k, p] in fields(s)" :key="k" :model-value="model?.[k]" :schema="p" :name="k" :path="`${path}.${k}`" :required="req(s, k)" :secrets="secrets" :errors="errors" @update:model-value="setKey(k, $event)" />
      </fieldset>
    </template>

    <KeyValueEditor v-else-if="kind === 'record'" v-model="model" :label="label" :secret="secret" />

    <div v-else-if="kind === 'list'" class="list">
      <div class="spread"><span class="lbl">{{ label }}</span><BaseButton size="sm" icon="plus" @click="addItem">Add</BaseButton></div>
      <div v-for="(item, i) in model || []" :key="i" class="item">
        <div class="spread"><strong class="small muted">#{{ i + 1 }}</strong><button class="link-btn small" type="button" @click="removeItem(i)">Remove</button></div>
        <SchemaField v-for="[k, p] in fields(s.items)" :key="k" :model-value="item[k]" :schema="p" :name="k" :path="`${path}.${i}.${k}`" :required="req(s.items, k)" :secrets="secrets" :errors="errors" @update:model-value="setItem(i, { ...item, [k]: $event === undefined ? undefined : $event })" />
      </div>
    </div>

    <TagInput v-else-if="kind === 'tags'" v-model="model" :label="label" :number="s.items?.type === 'integer'" :error="error" />
    <BaseSelect v-else-if="kind === 'enum'" v-model="model" :label="label" :options="s.enum" :error="error" :required="required" />
    <BaseSwitch v-else-if="kind === 'bool'" :model-value="!!model" :label="label" @update:model-value="model = $event" />
    <BaseInput v-else-if="kind === 'number'" v-model="model" number :label="label" :hint="hint" :error="error" :required="required" />
    <BaseInput v-else-if="kind === 'mixed'" :model-value="model === undefined ? '' : String(model)" :label="label" :error="error" @update:model-value="model = coerceMixed($event)" />
    <BaseTextarea v-else-if="kind === 'textarea'" v-model="model" :label="label" mono :rows="4" :error="error" :required="required" />
    <BaseInput v-else v-model="model" :label="label" :type="secret ? 'password' : s.format === 'uri' ? 'url' : 'text'" :mono="s.format === 'uri' || !!s.pattern" :error="error" :required="required" :autocomplete="secret ? 'new-password' : undefined" />
  </div>
</template>

<style scoped>
.sf { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.nest { display: flex; flex-direction: column; gap: 10px; padding-left: 12px; border-left: 2px solid var(--border); }
.obj { border: 1px solid var(--border); border-radius: var(--radius); padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; margin: 0; min-width: 0; }
legend { font-size: 12px; font-weight: 600; padding: 0 6px; display: flex; gap: 10px; }
.lbl { font-size: 12px; font-weight: 500; }
.opt { display: flex; align-items: center; justify-content: space-between; }
.list { display: flex; flex-direction: column; gap: 8px; }
.item { border: 1px solid var(--border); border-radius: var(--radius); padding: 10px; display: flex; flex-direction: column; gap: 10px; background: var(--surface-2); }
.tabstrip { display: flex; gap: 4px; border-bottom: 1px solid var(--border); margin-top: 2px; }
.tab { appearance: none; background: none; border: none; border-bottom: 2px solid transparent; padding: 8px 10px; margin-bottom: -1px; font-size: 13px; font-weight: 500; color: var(--muted); cursor: pointer; }
.tab:hover { color: var(--text); }
.tab.active { color: var(--primary); border-bottom-color: var(--primary); }
.tabpanel { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; }
</style>
