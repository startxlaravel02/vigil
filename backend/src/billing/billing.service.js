const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { MailerService } = require('../platform/mailer.service');
const { LimitsService } = require('./limits.service');
const stripe = require('./stripe.provider');
const { notFound, badRequest, forbidden } = require('../common/errors');
const config = require('../config');
const { logger } = require('../common/logger');

const GRACE_DAYS = 7;
const planDto = (p) => ({
  code: p.code, name: p.name, priceMonthCents: p.price_month_cents, maxMonitors: p.max_monitors, minIntervalSec: p.min_interval_sec, maxLocations: p.max_locations,
  maxMembers: p.max_members, maxMailboxes: p.max_mailboxes, maxStatusPages: p.max_status_pages, retentionDays: p.retention_days, channelTypes: p.channel_types,
  maxSendsPerDay: p.max_sends_per_day,
});

@Injectable()
@Dependencies(DatabaseService, AuditService, MailerService, LimitsService)
class BillingService {
  constructor(db, audit, mailer, limits) {
    Object.assign(this, { db, audit, mailer, limits });
  }

  async plans() {
    return { data: (await this.db.query('SELECT * FROM plans WHERE active ORDER BY sort_order')).map(planDto) };
  }

  async overview(auth) {
    const org = await this.db.one('SELECT o.*, p.code AS plan_code FROM organizations o JOIN plans p ON p.id = o.plan_id WHERE o.id = $1', [auth.orgId]);
    const effective = await this.limits.planFor(auth.orgId);
    const usage = await this.limits.usage(auth.orgId);
    const counters = await this.db.one("SELECT check_runs, mail_sent, CASE WHEN mail_sent_day = current_date THEN mail_sent_today ELSE 0 END AS mail_today FROM usage_counters WHERE org_id = $1 AND period = date_trunc('month', now())::date", [auth.orgId]);
    const sub = await this.db.one('SELECT provider, status, current_period_end FROM subscriptions WHERE org_id = $1 ORDER BY id DESC LIMIT 1', [auth.orgId]);
    return {
      provider: config.billing.provider, plan: org.plan_code, effectivePlan: effective.code, billingStatus: org.billing_status, graceUntil: org.grace_until,
      limits: planDto(effective), usage: { ...usage, checkRuns: counters?.check_runs ?? 0, mailSent: counters?.mail_sent ?? 0, mailSentToday: counters?.mail_today ?? 0 },
      subscription: sub ? { provider: sub.provider, status: sub.status, currentPeriodEnd: sub.current_period_end } : null,
      selfServe: !config.isProd || config.billing.provider === 'stripe',
    };
  }

  // Manual provider: instant switch outside production, otherwise a request that the platform staff fulfils from the admin console
  async changePlan(auth, planCode) {
    const plan = await this.db.one('SELECT * FROM plans WHERE code = $1 AND active', [planCode]);
    if (!plan) throw notFound('Plan');
    if (config.billing.provider === 'stripe' && plan.price_month_cents > 0) return this.checkout(auth, plan);
    if (config.isProd && config.billing.provider === 'manual') {
      await this.audit.log(auth, 'billing.plan_request', 'organization', null, { planCode });
      await this.mailer.send({ to: config.superadmin.email, subject: `Plan change request: ${planCode}`, text: `Organisation ${auth.orgId} asks for the ${planCode} plan.` });
      return { requested: true };
    }
    await this.assign(auth.orgId, plan.id, 'manual');
    await this.audit.log(auth, 'billing.plan_change', 'organization', null, { planCode });
    return { changed: true, plan: planCode };
  }

  async checkout(auth, plan) {
    const org = await this.db.one('SELECT * FROM organizations WHERE id = $1', [auth.orgId]);
    const user = await this.db.one('SELECT email FROM users WHERE id = $1', [auth.userId]);
    const session = await stripe.createCheckout({ org, planCode: plan.code, email: user.email });
    return { checkoutUrl: session.url };
  }

  async portal(auth) {
    const org = await this.db.one('SELECT * FROM organizations WHERE id = $1', [auth.orgId]);
    if (!org.stripe_customer_id) throw badRequest('No billing account yet. Choose a paid plan first.');
    return { url: (await stripe.createPortal(org)).url };
  }

  async assign(orgId, planId, provider, extra = {}) {
    await this.db.tx(async (tx) => {
      await tx.query("UPDATE organizations SET plan_id = $2, billing_status = 'active', grace_until = NULL WHERE id = $1", [orgId, planId]);
      await tx.query("UPDATE subscriptions SET status = 'replaced' WHERE org_id = $1 AND status = 'active'", [orgId]);
      await tx.insertRow('subscriptions', { orgId, planId, provider, status: 'active', externalId: extra.externalId ?? null, currentPeriodEnd: extra.periodEnd ?? null });
    });
  }

  async handleStripeEvent(event) {
    const obj = event.data.object;
    const org = await this.orgFor(obj);
    if (!org) return { ignored: true };
    switch (event.type) {
      case 'checkout.session.completed': {
        const plan = await this.db.one('SELECT id FROM plans WHERE code = $1', [obj.metadata?.planCode]);
        await this.db.query('UPDATE organizations SET stripe_customer_id = $2, stripe_subscription_id = $3 WHERE id = $1', [org.id, obj.customer, obj.subscription]);
        if (plan) await this.assign(org.id, plan.id, 'stripe', { externalId: obj.subscription });
        break;
      }
      case 'customer.subscription.updated': {
        const status = obj.status === 'active' || obj.status === 'trialing' ? 'active' : obj.status === 'past_due' || obj.status === 'unpaid' ? 'past_due' : 'canceled';
        await this.setStatus(org.id, status, new Date(obj.current_period_end * 1000));
        break;
      }
      case 'customer.subscription.deleted': {
        const free = await this.db.one("SELECT id FROM plans WHERE code = 'free'");
        await this.db.query("UPDATE organizations SET plan_id = $2, billing_status = 'active', grace_until = NULL, stripe_subscription_id = NULL WHERE id = $1", [org.id, free.id]);
        break;
      }
      case 'invoice.payment_failed': await this.setStatus(org.id, 'past_due'); break;
      case 'invoice.paid': await this.setStatus(org.id, 'active'); break;
      default: return { ignored: true };
    }
    logger.info({ type: event.type, orgId: org.id }, 'stripe event applied');
    return { ok: true };
  }

  async orgFor(obj) {
    const publicId = obj.metadata?.orgId || obj.client_reference_id;
    if (publicId) return this.db.one('SELECT id FROM organizations WHERE public_id = $1', [publicId]);
    if (obj.customer) return this.db.one('SELECT id FROM organizations WHERE stripe_customer_id = $1', [obj.customer]);
    return null;
  }

  // Failed payments keep the data; after the grace period the organisation is held to the Free limits
  async setStatus(orgId, status, periodEnd) {
    const grace = status === 'past_due' ? new Date(Date.now() + GRACE_DAYS * 86400000) : null;
    await this.db.query('UPDATE organizations SET billing_status = $2, grace_until = $3 WHERE id = $1', [orgId, status, grace]);
    if (periodEnd) await this.db.query("UPDATE subscriptions SET status = $2, current_period_end = $3 WHERE org_id = $1 AND status IN ('active', 'past_due')", [orgId, status === 'canceled' ? 'canceled' : status, periodEnd]);
  }

  webhook(rawBody, signature) {
    const event = stripe.verifyWebhook(rawBody, signature);
    if (!event) throw forbidden('Invalid webhook signature');
    return this.handleStripeEvent(event);
  }
}

module.exports = { BillingService };
