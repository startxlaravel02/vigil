import { reactive, ref } from 'vue';
import { useUiStore } from '@/stores/ui';

// Wraps a submit handler with busy state and maps API field errors onto inputs.
export function useForm(initial = {}) {
  const values = reactive(typeof initial === 'function' ? initial() : { ...initial });
  const errors = ref({});
  const busy = ref(false);
  const formError = ref('');

  async function submit(fn, { success } = {}) {
    busy.value = true;
    errors.value = {};
    formError.value = '';
    try {
      const res = await fn(values);
      if (success) useUiStore().success(success);
      return res ?? true;
    } catch (e) {
      errors.value = e.fieldErrors?.() || {};
      formError.value = Object.keys(errors.value).length ? '' : e.message;
      if (!Object.keys(errors.value).length) useUiStore().error(e);
      return false;
    } finally {
      busy.value = false;
    }
  }

  const reset = (next = initial) => Object.assign(values, typeof next === 'function' ? next() : next);
  return { values, errors, busy, formError, submit, reset };
}
