'use client';
import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useDash } from '@/components/DashShell';
import { inr, cn } from '@/lib/utils';

type Cat = { id: string; name: string; sort_order: number; active: boolean };
type Item = { id: string; category_id: string | null; name: string; description: string | null; image_url: string | null; price: number; is_veg: boolean; is_bestseller: boolean; prep_minutes: number; available: boolean; item_variants: { id: string; name: string; price: number }[]; item_addons: { id: string; name: string; price: number }[] };

export default function MenuAdmin() {
  const { rid } = useDash();
  const sb = createClient();
  const [cats, setCats] = useState<Cat[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const [newCat, setNewCat] = useState('');
  const [msg, setMsg] = useState<{ t: 'ok' | 'err'; m: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [c, i] = await Promise.all([
      sb.from('menu_categories').select('*').eq('restaurant_id', rid).order('sort_order'),
      sb.from('menu_items').select('*, item_variants(id,name,price), item_addons(id,name,price)').eq('restaurant_id', rid).order('name'),
    ]);
    setCats((c.data ?? []) as Cat[]); setItems((i.data ?? []) as Item[]); setLoading(false);
  }, [rid]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const flash = (t: 'ok' | 'err', m: string) => { setMsg({ t, m }); setTimeout(() => setMsg(null), 4000); };

  async function addCat() {
    const name = newCat.trim(); if (!name) return;
    const { error } = await sb.from('menu_categories').insert({ restaurant_id: rid, name, sort_order: cats.length });
    if (error) return flash('err', error.message); setNewCat(''); load();
  }
  async function delCat(c: Cat) {
    if (!confirm(`Delete category “${c.name}”? Its items stay but become uncategorised.`)) return;
    const { error } = await sb.from('menu_categories').delete().eq('id', c.id); if (error) flash('err', error.message); else load();
  }
  async function toggle(i: Item) { const { error } = await sb.from('menu_items').update({ available: !i.available }).eq('id', i.id); if (error) flash('err', error.message); else load(); }
  async function delItem(i: Item) {
    if (!confirm(`Delete “${i.name}”? Past orders keep their record.`)) return;
    const { error } = await sb.from('menu_items').delete().eq('id', i.id); if (error) flash('err', error.message); else { flash('ok', 'Item deleted'); load(); }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between"><h1 className="font-display text-3xl font-bold">Menu</h1><button className="btn-primary" onClick={() => setEdit({ is_veg: true, available: true, prep_minutes: 10, price: 0, category_id: cats[0]?.id ?? null })}><Plus size={16} />Add item</button></div>
      {msg && <p role="status" className={cn('rounded-lg p-2 text-sm', msg.t === 'ok' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300')}>{msg.m}</p>}

      <section className="card"><h2 className="mb-3 font-semibold">Categories</h2>
        <div className="flex flex-wrap gap-2">{cats.map((c) => <span key={c.id} className="flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-sm">{c.name}<button onClick={() => delCat(c)} aria-label={`Delete ${c.name}`} className="text-slate-400 hover:text-red-300"><X size={14} /></button></span>)}</div>
        <div className="mt-3 flex gap-2"><input value={newCat} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addCat()} className="input max-w-xs" placeholder="New category (e.g. Starters)" aria-label="New category name" /><button onClick={addCat} className="btn-ghost">Add</button></div>
      </section>

      {loading ? <p className="text-slate-400">Loading…</p> : items.length === 0 ? <p className="card text-slate-400">No items yet. Add your first dish.</p> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((i) => (
            <article key={i.id} className={cn('card flex gap-3 p-3', !i.available && 'opacity-60')}>
              {i.image_url ? <img src={i.image_url} alt="" className="h-20 w-20 rounded-xl object-cover" /> : <div className="grid h-20 w-20 place-items-center rounded-xl bg-navy-900 text-2xl">🍽️</div>}
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{i.name}</p><p className="text-sm text-slate-400">{inr(i.price)} · {cats.find((c) => c.id === i.category_id)?.name ?? 'No category'}</p>
                <div className="mt-2 flex items-center gap-2"><button onClick={() => toggle(i)} className={cn('badge', i.available ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300')}>{i.available ? 'Available' : 'Off'}</button>
                  <button onClick={() => setEdit(i)} aria-label="Edit" className="rounded p-1.5 hover:bg-white/10"><Pencil size={15} /></button><button onClick={() => delItem(i)} aria-label="Delete" className="rounded p-1.5 text-red-300 hover:bg-white/10"><Trash2 size={15} /></button></div></div>
            </article>))}
        </div>
      )}
      {edit && <ItemEditor rid={rid!} cats={cats} item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); flash('ok', 'Saved'); load(); }} />}
    </div>
  );
}

function ItemEditor({ rid, cats, item, onClose, onSaved }: { rid: string; cats: Cat[]; item: Partial<Item>; onClose: () => void; onSaved: () => void }) {
  const sb = createClient();
  const [f, setF] = useState({ name: item.name ?? '', description: item.description ?? '', price: String(item.price ?? ''), category_id: item.category_id ?? '', is_veg: item.is_veg ?? true, is_bestseller: item.is_bestseller ?? false, prep_minutes: String(item.prep_minutes ?? 10), available: item.available ?? true, image_url: item.image_url ?? '' });
  const [variants, setVariants] = useState((item.item_variants ?? []).map((v) => ({ ...v, price: String(v.price) })));
  const [addons, setAddons] = useState((item.item_addons ?? []).map((v) => ({ ...v, price: String(v.price) })));
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((s) => ({ ...s, [k]: v }));

  async function save() {
    setErr('');
    const price = Number(f.price), prep = Number(f.prep_minutes);
    if (f.name.trim().length < 2) return setErr('Enter an item name.');
    if (!Number.isFinite(price) || price < 0) return setErr('Enter a valid price.');
    if (!Number.isInteger(prep) || prep < 1 || prep > 240) return setErr('Prep time must be 1–240 minutes.');
    if (variants.some((v) => !v.name.trim() || !(Number(v.price) >= 0))) return setErr('Every variant needs a name and a valid price.');
    if (addons.some((v) => !v.name.trim() || !(Number(v.price) >= 0))) return setErr('Every add-on needs a name and a valid price.');
    if (file && (!file.type.startsWith('image/') || file.size > 3 * 1024 * 1024)) return setErr('Image must be an image file under 3 MB.');
    setBusy(true);
    let image_url = f.image_url || null;
    if (file) {
      const path = `${rid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, '_')}`;
      const up = await sb.storage.from('menu-images').upload(path, file);
      if (up.error) { setBusy(false); return setErr(up.error.message); }
      image_url = sb.storage.from('menu-images').getPublicUrl(path).data.publicUrl;
    }
    const row = { restaurant_id: rid, name: f.name.trim(), description: f.description.trim() || null, price, category_id: f.category_id || null, is_veg: f.is_veg, is_bestseller: f.is_bestseller, prep_minutes: prep, available: f.available, image_url };
    const res = item.id ? await sb.from('menu_items').update(row).eq('id', item.id).select('id').single() : await sb.from('menu_items').insert(row).select('id').single();
    if (res.error) { setBusy(false); return setErr(res.error.message); }
    const id = res.data.id;
    // Replace variants/add-ons with the edited set
    await Promise.all([sb.from('item_variants').delete().eq('item_id', id), sb.from('item_addons').delete().eq('item_id', id)]);
    if (variants.length) await sb.from('item_variants').insert(variants.map((v) => ({ restaurant_id: rid, item_id: id, name: v.name.trim(), price: Number(v.price) })));
    if (addons.length) await sb.from('item_addons').insert(addons.map((v) => ({ restaurant_id: rid, item_id: id, name: v.name.trim(), price: Number(v.price) })));
    setBusy(false); onSaved();
  }

  const Rows = ({ rows, setRows, label }: { rows: any[]; setRows: (r: any[]) => void; label: string }) => (
    <div><div className="mb-1 flex items-center justify-between"><span className="label mb-0">{label}</span><button type="button" onClick={() => setRows([...rows, { id: crypto.randomUUID(), name: '', price: '0' }])} className="text-xs text-brand-400">+ Add</button></div>
      {rows.map((r, i) => <div key={r.id} className="mb-2 flex gap-2"><input className="input" placeholder="Name" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /><input className="input w-28" inputMode="decimal" placeholder="₹" value={r.price} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} /><button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove" className="p-2 text-red-300"><X size={16} /></button></div>)}</div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-t-3xl border border-white/10 bg-navy-900 p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between"><h2 className="font-display text-xl font-bold">{item.id ? 'Edit item' : 'Add item'}</h2><button onClick={onClose} aria-label="Close" className="rounded-full p-2 hover:bg-white/10"><X size={18} /></button></div>
        <div><label className="label" htmlFor="n">Name</label><input id="n" className="input" value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div><label className="label" htmlFor="d">Description</label><textarea id="d" rows={2} className="input" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className="label" htmlFor="p">Price (₹)</label><input id="p" inputMode="decimal" className="input" value={f.price} onChange={(e) => set('price', e.target.value)} /></div>
          <div><label className="label" htmlFor="pt">Prep (min)</label><input id="pt" inputMode="numeric" className="input" value={f.prep_minutes} onChange={(e) => set('prep_minutes', e.target.value)} /></div>
          <div><label className="label" htmlFor="c">Category</label><select id="c" className="input" value={f.category_id} onChange={(e) => set('category_id', e.target.value)}><option value="">None</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          {[['is_veg', 'Vegetarian'], ['is_bestseller', 'Bestseller'], ['available', 'Available']].map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" className="accent-orange-500" checked={(f as any)[k]} onChange={(e) => set(k, e.target.checked)} />{l}</label>)}
        </div>
        <div><label className="label" htmlFor="img">Image</label>{f.image_url && !file && <img src={f.image_url} alt="" className="mb-2 h-24 rounded-lg object-cover" />}<input id="img" type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" /></div>
        <Rows rows={variants} setRows={setVariants} label="Variants (e.g. Half / Full) — replaces base price" />
        <Rows rows={addons} setRows={setAddons} label="Add-ons & extras" />
        {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
        <button onClick={save} disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Save item'}</button>
      </div>
    </div>
  );
}
