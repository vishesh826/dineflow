'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { ConfigNotice } from '@/components/ConfigNotice';

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email')).trim();
    const password = String(f.get('password'));
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Enter a valid email address.');
    if (password.length < 6) return setErr('Password must be at least 6 characters.');
    if (!isSupabaseConfigured()) return setErr('Backend is not configured.');
    setBusy(true);
    const sb = createClient();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user) { setBusy(false); return setErr('Invalid email or password.'); }

    // Route by role
    const [{ data: prof }, { data: staff }] = await Promise.all([
      sb.from('profiles').select('is_super_admin').eq('id', data.user.id).maybeSingle(),
      sb.from('staff').select('role').eq('user_id', data.user.id).eq('active', true).limit(1),
    ]);
    if (next) return router.push(next);
    if (prof?.is_super_admin) return router.push('/admin');
    const role = staff?.[0]?.role;
    if (role === 'kitchen') return router.push('/kitchen');
    if (role === 'waiter' || role === 'cashier') return router.push('/waiter');
    // No restaurant yet but one was queued at signup (email-confirmation flow): the dashboard finishes creating it.
    if (role || sessionStorage.getItem('dineflow_pending_restaurant')) return router.push('/dashboard');
    setBusy(false);
    setErr('This account is not linked to a restaurant yet. Register a restaurant or ask your owner for access.');
  }

  return (
    <form onSubmit={submit} className="card w-full max-w-md space-y-4" noValidate>
      <h1 className="font-display text-2xl font-bold">Welcome back</h1>
      <ConfigNotice />
      <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" className="input" required /></div>
      <div><label className="label" htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" className="input" required /></div>
      {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Log in'}</button>
      <p className="text-center text-sm text-slate-400">New restaurant? <Link href="/register" className="text-brand-400 hover:underline">Create an account</Link></p>
    </form>
  );
}

export default function LoginPage() {
  return <main className="grid min-h-screen place-items-center bg-[radial-gradient(50%_50%_at_50%_0%,rgba(255,154,31,.12),transparent)] px-4"><Suspense><LoginForm /></Suspense></main>;
}
