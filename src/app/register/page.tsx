'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { slugify } from '@/lib/utils';
import { ConfigNotice } from '@/components/ConfigNotice';

export default function RegisterPage() {
  const router = useRouter();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [slug, setSlug] = useState('');
  const [info, setInfo] = useState('');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr(''); setInfo('');
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '').trim();
    const [owner, email, password, name, phone, address, gst] = ['owner', 'email', 'password', 'name', 'phone', 'address', 'gst'].map(v);
    const finalSlug = slugify(slug || name);

    if (owner.length < 2) return setErr('Enter the owner name.');
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Enter a valid email.');
    if (password.length < 8) return setErr('Password must be at least 8 characters.');
    if (name.length < 2) return setErr('Enter the restaurant name.');
    if (!/^[a-z0-9-]{3,40}$/.test(finalSlug)) return setErr('Restaurant URL must be 3–40 characters: letters, numbers and hyphens.');
    if (phone && !/^[+\d][\d\s-]{7,15}$/.test(phone)) return setErr('Enter a valid phone number.');
    if (gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/i.test(gst)) return setErr('GSTIN format looks invalid (15 characters).');
    if (!isSupabaseConfigured()) return setErr('Backend is not configured.');

    setBusy(true);
    const sb = createClient();
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: owner } } });
    if (error) { setBusy(false); return setErr(error.message); }
    if (!data.session) {
      // Email confirmation is on: the restaurant is created on first login after confirming.
      setBusy(false);
      sessionStorage.setItem('dineflow_pending_restaurant', JSON.stringify({ name, slug: finalSlug, phone, address, gst }));
      return setInfo('Check your email to confirm your account, then log in. Your restaurant will be created automatically.');
    }
    const { error: rerr } = await sb.rpc('register_restaurant', { p_name: name, p_slug: finalSlug, p_phone: phone || null, p_address: address || null, p_gst: gst || null });
    if (rerr) { setBusy(false); return setErr(rerr.message.includes('duplicate') ? 'That restaurant URL is already taken. Choose another.' : rerr.message); }
    router.push('/dashboard');
  }

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <form onSubmit={submit} className="card w-full max-w-lg space-y-4" noValidate>
        <h1 className="font-display text-2xl font-bold">Register your restaurant</h1>
        <p className="text-sm text-slate-400">Starts with a free trial. No card needed.</p>
        <ConfigNotice />
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="owner">Your name</label><input id="owner" name="owner" className="input" required /></div>
          <div><label className="label" htmlFor="phone">Phone</label><input id="phone" name="phone" className="input" inputMode="tel" /></div>
          <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" required /></div>
          <div><label className="label" htmlFor="password">Password</label><input id="password" name="password" type="password" className="input" autoComplete="new-password" required /></div>
        </div>
        <div><label className="label" htmlFor="name">Restaurant name</label><input id="name" name="name" className="input" required onChange={(e) => !slug && setSlug('')} /></div>
        <div>
          <label className="label" htmlFor="slug">Ordering URL</label>
          <div className="flex items-center gap-2"><span className="text-sm text-slate-500">/r/</span><input id="slug" value={slug} onChange={(e) => setSlug(slugify(e.target.value))} placeholder="auto from name" className="input" /></div>
        </div>
        <div><label className="label" htmlFor="address">Address</label><input id="address" name="address" className="input" /></div>
        <div><label className="label" htmlFor="gst">GSTIN (optional)</label><input id="gst" name="gst" className="input uppercase" maxLength={15} /></div>
        {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
        {info && <p role="status" className="text-sm text-emerald-300">{info}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating…' : 'Create restaurant'}</button>
        <p className="text-center text-sm text-slate-400">Already registered? <Link href="/login" className="text-brand-400 hover:underline">Log in</Link></p>
      </form>
    </main>
  );
}
