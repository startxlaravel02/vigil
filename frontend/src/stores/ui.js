import { defineStore } from 'pinia';
import { ref } from 'vue';

let toastId = 0;

export const useUiStore = defineStore('ui', () => {
  const theme = ref(localStorage.getItem('vigil.theme') || 'system');
  const collapsed = ref(localStorage.getItem('vigil.sidebar') === '1');
  const toasts = ref([]);
  const paletteOpen = ref(false);
  const shortcutsOpen = ref(false);
  const mobileNav = ref(false);

  const prefersDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

  function applyTheme() {
    const dark = theme.value === 'dark' || (theme.value === 'system' && prefersDark());
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }

  function setTheme(value) {
    theme.value = value;
    localStorage.setItem('vigil.theme', value);
    applyTheme();
  }

  function cycleTheme() {
    setTheme({ light: 'dark', dark: 'system', system: 'light' }[theme.value]);
  }

  function toggleSidebar() {
    collapsed.value = !collapsed.value;
    localStorage.setItem('vigil.sidebar', collapsed.value ? '1' : '0');
  }

  function toast(message, type = 'info', timeout = 4500) {
    const id = ++toastId;
    toasts.value.push({ id, message, type });
    if (timeout) setTimeout(() => dismiss(id), timeout);
  }

  const dismiss = (id) => { toasts.value = toasts.value.filter((t) => t.id !== id); };
  const success = (m) => toast(m, 'success');
  const error = (e) => toast(typeof e === 'string' ? e : e?.message || 'Something went wrong', 'error', 7000);

  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  return { theme, collapsed, toasts, paletteOpen, shortcutsOpen, mobileNav, setTheme, cycleTheme, toggleSidebar, toast, success, error, dismiss };
});
