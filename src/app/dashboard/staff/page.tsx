'use client';
import { useCallback, useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useDash } from '@/components/DashShell';
import { cn } from '@/lib/utils';

type S = { id: string; user_id: string; role: string; full_name: string | null; active: boolean; created_at: string };
const ROLES = ['manager', 'kitchen', 'waiter', 'cashier'];

export default function StaffPage() {
  const { rid, role } = useDash();
  const sb = createClient();
  const [rows, setRows] = useState<S[]>([]);
  const [acts, setActs] = useState<any[]>([]);
  const [f, setF] = useState({ full_name: '', email: '', password: '', role: 'waiter' });
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, a] = await Promise.all([
      sb.from('staff').select('*').eq('restaurant_id', rid).neq('role', 'owner').order('created_at'),
      sb.from('activity_logs').select('*').eq('restaurant_id', rid).order('created_at', { ascending: false }).limit(25),
    ]);
    setRows((s.data ?? []) as S[]); setActs(a.data ?? []);
  }, [rid]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  if (role !== 'owner') return <p className="card">Only the restaurant owner can manage staff.</p>;

  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setOk('');
    if (f.full_name.trim().length < 2) return setErr('Enter the staff name.');
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return setErr('Enter a valid email.');
    if (f.password.length < 8) return setErr('Password must be at least 8 characters.');
    setBusy(true);
    const r = await fetch('/api/staff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? 'Could not create staff account.');
    setOk(`Account created. Share the email and password with ${f.full_name}.`); setF({ full_name: '', email: '', password: '', role: 'waiter' }); load();
  }
  const update = async (s: S, patch: Partial<S>) => { const { error } = await sb.from('staff').update(patch).eq('id', s.id); if (error) setErr(error.message); else load(); };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold">Staff</h1>
      <form onSubmit={create} className="card grid gap-3 sm:grid-cols-5" noValidate>
        <input className="input" placeholder="Full name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} aria-label="Full name" />
        <input className="input" type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-label="Email" />
        <input className="input" type="password" placeholder="Password (8+)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" aria-label="Password" />
        <select className="input capitalize" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} aria-label="Role">{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
        <button className="btn-primary" disabled={busy}><UserPlus size={16} />{busy ? 'Creating…' : 'Create'}</button>
        {err && <p role="alert" className="text-sm text-red-300 sm:col-span-5">{err}</p>}{ok && <p role="status" className="text-sm text-emerald-300 sm:col-span-5">{ok}</p>}
      </form>

      <div className="card overflow-x-auto p-0">{rows.length === 0 ? <p className="p-5 text-slate-400">No staff accounts yet.</p> : (
        <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-400"><tr>{['Name', 'Role', 'Status', ''].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-white/5">{rows.map((s) => (
            <tr key={s.id}><td className="px-4 py-3">{s.full_name ?? '—'}</td>
              <td className="px-4 py-3"><select value={s.role} onChange={(e) => update(s, { role: e.target.value as any })} className="input w-32 py-1.5 capitalize" aria-label={`Role for ${s.full_name}`}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
              <td className="px-4 py-3"><span className={cn('badge', s.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300')}>{s.active ? 'Active' : 'Disabled'}</span></td>
              <td className="px-4 py-3 text-right"><button onClick={() => update(s, { active: !s.active })} className={s.active ? 'btn-danger px-3 py-1.5' : 'btn-ghost px-3 py-1.5'}>{s.active ? 'Disable' : 'Enable'}</button></td></tr>))}</tbody></table>)}</div>

      <div className="card"><h2 className="mb-2 font-semibold">Recent activity</h2>{acts.length === 0 ? <p className="text-sm text-slate-400">No activity yet.</p> : <ul className="divide-y divide-white/10 text-sm">{acts.map((a) => <li key={a.id} className="flex justify-between py-2"><span>{rows.find((r) => r.user_id === a.user_id)?.full_name ?? 'Owner/Manager'} · {String(a.action).replace('_', ' ')}{a.detail?.status ? ` → ${a.detail.status}` : ''}</span><span className="text-slate-500">{new Date(a.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></li>)}</ul>}</div>
    </div>
  );
}
