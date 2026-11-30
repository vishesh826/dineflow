'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useDash } from '@/components/DashShell';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export default function SettingsPage() {
  const { rid, slug } = useDash();
  const sb = createClient();
  const [r, setR] = useState<any>(null);
  const [s, setS] = useState<any>(null);
  const [cfg, setCfg] = useState<{ razorpay: boolean; razorpayMode: string | null } | null>(null);
  const [logo, setLogo] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ t: 'ok' | 'err'; m: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([sb.from('restaurants').select('*').eq('id', rid).single(), sb.from('restaurant_settings').select('*').eq('restaurant_id', rid).single(), fetch('/api/config-status').then((x) => x.json())])
      .then(([a, b, c]) => { setR(a.data); setS(b.data); setCfg(c); });
  }, [rid]); // eslint-disable-line

  if (!r || !s) return <p className="text-slate-400">Loading…</p>;
  const hours = r.opening_hours ?? {};
  const setHour = (d: string, k: string, v: any) => setR({ ...r, opening_hours: { ...hours, [d]: { open: '09:00', close: '23:00', closed: false, ...hours[d], [k]: v } } });

  async function save() {
    setMsg(null);
    const nums = { tax: Number(s.tax_percent), svc: Number(s.service_charge_percent), pack: Number(s.packaging_charge) };
    if (r.name.trim().length < 2) return setMsg({ t: 'err', m: 'Restaurant name is required.' });
    if (!(nums.tax >= 0 && nums.tax <= 40)) return setMsg({ t: 'err', m: 'Tax must be between 0 and 40%.' });
    if (!(nums.svc >= 0 && nums.svc <= 30)) return setMsg({ t: 'err', m: 'Service charge must be between 0 and 30%.' });
    if (!(nums.pack >= 0)) return setMsg({ t: 'err', m: 'Packaging charge must be 0 or more.' });
    if (r.gst_number && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/i.test(r.gst_number)) return setMsg({ t: 'err', m: 'GSTIN format looks invalid.' });
    if (s.upi_id && !/^[\w.-]{2,}@[\w]{2,}$/.test(s.upi_id)) return setMsg({ t: 'err', m: 'UPI ID looks invalid (e.g. name@bank).' });
    if (logo && (!logo.type.startsWith('image/') || logo.size > 2 * 1024 * 1024)) return setMsg({ t: 'err', m: 'Logo must be an image under 2 MB.' });
    setBusy(true);
    let logo_url = r.logo_url;
    if (logo) {
      const path = `${rid}/logo-${Date.now()}`;
      const up = await sb.storage.from('logos').upload(path, logo, { upsert: true });
      if (up.error) { setBusy(false); return setMsg({ t: 'err', m: up.error.message }); }
      logo_url = sb.storage.from('logos').getPublicUrl(path).data.publicUrl;
    }
    const [a, b] = await Promise.all([
      sb.from('restaurants').update({ name: r.name.trim(), logo_url, address: r.address, phone: r.phone, gst_number: r.gst_number?.toUpperCase() || null, opening_hours: r.opening_hours ?? {} }).eq('id', rid),
      sb.from('restaurant_settings').update({ tax_percent: nums.tax, service_charge_percent: nums.svc, packaging_charge: nums.pack, upi_id: s.upi_id || null, online_payments_enabled: !!cfg?.razorpay && s.online_payments_enabled, partial_payments_enabled: s.partial_payments_enabled, refunds_enabled: s.refunds_enabled }).eq('restaurant_id', rid),
    ]);
    setBusy(false);
    const e = a.error ?? b.error; setMsg(e ? { t: 'err', m: e.message } : { t: 'ok', m: 'Settings saved.' });
  }
  const F = ({ l, k, o = r, so = setR, ...p }: any) => <div><label className="label">{l}</label><input className="input" value={o[k] ?? ''} onChange={(e) => so({ ...o, [k]: e.target.value })} {...p} /></div>;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="font-display text-3xl font-bold">Settings</h1>
      <section className="card space-y-3"><h2 className="font-semibold">Restaurant profile</h2>
        <div className="grid gap-3 sm:grid-cols-2"><F l="Name" k="name" /><F l="Phone" k="phone" /><F l="Address" k="address" /><F l="GSTIN" k="gst_number" maxLength={15} /></div>
        <div><label className="label">Logo</label>{r.logo_url && !logo && <img src={r.logo_url} alt="" className="mb-2 h-14 rounded-lg" />}<input type="file" accept="image/*" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} className="text-sm" /></div>
        <p className="text-xs text-slate-400">Ordering URL: <code>/r/{slug}</code></p></section>

      <section className="card space-y-2"><h2 className="font-semibold">Opening hours</h2>
        {DAYS.map((d) => { const h = { open: '09:00', close: '23:00', closed: false, ...hours[d] }; return (
          <div key={d} className="flex flex-wrap items-center gap-2 text-sm"><span className="w-10 uppercase text-slate-400">{d}</span><input type="time" className="input w-32" value={h.open} disabled={h.closed} onChange={(e) => setHour(d, 'open', e.target.value)} aria-label={`${d} opening`} /><span>to</span><input type="time" className="input w-32" value={h.close} disabled={h.closed} onChange={(e) => setHour(d, 'close', e.target.value)} aria-label={`${d} closing`} /><label className="flex items-center gap-1"><input type="checkbox" className="accent-orange-500" checked={h.closed} onChange={(e) => setHour(d, 'closed', e.target.checked)} />Closed</label></div>); })}</section>

      <section className="card space-y-3"><h2 className="font-semibold">Tax & charges (currency: INR)</h2>
        <div className="grid gap-3 sm:grid-cols-3"><F l="GST / tax %" k="tax_percent" o={s} so={setS} inputMode="decimal" /><F l="Service charge %" k="service_charge_percent" o={s} so={setS} inputMode="decimal" /><F l="Packaging (₹/order)" k="packaging_charge" o={s} so={setS} inputMode="decimal" /></div></section>

      <section className="card space-y-3"><h2 className="font-semibold">Payments</h2>
        <F l="UPI ID (for reference)" k="upi_id" o={s} so={setS} placeholder="name@bank" />
        <div className="rounded-xl bg-navy-900 p-3 text-sm">Payment gateway (Razorpay): {cfg?.razorpay ? <span className="text-emerald-300">Configured ({cfg.razorpayMode} mode)</span> : <span className="text-amber-300">Not configured. Add RAZORPAY_* keys to the server environment to enable online payments.</span>}</div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-orange-500" disabled={!cfg?.razorpay} checked={!!s.online_payments_enabled && !!cfg?.razorpay} onChange={(e) => setS({ ...s, online_payments_enabled: e.target.checked })} />Offer online payment to customers</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-orange-500" checked={s.partial_payments_enabled} onChange={(e) => setS({ ...s, partial_payments_enabled: e.target.checked })} />Allow partial payments (flag only; not yet used at checkout)</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-orange-500" checked={s.refunds_enabled} onChange={(e) => setS({ ...s, refunds_enabled: e.target.checked })} />Allow refunds (flag only; refund flow not yet built)</label></section>

      {msg && <p role="status" className={msg.t === 'ok' ? 'text-emerald-300' : 'text-red-300'}>{msg.m}</p>}
      <button onClick={save} disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save settings'}</button>
    </div>
  );
}
