const crypto = require('crypto');
const config = require('../config');
const { AppError } = require('../common/errors');

const API = 'https://api.stripe.com/v1';
const TOLERANCE_SEC = 300;
const PRICE_BY_PLAN = () => ({ starter: process.env.STRIPE_PRICE_STARTER, pro: process.env.STRIPE_PRICE_PRO, business: process.env.STRIPE_PRICE_BUSINESS });

function form(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v && typeof v === 'object') out.push(...form(v, key));
    else if (v !== undefined && v !== null) out.push(`${encodeURIComponent(key)}=${encodeURIComponent(v)}`);
  }
  return out;
}

async function call(path, body) {
  if (!config.billing.stripeSecret) throw new AppError(503, 'BILLING_NOT_CONFIGURED', 'Stripe is not configured on this server');
  const res = await fetch(`${API}${path}`, {
    method: 'POST', body: form(body).join('&'),
    headers: { authorization: `Bearer ${config.billing.stripeSecret}`, 'content-type': 'application/x-www-form-urlencoded' },
  });
  const json = await res.json();
  if (!res.ok) throw new AppError(502, 'BILLING_PROVIDER_ERROR', json.error?.message || 'Stripe request failed');
  return json;
}

const priceFor = (planCode) => PRICE_BY_PLAN()[planCode];

function createCheckout({ org, planCode, email }) {
  const price = priceFor(planCode);
  if (!price) throw new AppError(400, 'PLAN_NOT_PURCHASABLE', `No Stripe price is configured for the ${planCode} plan`);
  const meta = { orgId: org.public_id, planCode };
  return call('/checkout/sessions', {
    mode: 'subscription', line_items: { 0: { price, quantity: 1 } }, client_reference_id: org.public_id, metadata: meta, subscription_data: { metadata: meta },
    customer: org.stripe_customer_id || undefined, customer_email: org.stripe_customer_id ? undefined : email,
    success_url: `${config.appUrl}/settings/billing?checkout=success`, cancel_url: `${config.appUrl}/settings/billing?checkout=cancelled`,
  });
}

const createPortal = (org) => call('/billing_portal/sessions', { customer: org.stripe_customer_id, return_url: `${config.appUrl}/settings/billing` });

// Stripe-Signature: t=<ts>,v1=<hmac of "<ts>.<payload>">
function verifyWebhook(rawBody, header) {
  const secret = config.billing.stripeWebhookSecret;
  if (!secret || !rawBody || !header) return null;
  const parts = Object.fromEntries(String(header).split(',').map((p) => p.split('=')));
  const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${rawBody.toString('utf8')}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1 || '');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > TOLERANCE_SEC) return null;
  return JSON.parse(rawBody.toString('utf8'));
}

module.exports = { createCheckout, createPortal, verifyWebhook, priceFor };
