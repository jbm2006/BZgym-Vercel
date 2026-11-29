import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import Stripe from 'npm:stripe@17.5.0';
import { secrets } from 'base44:runtime';
import { getSubscriptionPlan } from '../../shared/subscriptionPlans.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const {
      targetEmail,
      targetName,
      successUrl,
      cancelUrl,
      billingPlan = 'monthly'
    } = await req.json();

    const plan = getSubscriptionPlan(billingPlan);
    if (!plan) return Response.json({ error: 'Plano inválido' }, { status: 400 });
    const finalAmount = plan.amountCents;
    const billingInterval = plan.interval;
    const description = plan.name;

    const payerEmail = targetEmail || user.email;
    if (targetEmail && targetEmail !== user.email && user.role !== 'admin' && user.role !== 'personal') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const stripe = new Stripe(secrets.get('STRIPE_SECRET_KEY'));
    const origin = req.headers.get('origin') || 'https://app.base44.com';
    const isRecurring = true;

    const metadata = {
      base44_app_id: secrets.get('BASE44_APP_ID'),
      payer_email: payerEmail,
      payer_name: targetName || user.full_name || payerEmail,
      payer_role: 'assinante',
      created_by: user.email,
      amount_brl: String(finalAmount / 100),
      billing_interval: billingInterval,
      billing_plan: plan.id
    };

    const sessionConfig = {
      mode: isRecurring ? 'subscription' : 'payment',
      customer_email: payerEmail,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'brl',
          unit_amount: finalAmount,
          product_data: { name: description },
          ...(isRecurring ? { recurring: { interval: billingInterval } } : {})
        }
      }],
      success_url: successUrl || `${origin}/SubscriberBilling?payment=success`,
      cancel_url: cancelUrl || `${origin}/SubscriberBilling?payment=cancelled`,
      metadata
    };

    if (isRecurring) sessionConfig.subscription_data = { metadata };

    const session = await stripe.checkout.sessions.create(sessionConfig);

    return Response.json({ url: session.url, session_id: session.id });
  } catch (error) {
    console.error('createSubscriptionCheckout error', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}