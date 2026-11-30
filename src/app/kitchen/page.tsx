'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize, Volume2, VolumeX, History, LogOut } from 'lucide-react';
import { useStaff, signOut } from '@/lib/useStaff';
import { fetchOrders, setStatus, subscribeRestaurant, type OrderRow } from '@/lib/orders';
import { beep, browserNotify, cn } from '@/lib/utils';

const COLS = [
  { key: 'placed', title: 'NEW ORDERS', statuses: ['placed'], color: 'border-sky-400 text-sky-300', next: { label: 'Accept', to: 'accepted' } },
  { key: 'accepted', title: 'ACCEPTED', statuses: ['accepted'], color: 'border-indigo-400 text-indigo-300', next: { label: 'Start preparing', to: 'preparing' } },
  { key: 'preparing', title: 'PREPARING', statuses: ['preparing', 'almost_ready'], color: 'border-amber-400 text-amber-300', next: null },
  { key: 'ready', title: 'READY', statuses: ['ready'], color: 'border-emerald-400 text-emerald-300', next: null },
] as const;

const fmt = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function Kitchen() {
  const ctx = useStaff();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [done, setDone] = useState<OrderRow[]>([]);
  const [showDone, setShowDone] = useState(false);
  const [filter, setFilter] = useState('all');
  const [sound, setSound] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const first = useRef(true);
  const soundRef = useRef(false); soundRef.current = sound;

  const load = useCallback(async () => {
    if (!ctx.rid) return;
    try {
      const open = await fetchOrders(ctx.rid, { statuses: ['placed', 'accepted', 'preparing', 'almost_ready', 'ready'] });
      // Alert for orders we have not seen yet (not on first load)
      const fresh = open.filter((o) => o.status === 'placed' && !seen.current.has(o.id));
      open.forEach((o) => seen.current.add(o.id));
      if (!first.current && fresh.length) { if (soundRef.current) beep(); browserNotify('New order', `Order #${fresh[0].order_no} · Table ${fresh[0].restaurant_tables?.number}`); }
      first.current = false;
      // Priority first, then oldest first
      setOrders(open.sort((a, b) => Number(b.priority) - Number(a.priority) || +new Date(a.created_at) - +new Date(b.created_at)));
      setErr('');
    } catch (e: any) { setErr(e.message); }
  }, [ctx.rid]);

  const loadDone = useCallback(async () => {
    if (!ctx.rid) return;
    const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
    setDone((await fetchOrders(ctx.rid, { statuses: ['served', 'completed', 'rejected', 'cancelled'], since })).reverse());
  }, [ctx.rid]);

  useEffect(() => {
    if (!ctx.rid) return;
    load();
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    const un = subscribeRestaurant(ctx.rid, 'kds', ['orders'], () => load());
    const poll = setInterval(load, 30000); // safety net if the socket drops
    return () => { un(); clearInterval(poll); };
  }, [ctx.rid, load]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  // Repeat the alarm while any order is still unacknowledged
  const unacked = orders.some((o) => o.status === 'placed');
  useEffect(() => { if (!sound || !unacked) return; const t = setInterval(beep, 8000); return () => clearInterval(t); }, [sound, unacked]);

  async function act(o: OrderRow, to: string, reason?: string, est?: number) {
    setBusy(o.id);
    try { await setStatus(o.id, to, reason, est); await load(); } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  }
  const reject = (o: OrderRow) => { const r = prompt(`Reason for rejecting order #${o.order_no}?`); if (r?.trim()) act(o, 'rejected', r.trim()); };

  if (ctx.loading) return <main className="grid min-h-screen place-items-center text-slate-400">Loading…</main>;
  if (!ctx.rid || !['owner', 'manager', 'kitchen'].includes(ctx.role ?? '')) return <main className="grid min-h-screen place-items-center"><p className="card">You do not have access to the kitchen display.</p></main>;

  const visible = COLS.filter((c) => filter === 'all' || c.key === filter);

  return (
    <main className="flex min-h-screen flex-col bg-navy-950 p-3">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-display text-2xl font-bold">{ctx.restaurantName} <span className="text-brand-500">· Kitchen</span></h1>
        <div className="flex flex-wrap gap-1">{['all', ...COLS.map((c) => c.key)].map((k) => <button key={k} onClick={() => setFilter(k)} className={cn('rounded-full border px-3 py-1 text-xs font-semibold uppercase', filter === k ? 'border-brand-500 bg-brand-500 text-navy-950' : 'border-white/15 text-slate-300')}>{k}</button>)}</div>
        <button onClick={() => { setSound((s) => !s); if (!sound) beep(); }} className={cn('btn-ghost', sound && 'border-emerald-500/50 text-emerald-300')}>{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}{sound ? 'Sound on' : 'Enable sound'}</button>
        <button onClick={() => { setShowDone((s) => !s); loadDone(); }} className="btn-ghost"><History size={16} />Completed</button>
        <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())} className="btn-ghost" aria-label="Toggle full screen"><Maximize size={16} /></button>
        <button onClick={signOut} className="btn-ghost" aria-label="Log out"><LogOut size={16} /></button>
      </header>
      {err && <p role="alert" className="mb-2 rounded-lg bg-red-500/15 p-2 text-sm text-red-300">{err}</p>}

      {showDone ? (
        <div className="card flex-1 overflow-y-auto"><h2 className="mb-3 font-semibold">Last 12 hours</h2>
          {done.length === 0 ? <p className="text-slate-400">No completed orders yet.</p> : <ul className="divide-y divide-white/10">{done.map((o) => <li key={o.id} className="flex justify-between py-2 text-sm"><span>#{o.order_no} · Table {o.restaurant_tables?.number} · {o.order_items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</span><span className="uppercase text-slate-400">{o.status}</span></li>)}</ul>}
        </div>
      ) : (
        <div className={cn('grid flex-1 gap-3', visible.length === 1 ? 'grid-cols-1' : 'md:grid-cols-2 xl:grid-cols-4')}>
          {visible.map((col) => {
            const list = orders.filter((o) => (col.statuses as readonly string[]).includes(o.status));
            return (
              <section key={col.key} className="flex min-h-[40vh] flex-col rounded-2xl bg-navy-900/60 p-2">
                <h2 className={cn('mb-2 flex items-center justify-between px-2 text-lg font-extrabold tracking-wide', col.color.split(' ')[1])}>{col.title}<span className="rounded-full bg-white/10 px-3 text-base">{list.length}</span></h2>
                <div className="flex-1 space-y-3 overflow-y-auto">
                  {list.length === 0 && <p className="p-6 text-center text-slate-600">Nothing here</p>}
                  {list.map((o) => {
                    const elapsed = now - +new Date(o.created_at);
                    const late = o.estimated_minutes ? elapsed > o.estimated_minutes * 60000 : false;
                    const fresh = o.status === 'placed';
                    return (
                      <article key={o.id} className={cn('rounded-xl border-l-8 bg-navy-800 p-4', col.color.split(' ')[0], fresh && 'animate-flash')}>
                        <div className="flex items-start justify-between">
                          <div><p className="text-3xl font-extrabold">#{o.order_no}</p><p className="text-xl font-bold text-brand-400">Table {o.restaurant_tables?.number}</p></div>
                          <div className="text-right"><p className={cn('font-mono text-3xl font-bold', late && 'text-red-400')}>{fmt(elapsed)}</p>
                            <p className="text-xs text-slate-400">{new Date(o.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}{o.estimated_minutes ? ` · est ${o.estimated_minutes}m` : ''}</p>
                            {o.priority && <span className="badge bg-red-500/20 text-red-300">PRIORITY</span>}
                            {o.status === 'almost_ready' && <span className="badge bg-orange-500/20 text-orange-300">ALMOST READY</span>}</div>
                        </div>
                        <ul className="mt-3 space-y-1.5">
                          {o.order_items.map((i) => (
                            <li key={i.id} className="text-lg leading-tight"><span className="font-bold text-brand-400">{i.qty}×</span> {i.name}{i.variant_name ? ` (${i.variant_name})` : ''}
                              {i.addons?.length > 0 && <span className="block text-sm text-slate-300">+ {i.addons.map((a) => a.name).join(', ')}</span>}
                              {i.note && <span className="block text-sm italic text-amber-300">“{i.note}”</span>}</li>))}
                        </ul>
                        {o.notes && <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-sm text-amber-200">📝 {o.notes}</p>}
                        <div className="mt-3 flex flex-wrap gap-2">
                          {col.next && <button disabled={busy === o.id} onClick={() => act(o, col.next!.to)} className="btn-primary flex-1 py-3 text-base">{col.next.label}</button>}
                          {o.status === 'placed' && <button disabled={busy === o.id} onClick={() => reject(o)} className="btn-danger py-3">Reject</button>}
                          {o.status === 'preparing' && <button disabled={busy === o.id} onClick={() => act(o, 'almost_ready')} className="btn-primary flex-1 py-3 text-base">Almost ready</button>}
                          {(o.status === 'preparing' || o.status === 'almost_ready') && <button disabled={busy === o.id} onClick={() => act(o, 'ready')} className="btn-primary flex-1 bg-none bg-emerald-500 py-3 text-base">Mark ready</button>}
                          {['accepted', 'preparing', 'almost_ready'].includes(o.status) && <button disabled={busy === o.id} onClick={() => act(o, o.status, undefined, Math.round((o.estimated_minutes ?? 10) + 5))} className="btn-ghost py-3" title="Add 5 minutes to the customer estimate">+5m</button>}
                          {o.status === 'ready' && <p className="w-full text-center text-sm text-emerald-300">Waiting for waiter to serve</p>}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
