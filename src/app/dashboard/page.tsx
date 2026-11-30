'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useDash } from '@/components/DashShell';
import { inr } from '@/lib/utils';

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const METHOD: Record<string, string> = { online: 'Online', cash_table: 'Cash at table', cash_counter: 'Cash at counter' };

export default function Overview() {
  const { rid } = useDash();
  const [today, setToday] = useState<any>(null);
  const [all, setAll] = useState<any>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    const sb = createClient();
    const t0 = startOfToday(); const t1 = new Date(t0.getTime() + 86400000);
    Promise.all([
      sb.rpc('report_summary', { p_rid: rid, p_from: t0.toISOString(), p_to: t1.toISOString() }),
      sb.rpc('report_summary', { p_rid: rid, p_from: '2000-01-01T00:00:00Z', p_to: '2100-01-01T00:00:00Z' }),
    ]).then(([a, b]) => { if (a.error || b.error) setErr((a.error ?? b.error)!.message); else { setToday(a.data); setAll(b.data); } });
  }, [rid]);

  if (err) return <p role="alert" className="text-red-300">{err}</p>;
  if (!today) return <p className="text-slate-400">Loading…</p>;
  const t = today.totals;
  const stats = [['Today’s orders', t.orders], ['Today’s sales', inr(t.sales)], ['Total revenue', inr(all.totals.sales)], ['Pending orders', t.pending], ['Completed', t.completed], ['Cancelled', t.cancelled], ['Avg order value', inr(t.avg_order)]];

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold">Overview</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.map(([l, v]) => <div key={l as string} className="card"><p className="text-xs uppercase tracking-wide text-slate-400">{l}</p><p className="mt-1 text-2xl font-bold">{v}</p></div>)}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card"><h2 className="mb-3 font-semibold">Bestselling items (all time)</h2>
          {all.by_item.length === 0 ? <p className="text-sm text-slate-400">No sales yet.</p> : <ul className="divide-y divide-white/10 text-sm">{all.by_item.slice(0, 6).map((i: any) => <li key={i.name} className="flex justify-between py-2"><span>{i.name}</span><span className="text-slate-400">{i.qty} sold · {inr(i.sales)}</span></li>)}</ul>}</div>
        <div className="card"><h2 className="mb-3 font-semibold">Payment breakdown (today)</h2>
          {today.by_method.length === 0 ? <p className="text-sm text-slate-400">No payments collected today.</p> : <ul className="divide-y divide-white/10 text-sm">{today.by_method.map((m: any) => <li key={m.method} className="flex justify-between py-2"><span>{METHOD[m.method]}</span><span className="text-slate-400">{m.payments} · {inr(m.amount)}</span></li>)}</ul>}</div>
      </div>
    </div>
  );
}
