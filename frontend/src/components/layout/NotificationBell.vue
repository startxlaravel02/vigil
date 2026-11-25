<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '@/api/http';
import { useRealtimeStore } from '@/stores/realtime';
import BaseDropdown from '../base/BaseDropdown.vue';
import BaseIcon from '../base/BaseIcon.vue';
import { ago } from '@/utils/format';

const router = useRouter();
const items = ref([]);
const unread = ref(0);

async function load() {
  const res = await get('/notifications', { pageSize: 12 }).catch(() => null);
  if (!res) return;
  items.value = res.data;
  unread.value = res.meta.unread;
}

async function readAll() {
  await post('/notifications/read', {});
  await load();
}

async function open(n) {
  if (!n.readAt) post('/notifications/read', { ids: [n.id] }).then(load);
  if (n.link) router.push(n.link);
}

onMounted(() => {
  load();
  useRealtimeStore().on('inbox', load);
});
</script>

<template>
  <BaseDropdown align="right" width="340px">
    <template #trigger>
      <button class="bell" type="button" :aria-label="`Notifications${unread ? `, ${unread} unread` : ''}`">
        <BaseIcon name="bell" :size="17" /><span v-if="unread" class="dot">{{ unread > 9 ? '9+' : unread }}</span>
      </button>
    </template>
    <div class="head"><strong>Notifications</strong><button v-if="unread" class="link-btn small" type="button" @click.stop="readAll">Mark all read</button></div>
    <p v-if="!items.length" class="muted small none">You're all caught up.</p>
    <button v-for="n in items" :key="n.id" role="menuitem" type="button" class="n" :class="{ unread: !n.readAt }" @click="open(n)">
      <span class="grow"><span class="t">{{ n.title }}</span><span v-if="n.body" class="muted small b">{{ n.body }}</span></span>
      <span class="muted small">{{ ago(n.createdAt) }}</span>
    </button>
  </BaseDropdown>
</template>

<style scoped>
.bell { position: relative; display: grid; place-items: center; width: 32px; height: 32px; border: 0; background: none; border-radius: var(--radius-sm); color: var(--muted); }
.bell:hover { background: var(--surface-2); color: var(--text); }
.dot { position: absolute; top: 2px; right: 1px; min-width: 15px; height: 15px; border-radius: 8px; background: var(--down); color: #fff; font-size: 10px; font-weight: 700; display: grid; place-items: center; padding: 0 3px; }
.head { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; }
.none { padding: 16px 10px; text-align: center; }
.n { align-items: flex-start !important; }
.n.unread { background: var(--primary-soft); }
.t { display: block; font-weight: 500; }
.b { display: block; }
</style>
