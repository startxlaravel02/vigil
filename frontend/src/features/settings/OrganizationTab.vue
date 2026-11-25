<script setup>
import { computed, ref, watch } from 'vue';
import { patch, del, post } from '@/api/http';
import { useOrgStore } from '@/stores/org';
import { useUiStore } from '@/stores/ui';
import { useForm } from '@/composables/useForm';
import BaseInput from '@/components/base/BaseInput.vue';
import BaseSelect from '@/components/base/BaseSelect.vue';
import BaseSwitch from '@/components/base/BaseSwitch.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import ConfirmDialog from '@/components/base/ConfirmDialog.vue';
import { dateTime } from '@/utils/format';

const org = useOrgStore();
const ui = useUiStore();
const o = computed(() => org.current);
const { values, errors, busy, submit, reset } = useForm({ name: '', timezone: 'UTC', enforce2fa: false });
const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC'];
const confirm = ref(false);
watch(o, (v) => v && reset({ name: v.name, timezone: v.timezone || 'UTC', enforce2fa: !!v.enforce2fa }), { immediate: true });

const save = () => submit(async (v) => { await patch(`/orgs/${o.value.id}`, v); await org.load(o.value.id); }, { success: 'Organization updated' });
const schedule = async () => { await del(`/orgs/${o.value.id}`); await org.load(o.value.id); ui.success('Deletion scheduled in 7 days'); };
const cancel = async () => { await post(`/orgs/${o.value.id}/cancel-deletion`); await org.load(o.value.id); ui.success('Deletion cancelled'); };
const admin = computed(() => org.can('org.admin'));
</script>

<template>
  <form v-if="o" class="card card-pad col" style="gap: 12px" @submit.prevent="save">
    <h2>Organization</h2>
    <BaseInput v-model="values.name" label="Name" :disabled="!admin" :error="errors.name" />
    <BaseSelect v-model="values.timezone" label="Default timezone" :options="zones" :disabled="!admin" />
    <BaseSwitch v-model="values.enforce2fa" label="Require two-factor authentication for all members" :disabled="!admin" />
    <div v-if="admin"><BaseButton type="submit" variant="primary" :loading="busy">Save</BaseButton></div>
  </form>
  <section v-if="o && org.can('org.owner')" class="card card-pad col danger">
    <h2>Delete organization</h2>
    <p v-if="o.deletionScheduledAt" class="muted">Scheduled for deletion on {{ dateTime(o.deletionScheduledAt) }}. All data will be removed permanently.</p>
    <p v-else class="muted">Schedules removal of all monitors, history and members after a 7-day grace period.</p>
    <div><BaseButton v-if="o.deletionScheduledAt" @click="cancel">Cancel deletion</BaseButton><BaseButton v-else variant="danger" @click="confirm = true">Delete organization</BaseButton></div>
  </section>
  <ConfirmDialog v-model="confirm" danger title="Delete organization" message="This schedules permanent deletion in 7 days. You can cancel until then." :type-to-confirm="o?.name" confirm-label="Schedule deletion" @confirm="schedule" />
</template>

<style scoped>
.danger { border-color: color-mix(in srgb, var(--down) 40%, var(--border)); }
</style>
