'use client';
import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useDash } from '@/components/DashShell';
import { downloadCSV, inr } from '@/lib/utils';

const sod = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const PRESETS: Record<string, () => [Date, Date]> = {
  Daily: () => [sod(), new Date(sod().getTime() + 864e5)],
  Weekly: () => [new Date(sod().getTime() - 6 * 864e5), new Date(sod().getTime() + 864e5)],
  Monthly: () => [new Date(sod().getFullYear(), sod().getMonth(), 1), new Date(sod().getFullYear(), sod().getMonth() + 1, 1)],
  Yearly: () => [new Date(sod().getFullYear(), 0, 1), new Date(sod().getFullYear() + 1, 0, 1)],
};
const METHOD: Record<string, string> = { online: 'Online', cash_table: 'Cash at table', cash_counter: 'Cash at counter' };

export default function Reports() {
  const { rid, restaurantName } = useDash();
  const [preset, setPreset] = useState('Daily');
  const [d, setD] = useState<any>(null);
  const [staff, setStaff] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');

  useEffect(() => {
    const sb = createClient(); const [a, b] = PRESETS[preset]();
    setD(null);
    sb.rpc('report_summary', { p_rid: rid, p_from: a.toISOString(), p_to: b.toISOString() }).then(({ data, error }) => error ? setErr(error.message) : (setErr(''), setD(data)));
    sb.from('staff').select('user_id,full_name').eq('restaurant_id', rid).then(({ data }) => setStaff(Object.fromEntries((data ?? []).map((s: any) => [s.user_id, s.full_name ?? 'Owner']))));
  }, [rid, preset]);

  const Tbl = ({ title, cols, rows, file }: { title: string; cols: [string, string, ((v: any) => string)?][]; rows: any[]; file: string }) => (
    <section className="card"><div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">{title}</h2>
      {rows.length > 0 && <button className="no-print btn-ghost px-3 py-1.5" onClick={() => downloadCSV(`${file}-${preset.toLowerCase()}.csv`, rows.map((r) => Object.fromEntries(cols.map(([l, k, f]) => [l, f ? f(r[k]) : r[k]]))))}><Download size={14} />CSV</button>}</div>
      {rows.length === 0 ? <p className="text-sm text-slate-400">No data for this period.</p> : <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-400"><tr>{cols.map(([l]) => <th key={l} className="py-2">{l}</th>)}</tr></thead><tbody className="divide-y divide-white/5">{rows.map((r, i) => <tr key={i}>{cols.map(([l, k, f]) => <td key={l} className="py-2">{f ? f(r[k]) : r[k]}</td>)}</tr>)}</tbody></table>}</section>
  );

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2"><h1 className="font-display text-3xl font-bold">Reports</h1>
        <div className="flex gap-2">{Object.keys(PRESETS).map((p) => <button key={p} onClick={() => setPreset(p)} className={p === preset ? 'btn-primary px-3 py-1.5' : 'btn-ghost px-3 py-1.5'}>{p}</button>)}<button onClick={() => window.print()} className="btn-ghost px-3 py-1.5"><Printer size={14} />PDF</button></div></div>
      <p className="print-only" style={{ fontWeight: 700 }}>{restaurantName} · {preset} report</p>
      {err && <p role="alert" className="text-red-300">{err}</p>}
      {!d ? !err && <p className="text-slate-400">Loading…</p> : (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{[['Orders', d.totals.orders], ['Sales', inr(d.totals.sales)], ['Avg order', inr(d.totals.avg_order)], ['Completed', d.totals.completed], ['Cancelled', d.totals.cancelled]].map(([l, v]) => <div key={l as string} className="card"><p className="text-xs uppercase text-slate-400">{l}</p><p className="mt-1 text-xl font-bold">{v}</p></div>)}</div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Tbl title="Sales by day" file="sales-by-day" rows={d.by_day} cols={[['Date', 'day'], ['Orders', 'orders'], ['Sales', 'sales', inr]]} />
          <Tbl title="Item-wise sales" file="items" rows={d.by_item} cols={[['Item', 'name'], ['Qty', 'qty'], ['Sales', 'sales', inr]]} />
          <Tbl title="Category-wise sales" file="categories" rows={d.by_category} cols={[['Category', 'category'], ['Sales', 'sales', inr]]} />
          <Tbl title="Payment methods" file="payments" rows={d.by_method} cols={[['Method', 'method', (v) => METHOD[v]], ['Payments', 'payments'], ['Amount', 'amount', inr]]} />
          <Tbl title="Peak ordering hours" file="peak-hours" rows={d.by_hour} cols={[['Hour', 'hour', (v) => `${String(v).padStart(2, '0')}:00`], ['Orders', 'orders']]} />
          <Tbl title="Staff performance (cash collected)" file="staff" rows={d.by_staff} cols={[['Staff', 'collected_by', (v) => staff[v] ?? 'Unknown'], ['Collections', 'collections'], ['Amount', 'amount', inr]]} />
        </div>
        <p className="text-sm text-slate-400">Cancelled / rejected orders in this period: {d.totals.cancelled}</p>
      </>)}
    </div>
  );
}
