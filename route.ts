import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdmin } from '@/lib/supabase/server';

// The ONLY place an online payment becomes "paid". Signature is verified against the raw body.
export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 });

  const raw = await req.text();
  const sig = req.headers.get('x-razorpay-signature') ?? '';
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });

  const evt = JSON.parse(raw);
  if (evt.event !== 'payment.captured' && evt.event !== 'order.paid') return NextResponse.json({ ok: true });

  const p = evt.payload?.payment?.entity;
  const orderId: string | undefined = p?.notes?.dineflow_order_id;
  if (!p?.id || !orderId) return NextResponse.json({ ok: true });

  const { error } = await createAdmin().rpc('record_online_payment', { p_order_id: orderId, p_gateway_ref: p.id, p_amount: Number(p.amount) / 100 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 }); // gateway will retry
  return NextResponse.json({ ok: true });
}
