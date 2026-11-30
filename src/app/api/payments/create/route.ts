import { NextResponse } from 'next/server';
import { createAdmin } from '@/lib/supabase/server';

// Creates a gateway order for an existing DineFlow order. Amount always comes from the database, never the client.
export async function POST(req: Request) {
  const keyId = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: 'Payment gateway not configured' }, { status: 503 });

  const { order_id, token } = await req.json().catch(() => ({}));
  if (!order_id || !token) return NextResponse.json({ error: 'Bad request' }, { status: 400 });

  const db = createAdmin();
  const { data: order } = await db.from('orders').select('id,order_no,total,restaurant_id,session_token').eq('id', order_id).maybeSingle();
  if (!order || order.session_token !== token) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data: pay } = await db.from('payments').select('id,status,method').eq('order_id', order.id).eq('method', 'online').maybeSingle();
  if (!pay || pay.status !== 'pending') return NextResponse.json({ error: 'No pending online payment' }, { status: 409 });
  const { data: r } = await db.from('restaurants').select('name').eq('id', order.restaurant_id).single();

  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${keyId}:${secret}`).toString('base64') },
    body: JSON.stringify({ amount: Math.round(Number(order.total) * 100), currency: 'INR', receipt: order.id.slice(0, 36), notes: { dineflow_order_id: order.id } }),
  });
  if (!res.ok) return NextResponse.json({ error: 'Gateway error' }, { status: 502 });
  const g = await res.json();
  return NextResponse.json({ key: keyId, order_id: g.id, amount: g.amount, currency: g.currency, name: r?.name ?? 'DineFlow' });
}
