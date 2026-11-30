import { NextResponse } from 'next/server';
import { createServer, createAdmin } from '@/lib/supabase/server';

const ROLES = ['manager', 'kitchen', 'waiter', 'cashier'];

// Owner creates a staff login. Uses the service role, so the caller is verified first.
export async function POST(req: Request) {
  const sb = createServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const fullName = String(body.full_name ?? '').trim();
  const role = String(body.role ?? '');
  if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: 'Enter a valid email' }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
  if (fullName.length < 2) return NextResponse.json({ error: 'Enter the staff name' }, { status: 400 });
  if (!ROLES.includes(role)) return NextResponse.json({ error: 'Invalid role' }, { status: 400 });

  // Caller must be an active owner; restaurant comes from their own staff row, never from the request body
  const { data: me } = await sb.from('staff').select('restaurant_id').eq('user_id', user.id).eq('role', 'owner').eq('active', true).maybeSingle();
  if (!me) return NextResponse.json({ error: 'Only the restaurant owner can create staff' }, { status: 403 });

  let admin;
  try { admin = createAdmin(); } catch { return NextResponse.json({ error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY' }, { status: 503 }); }

  const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (error || !created.user) return NextResponse.json({ error: error?.message ?? 'Could not create user' }, { status: 400 });

  const { error: serr } = await admin.from('staff').insert({ restaurant_id: me.restaurant_id, user_id: created.user.id, role, full_name: fullName });
  if (serr) { await admin.auth.admin.deleteUser(created.user.id); return NextResponse.json({ error: serr.message }, { status: 400 }); }
  await admin.from('activity_logs').insert({ restaurant_id: me.restaurant_id, user_id: user.id, action: 'staff_created', detail: { email, role } });
  return NextResponse.json({ ok: true });
}
