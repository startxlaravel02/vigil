const config = require('../config');
const { escapeHtml } = require('../platform/email-layout');

const ICON = { down: '🔴', degraded: '🟠', up: '🟢', info: 'ℹ️', flapping: '🟣' };
const duration = (sec) => {
  if (sec == null) return '';
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  return `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m`;
};

// One neutral message object; every channel renders it in its own format
function buildMessage({ kind, incident, monitor, payload = {} }) {
  const url = incident ? `${config.appUrl}/incidents/${incident.public_id}` : `${config.appUrl}/monitors/${monitor.public_id}`;
  const name = monitor.name;
  const target = monitor.config?.url || monitor.config?.host || monitor.config?.domain || '';
  const base = { kind, url, monitorName: name, target, incidentId: incident?.public_id, monitorId: monitor.public_id, fields: [] };
  const cause = incident?.cause || payload.cause || '';

  if (kind === 'recovered') {
    return { ...base, severity: 'up', title: `${ICON.up} Recovered: ${name}`, text: `${name} is back up after ${duration(incident?.duration_sec)}.`, fields: [['Downtime', duration(incident?.duration_sec)]] };
  }
  if (kind === 'flapping') {
    return { ...base, severity: 'degraded', title: `${ICON.flapping} Flapping: ${name}`, text: `${name} changed state more than 5 times in 10 minutes. Individual alerts are paused until it is stable for 10 minutes.` };
  }
  if (kind === 'expiry') {
    return { ...base, severity: 'degraded', title: `⏳ ${monitor.type === 'ssl' ? 'Certificate' : 'Domain'} expires in ${payload.daysLeft} day(s): ${name}`, text: `${target || name} expires in ${payload.daysLeft} day(s). Renew it before it lapses.`, fields: [['Days left', String(payload.daysLeft)]] };
  }
  if (kind === 'test') {
    return { ...base, severity: 'info', title: `${ICON.info} Vigil test alert`, text: 'This is a test alert. Your channel is working.', url: config.appUrl };
  }
  const sev = incident?.severity || 'down';
  const label = kind === 'reminder' ? 'Still ' : '';
  return {
    ...base, severity: sev,
    title: `${ICON[sev]} ${label}${sev === 'down' ? 'DOWN' : 'Degraded'}: ${name}`,
    text: `${name}${target ? ` (${target})` : ''} is ${sev === 'down' ? 'down' : 'degraded'}. ${cause}`.trim(),
    fields: [['Monitor', name], ['Type', monitor.type], ['Started', incident ? new Date(incident.started_at).toISOString() : '']].filter((f) => f[1]),
  };
}

function emailParts(message) {
  const color = { down: '#e5484d', degraded: '#d98a00', up: '#12a150', info: '#3b5bdb' }[message.severity] || '#3b5bdb';
  const rows = message.fields.map(([k, v]) => `<tr><td style="color:#667085;padding:2px 12px 2px 0">${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`).join('');
  const html = `<div style="font-family:Inter,Segoe UI,Arial,sans-serif;background:#f6f7f9;padding:24px"><div style="max-width:560px;margin:auto;background:#fff;border:1px solid #e4e7ec;border-radius:10px;padding:24px;border-top:4px solid ${color}">
<h2 style="margin:0 0 10px;font-size:18px;color:#101828">${escapeHtml(message.title)}</h2><p style="margin:0 0 14px;color:#344054;line-height:1.5">${escapeHtml(message.text)}</p>
<table style="font-size:13px;color:#101828">${rows}</table><p style="margin:18px 0 0"><a href="${escapeHtml(message.url)}" style="background:${color};color:#fff;text-decoration:none;padding:9px 16px;border-radius:6px;font-weight:600">Open in Vigil</a></p></div></div>`;
  const text = `${message.title}\n\n${message.text}\n\n${message.fields.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${message.url}`;
  return { html, text, subject: message.title.replace(/^[^\w]+/, '') };
}

module.exports = { buildMessage, emailParts, duration };
