'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Search, Minus, Plus, ShoppingBag, X, Flame, Banknote, Smartphone, Store } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { inr, cn } from '@/lib/utils';

type Variant = { id: string; name: string; price: number };
type Addon = { id: string; name: string; price: number };
type Item = { id: string; category_id: string | null; name: string; description: string | null; image_url: string | null; price: number; is_veg: boolean; is_bestseller: boolean; available: boolean; variants: Variant[]; addons: Addon[] };
type Menu = {
  restaurant: { name: string; logo_url: string | null }; table: { number: string };
  settings: { tax_percent: number; service_charge_percent: number; packaging_charge: number; online_payments_enabled: boolean };
  categories: { id: string; name: string }[]; items: Item[];
};
type CartLine = { key: string; item: Item; variant?: Variant; addons: Addon[]; qty: number; note: string; unit: number };

const VegDot = ({ veg }: { veg: boolean }) => (
  <span title={veg ? 'Vegetarian' : 'Non-vegetarian'} className={cn('inline-grid h-4 w-4 place-items-center rounded-sm border-2', veg ? 'border-emerald-500' : 'border-red-500')}>
    <span className={cn('h-2 w-2 rounded-full', veg ? 'bg-emerald-500' : 'bg-red-500')} />
  </span>
);

function MenuPage() {
  const { slug } = useParams<{ slug: string }>();
  const token = useSearchParams().get('t') ?? '';
  const router = useRouter();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [picking, setPicking] = useState<Item | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [method, setMethod] = useState<'online' | 'cash_table' | 'cash_counter'>('cash_table');
  const [notes, setNotes] = useState('');
  const [placing, setPlacing] = useState(false);
  const [placeErr, setPlaceErr] = useState('');
  // One idempotency key per checkout attempt: repeated taps return the same order instead of creating duplicates.
  const idem = useRef<string>('');

  useEffect(() => {
    if (!token) { setErr('This link is missing the table code. Please scan the QR code on your table again.'); return; }
    createClient().rpc('get_menu', { p_slug: slug, p_qr_token: token }).then(({ data, error }) => {
      if (error) setErr(error.message.replace(/^.*?:\s*/, '')); else setMenu(data as Menu);
    });
  }, [slug, token]);

  const items = useMemo(() => (menu?.items ?? []).filter((i) =>
    (cat === 'all' || i.category_id === cat) && (!q || (i.name + ' ' + (i.description ?? '')).toLowerCase().includes(q.toLowerCase()))), [menu, cat, q]);

  const totals = useMemo(() => {
    const s = menu?.settings;
    const subtotal = cart.reduce((a, l) => a + l.unit * l.qty, 0);
    const tax = s ? Math.round(subtotal * Number(s.tax_percent)) / 100 : 0;
    const svc = s ? Math.round(subtotal * Number(s.service_charge_percent)) / 100 : 0;
    const pack = cart.length && s ? Number(s.packaging_charge) : 0;
    return { subtotal, tax, svc, pack, total: subtotal + tax + svc + pack };
  }, [cart, menu]);
  const count = cart.reduce((a, l) => a + l.qty, 0);

  function addLine(item: Item, variant: Variant | undefined, addons: Addon[], qty: number, note: string) {
    const unit = Number(variant?.price ?? item.price) + addons.reduce((a, x) => a + Number(x.price), 0);
    const key = [item.id, variant?.id, addons.map((a) => a.id).sort().join('+'), note].join('|');
    setCart((c) => {
      const ex = c.find((l) => l.key === key);
      return ex ? c.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l)) : [...c, { key, item, variant, addons, qty, note, unit }];
    });
    idem.current = '';
  }
  const setQty = (key: string, d: number) => { setCart((c) => c.map((l) => (l.key === key ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0)); idem.current = ''; };

  async function place() {
    if (placing || !cart.length) return;
    setPlacing(true); setPlaceErr('');
    if (!idem.current) idem.current = crypto.randomUUID();
    const payload = cart.map((l) => ({ item_id: l.item.id, variant_id: l.variant?.id ?? null, addon_ids: l.addons.map((a) => a.id), qty: l.qty, note: l.note || null }));
    const { data, error } = await createClient().rpc('place_order', { p_slug: slug, p_qr_token: token, p_items: payload, p_method: method, p_idem: idem.current, p_notes: notes || null });
    if (error) { setPlacing(false); return setPlaceErr(error.message.replace(/^.*?:\s*/, '')); }
    const o = data as { order_id: string; session_token: string };
    if (method === 'online') {
      const r = await fetch('/api/payments/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: o.order_id, token: o.session_token }) });
      if (r.ok) {
        const g = await r.json();
        const ok = await openRazorpay(g, () => router.push(`/order/${o.order_id}?k=${o.session_token}`));
        if (ok) return;
      }
      // Gateway not configured / failed: order exists with payment pending. Tell the guest honestly.
      router.push(`/order/${o.order_id}?k=${o.session_token}&pay=unavailable`);
      return;
    }
    router.push(`/order/${o.order_id}?k=${o.session_token}`);
  }

  if (err) return <main className="grid min-h-screen place-items-center p-6 text-center"><div className="card max-w-sm"><p className="font-semibold">Can’t open this menu</p><p className="mt-2 text-sm text-slate-400">{err}</p></div></main>;
  if (!menu) return <main className="grid min-h-screen place-items-center text-slate-400">Loading menu…</main>;

  return (
    <main className="mx-auto min-h-screen max-w-2xl pb-28">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-navy-950/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {menu.restaurant.logo_url ? <img src={menu.restaurant.logo_url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-500/20 text-brand-400"><Store size={18} /></span>}
            <div><h1 className="font-display text-lg font-bold leading-tight">{menu.restaurant.name}</h1><p className="text-xs text-slate-400">Table {menu.table.number}</p></div>
          </div>
        </div>
        <div className="relative mt-3"><Search size={16} className="absolute left-3 top-3 text-slate-500" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes" className="input pl-9" aria-label="Search dishes" /></div>
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {[{ id: 'all', name: 'All' }, ...menu.categories].map((c) => (
            <button key={c.id} onClick={() => setCat(c.id)} className={cn('shrink-0 rounded-full border px-4 py-1.5 text-sm', cat === c.id ? 'border-brand-500 bg-brand-500 text-navy-950 font-semibold' : 'border-white/15 text-slate-300')}>{c.name}</button>
          ))}
        </div>
      </header>

      <section className="space-y-3 p-4">
        {items.length === 0 && <p className="card text-center text-slate-400">{menu.items.length ? 'No dishes match your search.' : 'This restaurant has not added any menu items yet.'}</p>}
        {items.map((i) => (
          <article key={i.id} className={cn('card flex gap-3 p-3', !i.available && 'opacity-50')}>
            {i.image_url ? <img src={i.image_url} alt={i.name} className="h-24 w-24 shrink-0 rounded-xl object-cover" loading="lazy" /> : <div className="grid h-24 w-24 shrink-0 place-items-center rounded-xl bg-navy-900 text-3xl">🍽️</div>}
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center gap-2"><VegDot veg={i.is_veg} />{i.is_bestseller && <span className="badge bg-brand-500/20 text-brand-400"><Flame size={12} className="mr-1" />Bestseller</span>}</div>
              <h3 className="mt-1 font-semibold">{i.name}</h3>
              {i.description && <p className="line-clamp-2 text-xs text-slate-400">{i.description}</p>}
              <div className="mt-auto flex items-center justify-between pt-2">
                <span className="font-semibold">{inr(i.price)}{i.variants.length > 0 && <span className="text-xs font-normal text-slate-500"> onwards</span>}</span>
                {i.available ? <button onClick={() => setPicking(i)} className="btn-primary px-4 py-1.5">Add</button> : <span className="text-xs font-semibold text-red-300">Unavailable</span>}
              </div>
            </div>
          </article>
        ))}
      </section>

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-4"><button onClick={() => setShowCart(true)} className="btn-primary mx-auto flex w-full max-w-2xl justify-between px-5 py-3.5"><span className="flex items-center gap-2"><ShoppingBag size={18} />{count} item{count > 1 ? 's' : ''}</span><span>View cart · {inr(totals.total)}</span></button></div>
      )}

      {picking && <ItemSheet item={picking} onClose={() => setPicking(null)} onAdd={(v, a, qn, n) => { addLine(picking, v, a, qn, n); setPicking(null); }} />}

      {showCart && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/70" role="dialog" aria-modal="true" aria-label="Your cart">
          <div className="mx-auto max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-navy-900 p-5">
            <div className="flex items-center justify-between"><h2 className="font-display text-xl font-bold">Your order</h2><button onClick={() => setShowCart(false)} aria-label="Close" className="rounded-full p-2 hover:bg-white/10"><X size={18} /></button></div>
            {cart.length === 0 ? <p className="py-8 text-center text-slate-400">Your cart is empty.</p> : (
              <>
                <ul className="mt-4 divide-y divide-white/10">
                  {cart.map((l) => (
                    <li key={l.key} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0"><p className="font-medium">{l.item.name}{l.variant ? ` (${l.variant.name})` : ''}</p>
                        {l.addons.length > 0 && <p className="text-xs text-slate-400">+ {l.addons.map((a) => a.name).join(', ')}</p>}
                        {l.note && <p className="text-xs italic text-slate-400">“{l.note}”</p>}
                        <p className="text-sm text-slate-300">{inr(l.unit * l.qty)}</p></div>
                      <div className="flex items-center gap-2 rounded-full border border-white/15 px-1">
                        <button onClick={() => setQty(l.key, -1)} aria-label="Decrease" className="p-1.5"><Minus size={14} /></button><span className="w-5 text-center text-sm">{l.qty}</span><button onClick={() => setQty(l.key, 1)} aria-label="Increase" className="p-1.5" disabled={l.qty >= 50}><Plus size={14} /></button>
                      </div>
                    </li>
                  ))}
                </ul>
                <label className="label mt-3" htmlFor="notes">Special instructions for the kitchen</label>
                <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 500))} rows={2} className="input" placeholder="Less spicy, no onion…" />

                <dl className="mt-4 space-y-1 text-sm">
                  <div className="flex justify-between"><dt className="text-slate-400">Subtotal</dt><dd>{inr(totals.subtotal)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-400">Tax ({menu.settings.tax_percent}%)</dt><dd>{inr(totals.tax)}</dd></div>
                  {totals.svc > 0 && <div className="flex justify-between"><dt className="text-slate-400">Service charge ({menu.settings.service_charge_percent}%)</dt><dd>{inr(totals.svc)}</dd></div>}
                  {totals.pack > 0 && <div className="flex justify-between"><dt className="text-slate-400">Packaging</dt><dd>{inr(totals.pack)}</dd></div>}
                  <div className="flex justify-between border-t border-white/10 pt-2 text-base font-bold"><dt>Total</dt><dd>{inr(totals.total)}</dd></div>
                </dl>

                <fieldset className="mt-5"><legend className="label">Payment method</legend>
                  <div className="grid gap-2">
                    {([['online', 'Pay online (UPI / gateway)', Smartphone, !menu.settings.online_payments_enabled ? 'Not available at this restaurant' : ''], ['cash_table', 'Cash at table', Banknote, ''], ['cash_counter', 'Cash at counter', Store, '']] as const).map(([v, label, Icon, off]) => (
                      <label key={v} className={cn('flex cursor-pointer items-center gap-3 rounded-xl border p-3', method === v ? 'border-brand-500 bg-brand-500/10' : 'border-white/10', off && 'cursor-not-allowed opacity-40')}>
                        <input type="radio" name="pay" className="accent-orange-500" checked={method === v} disabled={!!off} onChange={() => { setMethod(v); idem.current = ''; }} />
                        <Icon size={18} className="text-brand-400" /><span className="flex-1 text-sm">{label}</span>{off && <span className="text-xs">{off}</span>}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {placeErr && <p role="alert" className="mt-3 text-sm text-red-300">{placeErr}</p>}
                <button onClick={place} disabled={placing} className="btn-primary mt-5 w-full py-3.5">{placing ? 'Placing order…' : `Place order · ${inr(totals.total)}`}</button>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function ItemSheet({ item, onClose, onAdd }: { item: Item; onClose: () => void; onAdd: (v: Variant | undefined, a: Addon[], q: number, n: string) => void }) {
  const [variant, setVariant] = useState<Variant | undefined>(item.variants[0]);
  const [addons, setAddons] = useState<Addon[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const unit = Number(variant?.price ?? item.price) + addons.reduce((a, x) => a + Number(x.price), 0);
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/70" role="dialog" aria-modal="true" aria-label={item.name}>
      <div className="mx-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-navy-900 p-5">
        <div className="flex items-start justify-between"><div><div className="flex items-center gap-2"><VegDot veg={item.is_veg} /><h2 className="font-display text-xl font-bold">{item.name}</h2></div>{item.description && <p className="mt-1 text-sm text-slate-400">{item.description}</p>}</div><button onClick={onClose} aria-label="Close" className="rounded-full p-2 hover:bg-white/10"><X size={18} /></button></div>
        {item.variants.length > 0 && <fieldset className="mt-4"><legend className="label">Choose one</legend>{item.variants.map((v) => (
          <label key={v.id} className="flex items-center justify-between py-2 text-sm"><span className="flex items-center gap-2"><input type="radio" name="v" className="accent-orange-500" checked={variant?.id === v.id} onChange={() => setVariant(v)} />{v.name}</span><span>{inr(v.price)}</span></label>))}</fieldset>}
        {item.addons.length > 0 && <fieldset className="mt-4"><legend className="label">Add-ons</legend>{item.addons.map((a) => (
          <label key={a.id} className="flex items-center justify-between py-2 text-sm"><span className="flex items-center gap-2"><input type="checkbox" className="accent-orange-500" checked={addons.some((x) => x.id === a.id)} onChange={(e) => setAddons((s) => (e.target.checked ? [...s, a] : s.filter((x) => x.id !== a.id)))} />{a.name}</span><span>+ {inr(a.price)}</span></label>))}</fieldset>}
        <label className="label mt-4" htmlFor="inote">Note for this dish</label>
        <input id="inote" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} className="input" placeholder="Optional" />
        <div className="mt-5 flex items-center gap-3">
          <div className="flex items-center gap-3 rounded-full border border-white/15 px-2 py-1"><button onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease" className="p-1.5"><Minus size={16} /></button><span className="w-5 text-center">{qty}</span><button onClick={() => setQty((q) => Math.min(50, q + 1))} aria-label="Increase" className="p-1.5"><Plus size={16} /></button></div>
          <button onClick={() => onAdd(variant, addons, qty, note.trim())} className="btn-primary flex-1 py-3">Add · {inr(unit * qty)}</button>
        </div>
      </div>
    </div>
  );
}

// Opens Razorpay Checkout. The result of this popup is NOT trusted: payment status only changes via the verified webhook.
async function openRazorpay(g: { key: string; order_id: string; amount: number; currency: string; name: string }, done: () => void): Promise<boolean> {
  if (!g?.key || !g?.order_id) return false;
  await new Promise<void>((res) => { if ((window as any).Razorpay) return res(); const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = () => res(); s.onerror = () => res(); document.body.appendChild(s); });
  const R = (window as any).Razorpay; if (!R) return false;
  new R({ key: g.key, order_id: g.order_id, amount: g.amount, currency: g.currency, name: g.name, handler: done, modal: { ondismiss: done } }).open();
  return true;
}

export default function Page() { return <Suspense fallback={<main className="grid min-h-screen place-items-center text-slate-400">Loading…</main>}><MenuPage /></Suspense>; }
