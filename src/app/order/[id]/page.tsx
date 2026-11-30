'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Check, Clock, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { inr, cn, STATUS_LABEL, TIMELINE } from '@/lib/utils';

type Track = {
  order_no: number; restaurant: string; table: string; status: string; estimated_minutes: number | null; created_at: string; cancel_reason: string | null;
  subtotal: number; tax: number; service_charge: number; packaging_charge: number; total: number; payment_method: string; payment_status: string;
  items: { name: string; variant: string | null; qty: number; addons: { name: string }[]; line_total: number }[]; history: { status: string; at: string }[];
};
const PAY_LABEL: Record<string, string> = { online: 'Online payment', cash_table: 'Cash at table', cash_counter: 'Cash at counter' };

function Tracker() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const token = sp.get('k') ?? '';
  const [t, setT] = useState<Track | null>(null);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('track_order', { p_order_id: id, p_token: token });
    if (error) setErr('We could not find this order. Please check your link.'); else { setT(data as Track); setErr(''); }
  }, [id, token]);

  useEffect(() => {
    if (!token) { setErr('Missing order key.'); return; }
    load();
    const sb = createClient();
    // Live push from the database trigger; the poll is a safety net if the socket drops.
    const ch = sb.channel(`order:${token}`).on('broadcast', { event: 'order_update' }, () => load()).subscribe();
    const poll = setInterval(load, 20000);
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => { sb.removeChannel(ch); clearInterval(poll); clearInterval(tick); };
  }, [token, load]);

  if (err) return <main className="grid min-h-screen place-items-center p-6"><div className="card max-w-sm text-center text-slate-300">{err}</div></main>;
  if (!t) return <main className="grid min-h-screen place-items-center text-slate-400">Loading your order…</main>;

  const closed = t.status === 'rejected' || t.status === 'cancelled';
  const idx = TIMELINE.indexOf(t.status as any);
  const placedAt = new Date(t.created_at).getTime();
  const remaining = t.estimated_minutes ? Math.max(0, Math.round(t.estimated_minutes - (now - placedAt) / 60000)) : null;
  const showEta = !closed && idx >= 0 && idx < 4 && remaining !== null;

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 p-4 pb-10">
      <header className="pt-4 text-center"><p className="text-sm text-slate-400">{t.restaurant} · Table {t.table}</p><h1 className="font-display text-3xl font-bold">Order #{t.order_no}</h1></header>

      {sp.get('pay') === 'unavailable' && t.payment_status !== 'paid' && (
        <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">Online payment could not be started. Your order is placed with payment pending. Please pay a staff member.</div>
      )}

      {closed ? (
        <div className="card border-red-500/30 text-center"><XCircle className="mx-auto text-red-400" /><p className="mt-2 font-semibold">Order {t.status}</p>{t.cancel_reason && <p className="mt-1 text-sm text-slate-300">Reason: {t.cancel_reason}</p>}</div>
      ) : (
        <div className="card">
          <p className="text-center text-lg font-semibold text-brand-400">{STATUS_LABEL[t.status]}</p>
          {showEta && <p className="mt-1 flex items-center justify-center gap-1 text-sm text-slate-300"><Clock size={14} />Estimated {remaining === 0 ? 'any moment now' : `about ${remaining} min`} <span className="text-xs text-slate-500">(estimate, not guaranteed)</span></p>}
          <ol className="mt-5 space-y-0">
            {TIMELINE.map((s, i) => {
              const done = i <= idx;
              const when = t.history.find((h) => h.status === s)?.at;
              return (
                <li key={s} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < TIMELINE.length - 1 && <span className={cn('absolute left-[13px] top-7 h-full w-0.5', i < idx ? 'bg-brand-500' : 'bg-white/10')} />}
                  <span className={cn('z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition', done ? 'border-brand-500 bg-brand-500 text-navy-950' : 'border-white/15 bg-navy-900', i === idx && 'animate-flash')}>{done && <Check size={14} />}</span>
                  <div><p className={cn('text-sm font-medium', done ? 'text-slate-100' : 'text-slate-500')}>{STATUS_LABEL[s]}</p>{when && <p className="text-xs text-slate-500">{new Date(when).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</p>}</div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="card">
        <h2 className="mb-2 font-semibold">Your items</h2>
        <ul className="divide-y divide-white/10 text-sm">{t.items.map((i, k) => (
          <li key={k} className="flex justify-between gap-3 py-2"><span>{i.qty} × {i.name}{i.variant ? ` (${i.variant})` : ''}{i.addons?.length > 0 && <span className="block text-xs text-slate-400">+ {i.addons.map((a) => a.name).join(', ')}</span>}</span><span>{inr(i.line_total)}</span></li>))}</ul>
        <div className="mt-3 flex justify-between border-t border-white/10 pt-3 font-bold"><span>Total</span><span>{inr(t.total)}</span></div>
        <p className="mt-2 text-xs text-slate-400">{PAY_LABEL[t.payment_method]} · <span className={t.payment_status === 'paid' ? 'text-emerald-300' : 'text-amber-300'}>{t.payment_status === 'paid' ? 'Paid' : 'Payment pending'}</span></p>
      </div>
    </main>
  );
}

export default function Page() { return <Suspense fallback={null}><Tracker /></Suspense>; }
