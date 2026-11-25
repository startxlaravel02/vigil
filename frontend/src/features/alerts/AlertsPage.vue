<script setup>
import { ref } from 'vue';
import BaseTabs from '@/components/base/BaseTabs.vue';
import ChannelsTab from './ChannelsTab.vue';
import PoliciesTab from './PoliciesTab.vue';

const tab = ref('channels');
const key = ref(0);
</script>

<template>
  <div class="page">
    <div class="page-head"><div><h1>Alerts</h1><p class="sub">Channels deliver notifications; policies decide who gets them and when.</p></div></div>
    <BaseTabs v-model="tab" :tabs="[{ value: 'channels', label: 'Channels' }, { value: 'policies', label: 'Escalation policies' }]" style="margin-bottom: 16px" />
    <ChannelsTab v-if="tab === 'channels'" @changed="key++" />
    <PoliciesTab v-else :refresh-key="key" />
  </div>
</template>

<style scoped>
</style>
