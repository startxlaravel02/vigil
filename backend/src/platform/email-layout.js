const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function emailLayout({ title, lines = [], button, accent = '#3b5bdb' }) {
  const body = lines.map((l) => `<p style="margin:0 0 14px;line-height:1.55">${escapeHtml(l)}</p>`).join('');
  const cta = button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(button.url)}" style="background:${accent};color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">${escapeHtml(button.label)}</a></p>`
    : '';
  const html = `<div style="font-family:Inter,Segoe UI,Arial,sans-serif;background:#f6f7f9;padding:24px"><div style="max-width:560px;margin:auto;background:#fff;border:1px solid #e4e7ec;border-radius:10px;padding:28px;color:#101828">
<div style="font-weight:700;font-size:15px;color:${accent};margin-bottom:14px">Vigil</div>
<h2 style="margin:0 0 16px;font-size:20px">${escapeHtml(title)}</h2>${body}${cta}
<p style="margin:22px 0 0;font-size:12px;color:#667085">You receive this because of activity on your Vigil account.</p></div></div>`;
  const text = [title, '', ...lines, button ? `\n${button.label}: ${button.url}` : ''].join('\n');
  return { html, text };
}

module.exports = { emailLayout, escapeHtml };
