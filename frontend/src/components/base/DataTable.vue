<script setup>
import { computed } from 'vue';
import SkeletonBlock from './SkeletonBlock.vue';
import EmptyState from './EmptyState.vue';
import Pagination from './Pagination.vue';
import BaseCheckbox from './BaseCheckbox.vue';
import BaseIcon from './BaseIcon.vue';

const page = defineModel('page', { type: Number, default: 1 });
const pageSize = defineModel('pageSize', { type: Number, default: 25 });
const sort = defineModel('sort', { type: String, default: '' });
const selected = defineModel('selected', { type: Array, default: () => [] });

const props = defineProps({
  columns: { type: Array, required: true },
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  loading: Boolean,
  rowKey: { type: String, default: 'id' },
  selectable: Boolean,
  pageable: { type: Boolean, default: true },
  emptyTitle: { type: String, default: 'Nothing here yet' },
  emptyText: String,
  emptyIcon: String,
  clickable: Boolean,
});
const emit = defineEmits(['row-click']);

const allChecked = computed(() => props.rows.length > 0 && props.rows.every((r) => selected.value.includes(r[props.rowKey])));

function toggleAll(v) {
  const ids = props.rows.map((r) => r[props.rowKey]);
  selected.value = v ? [...new Set([...selected.value, ...ids])] : selected.value.filter((i) => !ids.includes(i));
}

function sortBy(col) {
  if (!col.sortable) return;
  const key = col.sortKey || col.key;
  sort.value = sort.value === key ? `-${key}` : sort.value === `-${key}` ? '' : key;
}

const dir = (col) => {
  const key = col.sortKey || col.key;
  return sort.value === key ? 'ascending' : sort.value === `-${key}` ? 'descending' : 'none';
};
</script>

<template>
  <div class="dt card">
    <div v-if="$slots.toolbar || selected.length" class="toolbar">
      <template v-if="selected.length"><strong class="small">{{ selected.length }} selected</strong><slot name="bulk" :selected="selected" /></template>
      <slot v-else name="toolbar" />
    </div>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th v-if="selectable" class="chk"><BaseCheckbox :model-value="allChecked" aria-label="Select all" @update:model-value="toggleAll" /></th>
            <th v-for="c in columns" :key="c.key" :style="{ width: c.width, textAlign: c.align }" :aria-sort="c.sortable ? dir(c) : undefined" :class="{ sortable: c.sortable }" @click="sortBy(c)">
              {{ c.label }}<BaseIcon v-if="c.sortable && dir(c) !== 'none'" :name="dir(c) === 'ascending' ? 'arrowUp' : 'arrowDown'" :size="11" />
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-if="loading && !rows.length">
            <tr v-for="i in 6" :key="i"><td v-if="selectable" /><td v-for="c in columns" :key="c.key"><SkeletonBlock h="14" :w="`${50 + ((i * 13 + c.key.length * 7) % 40)}%`" /></td></tr>
          </template>
          <tr v-for="r in rows" v-else :key="r[rowKey]" :class="{ click: clickable, sel: selected.includes(r[rowKey]) }" :tabindex="clickable ? 0 : undefined" @click="emit('row-click', r)" @keydown.enter="clickable && emit('row-click', r)">
            <td v-if="selectable" class="chk" @click.stop><BaseCheckbox v-model="selected" :value="r[rowKey]" aria-label="Select row" /></td>
            <td v-for="c in columns" :key="c.key" :style="{ textAlign: c.align }" :class="c.class">
              <slot :name="`cell-${c.key}`" :row="r" :value="r[c.key]">{{ r[c.key] ?? '–' }}</slot>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState v-if="!loading && !rows.length" :icon="emptyIcon" :title="emptyTitle" :text="emptyText"><slot name="empty" /></EmptyState>
    </div>
    <Pagination v-if="pageable && total > 0" v-model:page="page" v-model:page-size="pageSize" :total="total" />
  </div>
</template>

<style scoped>
.dt { overflow: hidden; }
.toolbar { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.scroll { overflow-x: auto; }
th { text-align: left; font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); padding: 0 12px; height: 34px; background: var(--surface-2); border-bottom: 1px solid var(--border); white-space: nowrap; }
th.sortable { cursor: pointer; user-select: none; }
th.sortable:hover { color: var(--text); }
td { padding: 0 12px; height: 40px; border-bottom: 1px solid var(--border); vertical-align: middle; }
tbody tr:last-child td { border-bottom: 0; }
tr.click { cursor: pointer; }
tr.click:hover td, tr.sel td { background: var(--surface-2); }
tr.sel td { background: var(--primary-soft); }
.chk { width: 36px; padding-right: 0; }
</style>
