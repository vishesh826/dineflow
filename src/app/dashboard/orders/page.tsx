'use client';
import { useCallback, useEffect, useState } from 'react';
import { Search, Printer, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useDash } from '@/components/DashShell';
import { ORDER_SELECT, setStatus, subscribeRestaurant, type OrderRow } from '@/lib/orders';
import { inr, cn, STATUS_COLOR, STATUS_LABEL } from '@/lib/utils';

const METHOD: Record<string, string> = { online: 'Online', cash_table: 'Cash at table', cash_counter: 'Cash at counter' };

export default function Orders() {
  const { rid, restaurantName } = useDash();
  const sb = createClient();
  const [rows, setRows] = useState<OrderRow[]>([]);
  const [tables, setTables] = useState<{ id: string; number: string }[]>([]);
  const [f, setF] = useState({ q: '', table: '', status: '', from: '', to: '' });
  const [sel, setSel] = useState<OrderRow | null>(null);
  const [print, setPrint] = useState<'ticket' | 'bill' | null>(null);
  const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    let q = sb.from('orders').select(ORDER_SELECT).eq('restaurant_id', rid).order('created_at', { ascending: false }).limit(200);
    if (f.q.trim()) { const n = Number(f.q.replace('#', '')); if (Number.isInteger(n)) q = q.eq('order_no', n); }
    if (f.table) q = q.eq('table_id', f.table);
    if (f.status) q = q.eq('status', f.status);
    if (f.from) q = q.gte('created_at', new Date(f.from).toISOString());
    if (f.to) q = q.lt('created_at', new Date(new Date(f.to).getTime() + 86400000).toISOString());
    const { data, error } = await q;
    if (error) setErr(error.message); else { setRows((data ?? []) as unknown as OrderRow[]); setErr(''); }
    setLoading(false);
  }, [rid, f]); // eslint-disable-line

  useEffect(() => { sb.from('restaurant_tables').select('id,number').eq('restaurant_id', rid).then(({ data }) => setTables(data ?? [])); }, [rid]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!rid) return; return subscribeRestaurant(rid!, 'orders-admin', ['orders', 'payments'], () => load()); }, [rid, load]);

  async function cancel(o: OrderRow) {
    const r = prompt(`Reason for cancelling order #${o.order_no}? (shown to the customer)`)?.trim();
    if (!r) return;
    try { await setStatus(o.id, 'cancelled', r); setSel(null); load(); } catch (e: any) { setErr(e.message); }
  }
  const doPrint = (k: 'ticket' | 'bill') => { setPrint(k); setTimeout(() => window.print(), 100); };
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));

  return (
    <div className="space-y-4">
      <h1 className="no-print font-display text-3xl font-bold">Orders</h1>
      <div className="no-print grid gap-2 sm:grid-cols-5">
        <div className="relative"><Search size={14} className="absolute left-3 top-3.5 text-slate-500" /><input value={f.q} onChange={(e) => set('q', e.target.value)} placeholder="Order #" className="input pl-8" aria-label="Search by order number" /></div>
        <select value={f.table} onChange={(e) => set('table', e.target.value)} className="input" aria-label="Filter by table"><option value="">All tables</option>{tables.sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })).map((t) => <option key={t.id} value={t.id}>Table {t.number}</option>)}</select>
        <select value={f.status} onChange={(e) => set('status', e.target.value)} className="input" aria-label="Filter by status"><option value="">All statuses</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} className="input" aria-label="From date" />
        <input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} className="input" aria-label="To date" />
      </div>
      {err && <p role="alert" className="no-print text-sm text-red-300">{err}</p>}

      <div className="no-print card overflow-x-auto p-0">
        {loading ? <p className="p-5 text-slate-400">Loading…</p> : rows.length === 0 ? <p className="p-5 text-slate-400">No orders match these filters.</p> : (
          <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-400"><tr>{['Order', 'Table', 'Time', 'Total', 'Payment', 'Status'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-white/5">{rows.map((o) => { const p = o.payments[0]; return (
              <tr key={o.id} onClick={() => setSel(o)} className="cursor-pointer hover:bg-white/5"><td className="px-4 py-3 font-semibold">#{o.order_no}</td><td className="px-4 py-3">{o.restaurant_tables?.number}</td><td className="px-4 py-3 text-slate-400">{new Date(o.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td className="px-4 py-3">{inr(o.total)}</td>
                <td className="px-4 py-3 text-xs">{p ? `${METHOD[p.method]} · ${p.status}` : '—'}</td><td className="px-4 py-3"><span className={cn('badge', STATUS_COLOR[o.status])}>{STATUS_LABEL[o.status]}</span></td></tr>); })}</tbody></table>)}
      </div>

      {sel && (
        <div className="no-print fixed inset-0 z-50 flex justify-end bg-black/60" onClick={() => setSel(null)}>
          <aside className="h-full w-full max-w-md overflow-y-auto border-l border-white/10 bg-navy-900 p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="font-display text-xl font-bold">Order #{sel.order_no}</h2><button onClick={() => setSel(null)} aria-label="Close" className="rounded-full p-2 hover:bg-white/10"><X size={18} /></button></div>
            <p className="mt-1 text-sm text-slate-400">Table {sel.restaurant_tables?.number} · {new Date(sel.created_at).toLocaleString('en-IN')}</p>
            <span className={cn('badge mt-2', STATUS_COLOR[sel.status])}>{STATUS_LABEL[sel.status]}</span>
            {sel.cancel_reason && <p className="mt-2 text-sm text-red-300">Reason: {sel.cancel_reason}</p>}
            <ul className="mt-4 divide-y divide-white/10 text-sm">{sel.order_items.map((i) => <li key={i.id} className="flex justify-between py-2"><span>{i.qty}× {i.name}{i.variant_name ? ` (${i.variant_name})` : ''}{i.addons?.length > 0 && <span className="block text-xs text-slate-400">+ {i.addons.map((a) => a.name).join(', ')}</span>}{i.note && <span className="block text-xs italic text-amber-300">“{i.note}”</span>}</span><span>{inr(i.line_total)}</span></li>)}</ul>
            {sel.notes && <p className="mt-2 text-sm text-amber-200">Note: {sel.notes}</p>}
            <p className="mt-3 flex justify-between border-t border-white/10 pt-3 font-bold"><span>Total</span><span>{inr(sel.total)}</span></p>
            <h3 className="mt-4 text-xs font-semibold uppercase text-slate-400">Payments</h3>
            {sel.payments.map((p) => <p key={p.id} className="text-sm">{METHOD[p.method]} · {inr(p.amount)} · <span className={p.status === 'paid' ? 'text-emerald-300' : 'text-amber-300'}>{p.status}</span>{p.paid_at && ` · ${new Date(p.paid_at).toLocaleString('en-IN')}`}</p>)}
            <div className="mt-5 flex flex-wrap gap-2"><button onClick={() => doPrint('ticket')} className="btn-ghost"><Printer size={15} />Kitchen ticket</button><button onClick={() => doPrint('bill')} className="btn-ghost"><Printer size={15} />Bill</button>
              {!['completed', 'cancelled', 'rejected'].includes(sel.status) && <button onClick={() => cancel(sel)} className="btn-danger">Cancel order</button>}</div>
          </aside>
        </div>
      )}

      {sel && print && (
        <div className="print-only" style={{ fontFamily: 'monospace', width: 300, color: '#000' }}>
          <p style={{ textAlign: 'center', fontWeight: 800, fontSize: 18 }}>{restaurantName}</p>
          <p style={{ textAlign: 'center' }}>{print === 'ticket' ? 'KITCHEN TICKET' : 'BILL'}</p>
          <p>Order #{sel.order_no} · Table {sel.restaurant_tables?.number}</p><p>{new Date(sel.created_at).toLocaleString('en-IN')}</p><hr />
          {sel.order_items.map((i) => <p key={i.id}>{i.qty} × {i.name}{i.variant_name ? ` (${i.variant_name})` : ''}{print === 'bill' ? `  ${inr(i.line_total)}` : ''}{i.addons?.length ? ` + ${i.addons.map((a) => a.name).join(', ')}` : ''}{print === 'ticket' && i.note ? ` — ${i.note}` : ''}</p>)}
          {sel.notes && <p>Note: {sel.notes}</p>}
          {print === 'bill' && <><hr /><p>Total: <b>{inr(sel.total)}</b></p></>}
        </div>
      )}
    </div>
  );
}
