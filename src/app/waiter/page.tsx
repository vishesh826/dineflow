'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Banknote, BellRing } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useStaff, signOut } from '@/lib/useStaff';
import { fetchOrders, setStatus, collectCash, subscribeRestaurant, type OrderRow } from '@/lib/orders';
import { beep, browserNotify, cn, inr } from '@/lib/utils';

type Tab = 'ready' | 'served' | 'payments';

export default function Waiter() {
  const ctx = useStaff();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [tab, setTab] = useState<Tab>('ready');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [alert, setAlert] = useState('');
  const first = useRef(true);

  const load = useCallback(async () => {
    if (!ctx.rid) return;
    try {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      setOrders((await fetchOrders(ctx.rid, { statuses: ['placed', 'accepted', 'preparing', 'almost_ready', 'ready', 'served'], since })).reverse());
      setErr('');
    } catch (e: any) { setErr(e.message); }
  }, [ctx.rid]);

  useEffect(() => {
    if (!ctx.rid) return;
    load();
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    const un = subscribeRestaurant(ctx.rid, 'waiter', ['orders', 'payments'], () => load());
    // Ready-order notifications are rows created by the database when the kitchen marks an order ready
    const sb = createClient();
    const ch = sb.channel(`notif-${ctx.rid}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `restaurant_id=eq.${ctx.rid}` }, (p: any) => {
      if (p.new.target_role !== 'waiter') return;
      setAlert(p.new.message); beep(); browserNotify('Order ready', p.new.message); setTimeout(() => setAlert(''), 8000);
    }).subscribe();
    const poll = setInterval(load, 30000);
    return () => { un(); sb.removeChannel(ch); clearInterval(poll); };
  }, [ctx.rid, load]);

  async function run(id: string, fn: () => Promise<void>) { setBusy(id); try { await fn(); await load(); } catch (e: any) { setErr(e.message); } finally { setBusy(null); } }

  if (ctx.loading) return <main className="grid min-h-screen place-items-center text-slate-400">Loading…</main>;
  if (!ctx.rid || !['owner', 'manager', 'waiter', 'cashier'].includes(ctx.role ?? '')) return <main className="grid min-h-screen place-items-center"><p className="card">You do not have access to the service dashboard.</p></main>;

  const pendingCash = (o: OrderRow) => o.payments.find((p) => p.status === 'pending' && p.method !== 'online');
  const paid = (o: OrderRow) => o.payments.some((p) => p.status === 'paid');
  // Waiters handle table cash; cashiers handle counter cash; owner/manager handle both
  const canCollect = (m: string) => ctx.role === 'owner' || ctx.role === 'manager' || (m === 'cash_table' ? ctx.role === 'waiter' : ctx.role === 'cashier');

  const ready = orders.filter((o) => o.status === 'ready');
  const inKitchen = orders.filter((o) => ['placed', 'accepted', 'preparing', 'almost_ready'].includes(o.status));
  const served = orders.filter((o) => o.status === 'served');
  const payments = orders.filter((o) => o.status !== 'cancelled' && pendingCash(o) && canCollect(pendingCash(o)!.method));
  const list = tab === 'ready' ? ready : tab === 'served' ? served : payments;

  const Items = ({ o }: { o: OrderRow }) => (
    <ul className="mt-2 text-sm text-slate-300">{o.order_items.map((i) => <li key={i.id}>{i.qty}× {i.name}{i.variant_name ? ` (${i.variant_name})` : ''}{i.addons?.length > 0 && <span className="text-xs text-slate-400"> + {i.addons.map((a) => a.name).join(', ')}</span>}</li>)}</ul>
  );

  return (
    <main className="mx-auto min-h-screen max-w-3xl p-4">
      <header className="mb-4 flex items-center justify-between"><div><h1 className="font-display text-2xl font-bold">{ctx.restaurantName}</h1><p className="text-sm capitalize text-slate-400">{ctx.role} dashboard</p></div><button onClick={signOut} className="btn-ghost" aria-label="Log out"><LogOut size={16} /></button></header>
      {alert && <div role="status" className="mb-3 flex animate-flash items-center gap-2 rounded-xl bg-emerald-500/20 p-3 font-semibold text-emerald-200"><BellRing size={18} />{alert}</div>}
      {err && <p role="alert" className="mb-3 rounded-lg bg-red-500/15 p-2 text-sm text-red-300">{err}</p>}

      <nav className="mb-4 grid grid-cols-3 gap-2">
        {([['ready', 'Ready to serve', ready.length], ['served', 'Served', served.length], ['payments', 'Pending payments', payments.length]] as const).map(([k, l, n]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('rounded-xl border p-3 text-sm font-semibold', tab === k ? 'border-brand-500 bg-brand-500/15 text-brand-400' : 'border-white/10')}>{l}<span className="ml-1 rounded-full bg-white/10 px-2">{n}</span></button>))}
      </nav>
      {tab === 'ready' && <p className="mb-3 text-xs text-slate-400">{inKitchen.length} more order{inKitchen.length === 1 ? '' : 's'} still in the kitchen.</p>}

      <div className="space-y-3">
        {list.length === 0 && <p className="card text-center text-slate-400">{tab === 'ready' ? 'No orders ready right now.' : tab === 'served' ? 'No served orders awaiting completion.' : 'No pending payments.'}</p>}
        {list.map((o) => {
          const pc = pendingCash(o);
          return (
            <article key={o.id} className="card">
              <div className="flex items-start justify-between"><div><p className="text-2xl font-extrabold">Table {o.restaurant_tables?.number}</p><p className="text-sm text-slate-400">Order #{o.order_no} · {new Date(o.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</p></div>
                <div className="text-right"><p className="text-lg font-bold">{inr(o.total)}</p><span className={cn('badge', paid(o) ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300')}>{paid(o) ? 'Paid' : pc ? (pc.method === 'cash_table' ? 'Cash at table' : 'Cash at counter') : 'Online payment pending'}</span></div></div>
              <Items o={o} />
              {o.notes && <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-sm text-amber-200">📝 {o.notes}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {o.status === 'ready' && <button disabled={busy === o.id} onClick={() => run(o.id, () => setStatus(o.id, 'served'))} className="btn-primary flex-1 py-3">Mark served</button>}
                {pc && canCollect(pc.method) && <button disabled={busy === o.id} onClick={() => { if (confirm(`Confirm you collected ${inr(pc.amount)} in cash for order #${o.order_no}?`)) run(o.id, () => collectCash(o.id)); }} className="btn-primary flex-1 bg-none bg-emerald-500 py-3"><Banknote size={16} />Collect {inr(pc.amount)}</button>}
                {o.status === 'served' && paid(o) && <button disabled={busy === o.id} onClick={() => run(o.id, () => setStatus(o.id, 'completed'))} className="btn-ghost flex-1 py-3">Complete order</button>}
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
