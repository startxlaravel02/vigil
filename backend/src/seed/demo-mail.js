const { encryptJson } = require('../common/crypto');
const { saveBody, snippetOf, normalizeSubject } = require('../mail/mail-parse');

const THREADS = [
  { subject: 'Invoice #4821 shows the wrong VAT number', from: ['Marta Keller', 'marta@northwind.example'], label: 'Billing', unread: true, assign: 'sam', msgs: [
    ['in', 'Hi, our invoice #4821 still shows the old VAT number. Could you reissue it? We need it for our accountant by Friday.'],
    ['out', 'Hi Marta, thanks for flagging this. I have corrected the VAT number and attached the new invoice. Sorry for the hassle!'],
    ['in', 'Perfect, received. Thank you for the quick turnaround.'] ] },
  { subject: 'Status page returns 500 on custom domain', from: ['Jon Alvarez', 'jon@brightlabs.example'], label: 'Bug', unread: true, assign: 'priya', msgs: [
    ['in', 'Since this morning status.brightlabs.example answers with a 500. The default URL still works. Is this on your side?'],
    ['out', 'Thanks Jon, we are looking into it right now. Can you tell me when the CNAME was last changed?'] ] },
  { subject: 'Question about the Business plan', from: ['Lena Ostrowski', 'lena@harbor.example'], label: 'Lead', unread: true, msgs: [
    ['in', 'We run about 300 monitors across three teams. Does the Business plan include private probes and SSO? Happy to hop on a call.'] ] },
  { subject: 'Re: Webhook signature verification', from: ['Dev Patel', 'dev@loopworks.example'], label: null, unread: false, msgs: [
    ['in', 'We are verifying the X-Vigil-Signature header but our HMAC never matches. Which string do you sign?'],
    ['out', 'The signed string is the timestamp, a dot, and the raw request body. Use the whole header value t=...,v1=... and compare in constant time.'],
    ['in', 'That was it, we were hashing the parsed JSON. Works now, thanks!'] ] },
  { subject: 'Welcome to Vigil, your workspace is ready', from: ['Vigil', 'hello@vigil.local'], label: null, unread: false, msgs: [
    ['in', 'Welcome aboard! Start by adding your first monitor and connecting a notification channel.'] ] },
  { subject: 'Can we get a quarterly uptime report?', from: ['Ines Moreau', 'ines@atlas.example'], label: 'Lead', unread: false, assign: 'sam', msgs: [
    ['in', 'Our compliance team asks for a quarterly uptime report as PDF. Is there a way to schedule that?'],
    ['out', 'Yes, open Reports, pick the quarter and use the print view to save a PDF. You can also schedule it by email.'] ] },
  { subject: 'Feature request: Telegram acknowledge button', from: ['Omar Haddad', 'omar@nightowl.example'], label: 'Bug', unread: false, msgs: [
    ['in', 'Love the Telegram alerts. Any chance to acknowledge an incident straight from the message?'],
    ['out', 'Already there: every Telegram alert has an Acknowledge button that updates the incident timeline.'] ] },
  { subject: 'Your monthly summary', from: ['Billing', 'billing@vigil.local'], label: 'Billing', unread: false, msgs: [['in', 'Your plan renews on the 1st. Usage this month: 1.2M checks, 214 emails sent.']] },
];

async function seedMail(db, org, owner, users) {
  const account = await db.insertRow('mail_accounts', {
    orgId: org.id, provider: 'imap', email: 'support@acme.studio', displayName: 'Acme Support', color: '#3b5bdb', signature: 'Acme Studio support team', aliases: [], authType: 'password',
    settings: { demo: true, imap: { host: 'imap.acme.studio', port: 993, secure: true, user: 'support@acme.studio' }, smtp: { host: 'smtp.acme.studio', port: 465, secure: true, user: 'support@acme.studio' } },
    credentialsEnc: encryptJson({ password: 'demo' }), restricted: false, status: 'connected',
  });
  await db.query('UPDATE mail_accounts SET last_sync_at = now(), sync_lag_ms = 420 WHERE id = $1', [account.id]);
  const folders = {};
  for (const [path, role] of [['INBOX', 'inbox'], ['Sent', 'sent'], ['Drafts', 'drafts'], ['Trash', 'trash'], ['Spam', 'spam'], ['Archive', 'archive']]) {
    folders[role] = (await db.insertRow('mail_folders', { accountId: account.id, path, role, initialDone: true })).id;
  }
  const labels = {};
  for (const [name, color] of [['Billing', '#12a150'], ['Bug', '#e5484d'], ['Lead', '#7c5cff']]) labels[name] = (await db.insertRow('mail_labels', { orgId: org.id, name, color })).id;
  let uid = 1000;
  let age = 3;
  for (const t of THREADS) {
    const last = new Date(Date.now() - age * 3600000 * 1.7);
    const thread = await db.one('INSERT INTO mail_threads (org_id, subject_norm, last_message_at, message_count, assigned_to) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [org.id, normalizeSubject(t.subject), last, t.msgs.length, t.assign ? users[t.assign].id : null]);
    for (const [i, [dir, text]] of t.msgs.entries()) {
      const at = new Date(last.getTime() - (t.msgs.length - 1 - i) * 3600000 * 2.3);
      const inbound = dir === 'in';
      const row = await db.insertRow('mail_messages', {
        orgId: org.id, accountId: account.id, folderId: inbound ? folders.inbox : folders.sent, threadId: thread.id, uid: uid++, messageId: `<demo-${uid}@acme.studio>`,
        fromEmail: inbound ? t.from[1] : 'support@acme.studio', fromName: inbound ? t.from[0] : 'Acme Support', toJson: [inbound ? { name: 'Acme Support', email: 'support@acme.studio' } : { name: t.from[0], email: t.from[1] }],
        ccJson: [], subject: i === 0 ? t.subject : `Re: ${t.subject}`, snippet: snippetOf(text), bodyText: text, bodyPath: saveBody(org.id, account.id, `<p>${text}</p>`), receivedAt: at,
        isRead: !(t.unread && i === t.msgs.length - 1 && inbound), isStarred: t.subject.startsWith('Invoice'), hasAttachments: false,
      });
      if (t.label) await db.query('INSERT INTO mail_message_labels (message_id, label_id) VALUES ($1, $2)', [row.id, labels[t.label]]);
    }
    age += 4;
  }
  const thread = await db.one("SELECT id FROM mail_threads WHERE subject_norm LIKE 'status page returns%'");
  await db.insertRow('mail_notes', { threadId: thread.id, userId: users.priya.id, body: 'Looks like the TLS certificate for the custom domain was not issued yet. Checking with ops.' });
  await db.insertRow('mail_rules', { orgId: org.id, name: 'Label invoices as Billing', conditions: { match: 'any', rules: [{ field: 'subject', op: 'contains', value: 'invoice' }, { field: 'from', op: 'contains', value: 'billing@' }] }, actions: [{ type: 'label', labelId: null }], active: true });
  await db.query("UPDATE mail_rules SET actions = jsonb_build_array(jsonb_build_object('type', 'label', 'labelId', (SELECT public_id FROM mail_labels WHERE id = $1))) WHERE org_id = $2 AND name = 'Label invoices as Billing'", [labels.Billing, org.id]);
  await db.insertRow('mail_canned_replies', { orgId: org.id, name: 'Looking into it', body: 'Thanks for reaching out. We are looking into this right now and will update you within the hour.' });
  await db.insertRow('mail_canned_replies', { orgId: org.id, name: 'Report how-to', body: 'Open Reports, choose the period and use the print view to save a PDF. Scheduled emails can be set up in the same page.' });
  await db.insertRow('mail_drafts', { orgId: org.id, accountId: account.id, userId: owner.id, payload: { accountId: account.publicId, to: [{ email: 'lena@harbor.example', name: 'Lena Ostrowski' }], subject: 'Re: Question about the Business plan', html: '<p>Hi Lena, yes, private probes and SSO are part of Business.</p>' } });
  return account;
}

module.exports = { seedMail };
