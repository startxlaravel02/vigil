import { api } from '@/api/http';

export async function downloadFile(url, params, filename) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

export async function openBlob(url, params) {
  const res = await api.get(url, { params, responseType: 'blob' });
  window.open(URL.createObjectURL(res.data), '_blank', 'noopener');
}
