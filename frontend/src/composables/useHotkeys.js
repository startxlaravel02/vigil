import { onMounted, onBeforeUnmount } from 'vue';

const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;

// map: { 'mod+k': fn, 'g o': fn, '?': fn }. Sequences like "g o" must be typed within 1s.
export function useHotkeys(map) {
  let pending = '';
  let timer;

  const handler = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && map[`mod+${e.key.toLowerCase()}`]) {
      e.preventDefault();
      return map[`mod+${e.key.toLowerCase()}`](e);
    }
    if (mod || e.altKey || typing(e)) return;
    const seq = pending ? `${pending} ${e.key}` : e.key;
    if (map[seq]) {
      e.preventDefault();
      pending = '';
      return map[seq](e);
    }
    pending = Object.keys(map).some((k) => k.startsWith(`${e.key} `)) ? e.key : '';
    clearTimeout(timer);
    if (pending) timer = setTimeout(() => { pending = ''; }, 1000);
  };

  onMounted(() => document.addEventListener('keydown', handler));
  onBeforeUnmount(() => document.removeEventListener('keydown', handler));
}
