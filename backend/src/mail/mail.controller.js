const { Controller, Get, Post, Put, Patch, Delete, Bind, Dependencies, Res, Param } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm, Req } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, intParam, strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');
const { MailAccountsService } = require('./accounts.service');
const { MailThreadsService } = require('./threads.service');
const { MailOrganizeService } = require('./organize.service');
const { MailComposeService } = require('./compose.service');

const uuid = z.string().uuid();
const addr = z.object({ email: z.string().email().max(200), name: z.string().max(100).optional() });
const endpoint = z.object({ host: z.string().min(1).max(200), port: z.number().int().min(1).max(65535), secure: z.boolean(), user: z.string().max(200).optional() });
const settings = z.object({ imap: endpoint, smtp: endpoint, demo: z.boolean().optional() });
const credentials = z.object({ password: z.string().max(500).optional(), accessToken: z.string().optional(), refreshToken: z.string().optional(), expiresAt: z.number().optional(), user: z.string().optional() });
const accountBase = {
  displayName: z.string().max(100).nullable().optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), signature: z.string().max(4000).nullable().optional(),
  aliases: z.array(z.string().email()).max(10).optional(), settings: settings.optional(), credentials: credentials.optional(),
};
const accountCreate = strict({ provider: z.enum(['gmail', 'outlook', 'imap']), email: z.string().email().max(200), ...accountBase, settings, credentials, verify: z.boolean().optional() });
const accountUpdate = strict({ ...accountBase, restricted: z.boolean().optional(), memberIds: z.array(uuid).max(100).optional() });
const threadQuery = strict({
  ...pageQuery, pageSize: z.coerce.number().int().min(1).max(100).default(30), accountId: uuid.optional(), folder: z.enum(['inbox', 'sent', 'drafts', 'trash', 'spam', 'archive', 'starred', 'all']).default('inbox'),
  labelId: uuid.optional(), assigned: z.enum(['me', 'unassigned']).optional(), unread: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  snoozed: z.enum(['true', 'false']).transform((v) => v === 'true').optional(), q: z.string().trim().max(200).optional(),
});
const action = strict({
  action: z.enum(['read', 'unread', 'star', 'unstar', 'archive', 'trash', 'spam', 'inbox', 'delete', 'snooze', 'unsnooze', 'assign', 'label_add', 'label_remove']),
  until: z.string().datetime({ offset: true }).optional(), userId: uuid.nullable().optional(), labelId: uuid.optional(),
});
const label = strict({ name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() });
const condition = z.object({ field: z.enum(['from', 'to', 'subject', 'body']), op: z.enum(['contains', 'equals', 'starts', 'matches']), value: z.string().min(1).max(200) });
const ruleAction = z.object({ type: z.enum(['label', 'mark_read', 'star', 'archive', 'assign']), labelId: uuid.optional(), userId: uuid.optional() });
const rule = strict({
  name: z.string().trim().min(1).max(80), conditions: z.object({ match: z.enum(['all', 'any']).default('all'), rules: z.array(condition).min(1).max(10) }),
  actions: z.array(ruleAction).min(1).max(6), active: z.boolean().optional(),
});
const ruleUpdate = rule.partial();
const canned = strict({ name: z.string().trim().min(1).max(60), body: z.string().min(1).max(8000) });
const payload = z.object({
  to: z.array(addr).max(50).default([]), cc: z.array(addr).max(50).default([]), bcc: z.array(addr).max(50).default([]), subject: z.string().max(500).default(''),
  html: z.string().max(500000).default(''), text: z.string().max(200000).optional(), inReplyTo: z.string().max(500).optional(), references: z.array(z.string().max(500)).max(50).optional(),
}).passthrough();
const draft = strict({ accountId: uuid, payload });
const sendBody = strict({
  accountId: uuid, to: z.array(addr).min(1).max(50), cc: z.array(addr).max(50).optional(), bcc: z.array(addr).max(50).optional(), subject: z.string().trim().max(500).default(''),
  html: z.string().max(500000).default(''), text: z.string().max(200000).optional(), inReplyTo: z.string().max(500).optional(), references: z.array(z.string().max(500)).max(50).optional(),
  attachments: z.array(z.object({ path: z.string(), filename: z.string().max(200), mime: z.string().max(100) })).max(20).optional(), sendAt: z.string().datetime({ offset: true }).optional(), draftId: uuid.optional(),
});
const id = uuidParam('id');

@Controller('mail')
@Dependencies(MailAccountsService, MailThreadsService, MailOrganizeService, MailComposeService)
class MailController {
  constructor(accounts, threads, organize, compose) {
    Object.assign(this, { accounts, threads, organize, compose });
  }

  @Get('accounts') @Perm('mail.use') @Bind(Auth())
  accountList(auth) { return this.accounts.list(auth); }

  @Post('accounts') @Perm('org.admin') @Bind(Auth(), ZBody(accountCreate))
  accountCreate(auth, body) { return this.accounts.create(auth, body); }

  @Post('accounts/test') @Perm('org.admin') @Bind(ZBody(strict({ settings, credentials })))
  accountTest(body) { return this.accounts.test(body.settings, body.credentials); }

  @Get('accounts/:id') @Perm('mail.use') @Bind(Auth(), id)
  accountGet(auth, aid) { return this.accounts.get(auth, aid); }

  @Patch('accounts/:id') @Perm('org.admin') @Bind(Auth(), id, ZBody(accountUpdate))
  accountUpdate(auth, aid, body) { return this.accounts.update(auth, aid, body); }

  @Delete('accounts/:id') @Perm('org.admin') @Bind(Auth(), id)
  accountRemove(auth, aid) { return this.accounts.remove(auth, aid); }

  @Get('accounts/:id/folders') @Perm('mail.use') @Bind(Auth(), id)
  folders(auth, aid) { return this.accounts.folders(auth, aid); }

  @Get('oauth/:provider/url') @Perm('org.admin') @Bind(Param('provider'))
  oauthUrl(provider) { return this.accounts.oauthUrl(provider); }

  @Post('oauth/exchange') @Perm('org.admin') @Bind(ZBody(strict({ provider: z.enum(['google', 'microsoft']), code: z.string().max(2000) })))
  oauthExchange(body) { return this.accounts.oauthExchange(body.provider, body.code); }

  @Get('threads') @Perm('mail.use') @Bind(Auth(), ZQuery(threadQuery))
  threadList(auth, q) { return this.threads.list(auth, q); }

  @Get('threads/:id') @Perm('mail.use') @Bind(Auth(), id, ZQuery(strict({ images: z.enum(['0', '1']).optional() })))
  threadGet(auth, tid, q) { return this.threads.detail(auth, tid, { images: q.images === '1' }); }

  @Post('threads/:id/actions') @Perm('mail.use') @Bind(Auth(), id, ZBody(action))
  threadAct(auth, tid, body) { return this.threads.act(auth, tid, body); }

  @Post('threads/:id/notes') @Perm('mail.use') @Bind(Auth(), id, ZBody(strict({ body: z.string().trim().min(1).max(4000) })))
  note(auth, tid, body) { return this.threads.addNote(auth, tid, body.body); }

  @Get('counts') @Perm('mail.use') @Bind(Auth())
  counts(auth) { return this.threads.counts(auth); }

  @Get('labels') @Perm('mail.use') @Bind(Auth())
  labels(auth) { return this.organize.labels(auth); }

  @Post('labels') @Perm('mail.use') @Bind(Auth(), ZBody(label))
  labelCreate(auth, body) { return this.organize.createLabel(auth, body); }

  @Patch('labels/:id') @Perm('mail.use') @Bind(Auth(), id, ZBody(label.partial()))
  labelUpdate(auth, lid, body) { return this.organize.updateLabel(auth, lid, body); }

  @Delete('labels/:id') @Perm('mail.use') @Bind(Auth(), id)
  labelRemove(auth, lid) { return this.organize.removeLabel(auth, lid); }

  @Get('rules') @Perm('mail.use') @Bind(Auth())
  rules(auth) { return this.organize.rules(auth); }

  @Post('rules') @Perm('mail.use') @Bind(Auth(), ZBody(rule))
  ruleCreate(auth, body) { return this.organize.saveRule(auth, body); }

  @Patch('rules/:id') @Perm('mail.use') @Bind(Auth(), id, ZBody(ruleUpdate))
  ruleUpdate(auth, rid, body) { return this.organize.saveRule(auth, body, rid); }

  @Delete('rules/:id') @Perm('mail.use') @Bind(Auth(), id)
  ruleRemove(auth, rid) { return this.organize.removeRule(auth, rid); }

  @Get('canned-replies') @Perm('mail.use') @Bind(Auth())
  canned(auth) { return this.organize.canned(auth); }

  @Post('canned-replies') @Perm('mail.use') @Bind(Auth(), ZBody(canned))
  cannedCreate(auth, body) { return this.organize.saveCanned(auth, body); }

  @Patch('canned-replies/:id') @Perm('mail.use') @Bind(Auth(), id, ZBody(canned.partial()))
  cannedUpdate(auth, cid, body) { return this.organize.saveCanned(auth, body, cid); }

  @Delete('canned-replies/:id') @Perm('mail.use') @Bind(Auth(), id)
  cannedRemove(auth, cid) { return this.organize.removeCanned(auth, cid); }

  @Get('drafts') @Perm('mail.use') @Bind(Auth())
  drafts(auth) { return this.compose.drafts(auth); }

  @Post('drafts') @Perm('mail.use') @Bind(Auth(), ZBody(draft))
  draftCreate(auth, body) { return this.compose.saveDraft(auth, body); }

  @Put('drafts/:id') @Perm('mail.use') @Bind(Auth(), id, ZBody(draft))
  draftUpdate(auth, did, body) { return this.compose.saveDraft(auth, body, did); }

  @Delete('drafts/:id') @Perm('mail.use') @Bind(Auth(), id)
  draftRemove(auth, did) { return this.compose.removeDraft(auth, did); }

  @Post('send') @Perm('mail.use') @Bind(Auth(), ZBody(sendBody))
  send(auth, body) { return this.compose.send(auth, body); }

  @Get('outbox') @Perm('mail.use') @Bind(Auth())
  outbox(auth) { return this.compose.outbox(auth); }

  @Post('attachments') @Perm('mail.use') @Bind(Auth(), Req(), ZQuery(strict({ filename: z.string().min(1).max(200) })))
  upload(auth, req, q) { return this.compose.upload(auth, q.filename, req.headers['content-type'], req.body); }

  @Get('attachments/:id') @Perm('mail.use') @Bind(Auth(), intParam('id'), Res())
  async download(auth, aid, res) {
    const a = await this.compose.attachment(auth, aid);
    res.set({ 'Content-Type': a.mime, 'Content-Disposition': `attachment; filename="${encodeURIComponent(a.filename)}"`, 'X-Content-Type-Options': 'nosniff' }).send(a.content);
  }

  @Get('attachments/:id/inline') @Perm('mail.use') @Bind(Auth(), intParam('id'), Res())
  async inline(auth, aid, res) {
    const a = await this.compose.attachment(auth, aid);
    const safe = /^image\/(png|jpe?g|gif|webp)$/.test(a.mime);
    res.set({ 'Content-Type': safe ? a.mime : 'application/octet-stream', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" }).send(a.content);
  }
}

module.exports = { MailController };
