const nf = new Intl.NumberFormat('en');

export const num = (n) => (n == null ? '–' : nf.format(n));

export function ms(n) {
  if (n == null) return '–';
  if (n >= 10000) return `${(n / 1000).toFixed(1)} s`;
  return n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`;
}

export const percent = (n, digits = 2) => (n == null ? '–' : `${Number(n).toFixed(digits)}%`);

export function duration(sec) {
  if (sec == null) return '–';
  sec = Math.round(sec);
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`.replace(' 0s', '');
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`.replace(' 0m', '');
  return `${Math.floor(sec / 86400)}d ${Math.floor((sec % 86400) / 3600)}h`.replace(' 0h', '');
}

export function interval(sec) {
  if (!sec) return '–';
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${sec / 60}m`;
  return sec < 86400 ? `${+(sec / 3600).toFixed(1)}h` : `${+(sec / 86400).toFixed(1)}d`;
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function ago(date) {
  if (!date) return 'never';
  const diff = (new Date(date).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return 'just now';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

export const dateTime = (d) => (d ? new Date(d).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }) : '–');
export const dateOnly = (d) => (d ? new Date(d).toLocaleDateString('en', { dateStyle: 'medium' }) : '–');
export const timeOnly = (d) => (d ? new Date(d).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : '–');

export function bytes(n) {
  if (n == null) return '–';
  if (n < 1024) return `${n} B`;
  return n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
export const titleCase = (s = '') => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const cleanObject = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined));
