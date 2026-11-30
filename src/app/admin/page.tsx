'use client';
import { useCallback, useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useStaff, signOut } from '@/lib/useStaff';
import { cn, inr } from '@/lib/utils';

const TABS = ['Overview', 'Restaurants', 'Plans', 'Payments', 'Platform settings'] as const;
type Plan = { id: string; name: string; monthly_price: number; yearly_price: number; trial_days: number; max_tables: number | null; max_staff: number | null; max_orders_per_month: number | null; features: string[]; is_trial: boolean; active: boolean; sort_order: number };

export default function Admin() {
  const ctx = useStaff();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  if (ctx.loading) return <main className="grid min-h-screen place-items-center text-slate-400">Loading…</main>;
  if (!ctx.isSuperAdmin) return <main className="grid min-h-screen place-items-center p-6"><div className="card text-center">This area is for DineFlow platform administrators.</div></main>;
  return (
    <main className="mx-auto min-h-screen max-w-6xl p-4 md:p-8">
      <header className="mb-6 flex items-center justify-between"><h1 className="font-display text-3xl font-bold">DineFlow <span className="text-brand-500">Super Admin</span></h1><button onClick={signOut} className="btn-ghost"><LogOut size={16} />Log out</button></header>
      <nav className="mb-6 flex gap-2 overflow-x-auto">{TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={cn('shrink-0 rounded-full border px-4 py-1.5 text-sm', tab === t ? 'border-brand-500 bg-brand-500 font-semibold text-navy-950' : 'border-white/15')}>{t}</button>)}</nav>
      {tab === 'Overview' && <OverviewTab />}{tab === 'Restaurants' && <RestaurantsTab />}{tab === 'Plans' && <PlansTab />}{tab === 'Payments' && <PaymentsTab />}{tab === 'Platform settings' && <SettingsTab />}
    </main>
  );
}

function OverviewTab() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { createClient().rpc('admin_overview').then(({ data, error }) => error ? setErr(error.message) : setD(data)); }, []);
  if (err) return <p role="alert" className="text-red-300">{err}</p>; if (!d) return <p className="text-slate-400">Loading…</p>;
  const stats = [['Registered restaurants', d.restaurants], ['Active', d.active], ['Inactive / suspended', d.inactive], ['Total orders', d.orders], ['Staff accounts', d.staff], ['Monthly recurring revenue', inr(d.mrr)]];
  return (<div className="space-y-4"><div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{stats.map(([l, v]) => <div key={l as string} className="card"><p className="text-xs uppercase text-slate-400">{l}</p><p className="mt-1 text-2xl font-bold">{v}</p></div>)}</div>
    <div className="card"><h2 className="mb-2 font-semibold">Subscriptions expiring in 7 days</h2>{d.expiring.length === 0 ? <p className="text-sm text-slate-400">None.</p> : <ul className="divide-y divide-white/10 text-sm">{d.expiring.map((e: any) => <li key={e.name + e.current_period_end} className="flex justify-between py-2"><span>{e.name} <span className="text-slate-500">({e.status})</span></span><span>{new Date(e.current_period_end).toLocaleDateString('en-IN')}</span></li>)}</ul>}</div></div>);
}

function RestaurantsTab() {
  const sb = createClient();
  const [rows, setRows] = useState<any[]>([]); const [plans, setPlans] = useState<Plan[]>([]); const [q, setQ] = useState(''); const [sel, setSel] = useState<any>(null); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const [r, p] = await Promise.all([sb.from('restaurants').select('*, subscriptions(id,plan_id,status,billing_cycle,current_period_end,subscription_plans(name))').order('created_at', { ascending: false }), sb.from('subscription_plans').select('*').order('sort_order')]);
    if (r.error) setErr(r.error.message); setRows(r.data ?? []); setPlans((p.data ?? []) as Plan[]);
  }, []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  const setStatus = async (id: string, status: string) => { const { error } = await sb.rpc('admin_set_restaurant_status', { p_id: id, p_status: status }); if (error) setErr(error.message); else load(); };
  const shown = rows.filter((r) => (r.name + r.slug).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-3"><input className="input max-w-sm" placeholder="Search restaurants" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search restaurants" />{err && <p role="alert" className="text-red-300">{err}</p>}
      <div className="card overflow-x-auto p-0">{shown.length === 0 ? <p className="p-5 text-slate-400">No restaurants found.</p> : <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-400"><tr>{['Restaurant', 'Plan', 'Subscription', 'Ends', 'Account', ''].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-white/5">{shown.map((r) => { const s = r.subscriptions?.[0]; return (
          <tr key={r.id}><td className="px-4 py-3"><p className="font-semibold">{r.name}</p><p className="text-xs text-slate-500">/r/{r.slug}</p></td><td className="px-4 py-3">{s?.subscription_plans?.name ?? '—'}</td><td className="px-4 py-3 capitalize">{s?.status ?? '—'}</td><td className="px-4 py-3">{s ? new Date(s.current_period_end).toLocaleDateString('en-IN') : '—'}</td>
            <td className="px-4 py-3"><span className={cn('badge', r.status === 'active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300')}>{r.status}</span></td>
            <td className="space-x-2 px-4 py-3 text-right"><button className="btn-ghost px-3 py-1.5" onClick={() => setSel(r)}>Subscription</button>
              {r.status === 'active' ? <button className="btn-danger px-3 py-1.5" onClick={() => confirm(`Suspend ${r.name}? Customers will not be able to order.`) && setStatus(r.id, 'suspended')}>Suspend</button> : <button className="btn-ghost px-3 py-1.5" onClick={() => setStatus(r.id, 'active')}>Activate</button>}</td></tr>); })}</tbody></table>}</div>
      {sel && <RenewModal r={sel} plans={plans} onClose={() => setSel(null)} onDone={() => { setSel(null); load(); }} />}
    </div>
  );
}

function RenewModal({ r, plans, onClose, onDone }: { r: any; plans: Plan[]; onClose: () => void; onDone: () => void }) {
  const s = r.subscriptions?.[0];
  const [plan, setPlan] = useState(s?.plan_id ?? plans.find((p) => !p.is_trial)?.id ?? ''); const [cycle, setCycle] = useState(s?.billing_cycle ?? 'monthly');
  const p = plans.find((x) => x.id === plan); const [amount, setAmount] = useState(''); const [ref, setRef] = useState(''); const [err, setErr] = useState('');
  const suggested = p ? (cycle === 'yearly' ? p.yearly_price : p.monthly_price) : 0;
  async function go() {
    setErr(''); const amt = amount === '' ? Number(suggested) : Number(amount);
    if (!s) return setErr('This restaurant has no subscription record.'); if (!(amt >= 0)) return setErr('Enter a valid amount.');
    const { error } = await createClient().rpc('admin_renew_subscription', { p_sub: s.id, p_plan: plan, p_cycle: cycle, p_amount: amt, p_ref: ref || null });
    if (error) setErr(error.message); else onDone();
  }
  return (<div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true"><div className="card w-full max-w-md space-y-3"><h2 className="font-display text-xl font-bold">{r.name}: change plan / renew</h2>
    <select className="input" value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan">{plans.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
    <select className="input" value={cycle} onChange={(e) => setCycle(e.target.value)} aria-label="Billing cycle"><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select>
    <div><label className="label">Amount received (₹) — default {inr(suggested)}</label><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={String(suggested)} /></div>
    <input className="input" placeholder="Payment reference (optional)" value={ref} onChange={(e) => setRef(e.target.value)} />
    {err && <p role="alert" className="text-sm text-red-300">{err}</p>}<p className="text-xs text-slate-400">Extends the subscription by one {cycle === 'yearly' ? 'year' : 'month'} and records the payment.</p>
    <div className="flex gap-2"><button className="btn-primary flex-1" onClick={go}>Record & renew</button><button className="btn-ghost" onClick={onClose}>Cancel</button></div></div></div>);
}

function PlansTab() {
  const sb = createClient(); const [plans, setPlans] = useState<Plan[]>([]); const [edit, setEdit] = useState<any>(null); const [err, setErr] = useState('');
  const load = useCallback(async () => { const { data } = await sb.from('subscription_plans').select('*').order('sort_order'); setPlans((data ?? []) as Plan[]); }, []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  async function save() {
    setErr(''); const e = edit; const n = (v: any) => (v === '' || v === null ? null : Number(v));
    if (!e.name?.trim()) return setErr('Plan name is required.'); if (!(Number(e.monthly_price) >= 0) || !(Number(e.yearly_price) >= 0)) return setErr('Prices must be 0 or more.');
    const row = { name: e.name.trim(), monthly_price: Number(e.monthly_price), yearly_price: Number(e.yearly_price), trial_days: Number(e.trial_days || 0), max_tables: n(e.max_tables), max_staff: n(e.max_staff), max_orders_per_month: n(e.max_orders_per_month), is_trial: !!e.is_trial, active: e.active !== false, sort_order: Number(e.sort_order || 0), features: String(e.featuresText ?? '').split('\n').map((x: string) => x.trim()).filter(Boolean) };
    const { error } = e.id ? await sb.from('subscription_plans').update(row).eq('id', e.id) : await sb.from('subscription_plans').insert(row);
    if (error) return setErr(error.message); setEdit(null); load();
  }
  const fld = (l: string, k: string, extra: any = {}) => <div><label className="label">{l}</label><input className="input" value={edit[k] ?? ''} onChange={(ev) => setEdit({ ...edit, [k]: ev.target.value })} {...extra} /></div>;
  return (<div className="space-y-4"><button className="btn-primary" onClick={() => setEdit({ active: true, monthly_price: 0, yearly_price: 0, trial_days: 0, sort_order: plans.length, featuresText: '' })}>New plan</button>
    <div className="grid gap-3 md:grid-cols-2">{plans.map((p) => <div key={p.id} className={cn('card', !p.active && 'opacity-50')}><div className="flex justify-between"><h3 className="font-semibold">{p.name}{p.is_trial && <span className="badge ml-2 bg-sky-500/20 text-sky-300">Trial</span>}</h3><button className="text-sm text-brand-400" onClick={() => setEdit({ ...p, featuresText: (p.features ?? []).join('\n') })}>Edit</button></div>
      <p className="mt-1 text-sm text-slate-300">{inr(p.monthly_price)}/mo · {inr(p.yearly_price)}/yr · {p.trial_days} trial days</p><p className="text-xs text-slate-400">Tables: {p.max_tables ?? '∞'} · Staff: {p.max_staff ?? '∞'} · Orders/mo: {p.max_orders_per_month ?? '∞'}</p></div>)}</div>
    {edit && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4" role="dialog" aria-modal="true"><div className="card w-full max-w-lg space-y-3"><h2 className="font-display text-xl font-bold">{edit.id ? 'Edit plan' : 'New plan'}</h2>
      {fld('Name', 'name')}<div className="grid grid-cols-3 gap-3">{fld('Monthly ₹', 'monthly_price', { inputMode: 'decimal' })}{fld('Yearly ₹', 'yearly_price', { inputMode: 'decimal' })}{fld('Trial days', 'trial_days', { inputMode: 'numeric' })}</div>
      <div className="grid grid-cols-3 gap-3">{fld('Max tables', 'max_tables', { placeholder: 'unlimited' })}{fld('Max staff', 'max_staff', { placeholder: 'unlimited' })}{fld('Orders / month', 'max_orders_per_month', { placeholder: 'unlimited' })}</div>
      <div><label className="label">Features (one per line)</label><textarea rows={4} className="input" value={edit.featuresText ?? ''} onChange={(e) => setEdit({ ...edit, featuresText: e.target.value })} /></div>
      <div className="flex gap-4 text-sm"><label className="flex gap-2"><input type="checkbox" className="accent-orange-500" checked={!!edit.is_trial} onChange={(e) => setEdit({ ...edit, is_trial: e.target.checked })} />Used as signup trial</label><label className="flex gap-2"><input type="checkbox" className="accent-orange-500" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Active</label></div>
      {err && <p role="alert" className="text-sm text-red-300">{err}</p>}<div className="flex gap-2"><button className="btn-primary flex-1" onClick={save}>Save plan</button><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button></div></div></div>}</div>);
}

function PaymentsTab() {
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState('');
  useEffect(() => { createClient().from('subscription_payments').select('*, restaurants(name), subscription_plans(name)').order('created_at', { ascending: false }).limit(200).then(({ data, error }) => error ? setErr(error.message) : setRows(data ?? [])); }, []);
  return (<div className="card overflow-x-auto p-0">{err ? <p className="p-5 text-red-300">{err}</p> : rows.length === 0 ? <p className="p-5 text-slate-400">No subscription payments recorded yet.</p> : <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-400"><tr>{['Date', 'Restaurant', 'Plan', 'Cycle', 'Amount', 'Reference'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-white/5">{rows.map((p) => <tr key={p.id}><td className="px-4 py-3">{new Date(p.created_at).toLocaleDateString('en-IN')}</td><td className="px-4 py-3">{p.restaurants?.name}</td><td className="px-4 py-3">{p.subscription_plans?.name}</td><td className="px-4 py-3 capitalize">{p.billing_cycle}</td><td className="px-4 py-3">{inr(p.amount)}</td><td className="px-4 py-3 text-slate-400">{p.reference ?? '—'}</td></tr>)}</tbody></table>}</div>);
}

function SettingsTab() {
  const sb = createClient(); const [v, setV] = useState<Record<string, any>>({}); const [msg, setMsg] = useState('');
  useEffect(() => { sb.from('platform_settings').select('key,value').then(({ data }) => setV(Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value])))); }, []); // eslint-disable-line
  const contact = v.contact ?? {}; const tests: any[] = Array.isArray(v.testimonials) ? v.testimonials : [];
  async function save() {
    const rows = ['platform_name', 'contact', 'terms', 'privacy', 'testimonials', 'subscription'].filter((k) => v[k] !== undefined).map((k) => ({ key: k, value: v[k], updated_at: new Date().toISOString() }));
    const { error } = await sb.from('platform_settings').upsert(rows); setMsg(error ? error.message : 'Saved.');
  }
  return (<div className="max-w-3xl space-y-4">
    <div className="card space-y-3"><h2 className="font-semibold">Platform</h2><div><label className="label">Platform name</label><input className="input" value={v.platform_name ?? ''} onChange={(e) => setV({ ...v, platform_name: e.target.value })} /></div>
      <div className="grid gap-3 sm:grid-cols-2"><div><label className="label">Contact email</label><input className="input" value={contact.email ?? ''} onChange={(e) => setV({ ...v, contact: { ...contact, email: e.target.value } })} /></div><div><label className="label">Contact phone</label><input className="input" value={contact.phone ?? ''} onChange={(e) => setV({ ...v, contact: { ...contact, phone: e.target.value } })} /></div></div></div>
    <div className="card space-y-3"><h2 className="font-semibold">Legal pages</h2><div><label className="label">Terms & conditions</label><textarea rows={6} className="input" value={typeof v.terms === 'string' ? v.terms : ''} onChange={(e) => setV({ ...v, terms: e.target.value })} /></div><div><label className="label">Privacy policy</label><textarea rows={6} className="input" value={typeof v.privacy === 'string' ? v.privacy : ''} onChange={(e) => setV({ ...v, privacy: e.target.value })} /></div></div>
    <div className="card space-y-3"><div className="flex justify-between"><h2 className="font-semibold">Testimonials (real customers only)</h2><button className="text-sm text-brand-400" onClick={() => setV({ ...v, testimonials: [...tests, { name: '', role: '', quote: '' }] })}>+ Add</button></div>
      {tests.length === 0 && <p className="text-sm text-slate-400">None. The landing page hides this section until you add one.</p>}
      {tests.map((t, i) => <div key={i} className="space-y-2 rounded-xl bg-navy-900 p-3"><div className="grid grid-cols-2 gap-2"><input className="input" placeholder="Name" value={t.name} onChange={(e) => setV({ ...v, testimonials: tests.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /><input className="input" placeholder="Role / restaurant" value={t.role} onChange={(e) => setV({ ...v, testimonials: tests.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })} /></div><textarea className="input" rows={2} placeholder="Quote" value={t.quote} onChange={(e) => setV({ ...v, testimonials: tests.map((x, j) => (j === i ? { ...x, quote: e.target.value } : x)) })} /><button className="text-xs text-red-300" onClick={() => setV({ ...v, testimonials: tests.filter((_, j) => j !== i) })}>Remove</button></div>)}</div>
    <p className="card text-sm text-slate-400">Payment gateway credentials are server environment variables (<code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, <code>RAZORPAY_WEBHOOK_SECRET</code>), never stored in the browser or database.</p>
    {msg && <p role="status" className={msg === 'Saved.' ? 'text-emerald-300' : 'text-red-300'}>{msg}</p>}<button className="btn-primary" onClick={save}>Save platform settings</button></div>);
}
