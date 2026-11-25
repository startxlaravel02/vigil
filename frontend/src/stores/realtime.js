import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useAuthStore } from './auth';
import { useOrgStore } from './org';

const listeners = new Map();
const EVENTS = ['monitor.state', 'monitor.created', 'monitor.deleted', 'incident.opened', 'incident.resolved', 'incident.updated', 'mail.updated', 'inbox'];

export const useRealtimeStore = defineStore('realtime', () => {
  const connected = ref(false);
  const tick = ref(0);
  let source = null;
  let retry = 0;
  let timer = null;

  function on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type)?.delete(fn);
  }

  function connect() {
    disconnect();
    const auth = useAuthStore();
    const org = useOrgStore();
    if (!auth.token || !org.currentId) return;
    const base = `${(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')}/api/v1/events`;
    source = new EventSource(`${base}?token=${encodeURIComponent(auth.token)}&org=${org.currentId}`);
    source.onopen = () => { connected.value = true; retry = 0; };
    source.onerror = () => {
      connected.value = false;
      source?.close();
      timer = setTimeout(async () => { await auth.refresh(); connect(); }, Math.min(30000, 1000 * 2 ** retry++));
    };
    for (const type of EVENTS) {
      source.addEventListener(type, (e) => {
        tick.value++;
        let data = {};
        try { data = JSON.parse(e.data); } catch { /* ignore malformed frames */ }
        listeners.get(type)?.forEach((fn) => fn(data));
      });
    }
  }

  function disconnect() {
    clearTimeout(timer);
    source?.close();
    source = null;
    connected.value = false;
  }

  return { connected, tick, on, connect, disconnect };
});
