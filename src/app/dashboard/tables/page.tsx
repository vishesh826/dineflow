'use client';
import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Plus, Printer, Download, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useDash } from '@/components/DashShell';
import { cn } from '@/lib/utils';

type T = { id: string; number: string; qr_token: string; active: boolean };

export default function Tables() {
  const { rid, slug, restaurantName } = useDash();
  const sb = createClient();
  const [tables, setTables] = useState<T[]>([]);
  const [qr, setQr] = useState<Record<string, string>>({});
  const [busyIds, setBusyIds] = useState<Record<string, string>>({}); // table id -> status of live order
  const [num, setNum] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const url = (t: T) => `${window.location.origin}/r/${slug}?t=${t.qr_token}`;

  const load = useCallback(async () => {
    const { data } = await sb.from('restaurant_tables').select('*').eq('restaurant_id', rid).order('number');
    const list = (data ?? []) as T[];
    list.sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
    setTables(list);
    const codes: Record<string, string> = {};
    await Promise.all(list.map(async (t) => { codes[t.id] = await QRCode.toDataURL(url(t), { width: 512, margin: 2, color: { dark: '#0a1020', light: '#ffffff' } }); }));
    setQr(codes);
    const { data: live } = await sb.from('orders').select('table_id,status').eq('restaurant_id', rid).in('status', ['placed', 'accepted', 'preparing', 'almost_ready', 'ready', 'served']);
    setBusyIds(Object.fromEntries((live ?? []).map((o: any) => [o.table_id, o.status])));
    setLoading(false);
  }, [rid, slug]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  async function add() {
    setErr(''); const n = num.trim();
    if (!n || n.length > 10) return setErr('Enter a table number or name (up to 10 characters).');
    const { error } = await sb.from('restaurant_tables').insert({ restaurant_id: rid, number: n });
    if (error) return setErr(error.message.includes('duplicate') ? `Table ${n} already exists.` : error.message);
    setNum(''); load();
  }
  async function rename(t: T) { const n = prompt('New table number', t.number)?.trim(); if (!n || n === t.number) return; const { error } = await sb.from('restaurant_tables').update({ number: n }).eq('id', t.id); if (error) setErr(error.message); else load(); }
  async function toggle(t: T) { await sb.from('restaurant_tables').update({ active: !t.active }).eq('id', t.id); load(); }
  async function del(t: T) {
    if (!confirm(`Delete table ${t.number}? Tables with past orders can’t be deleted; deactivate them instead.`)) return;
    const { error } = await sb.from('restaurant_tables').delete().eq('id', t.id);
    if (error) setErr('This table has order history. Deactivate it instead.'); else load();
  }
  const download = (t: T) => { const a = document.createElement('a'); a.href = qr[t.id]; a.download = `table-${t.number}-qr.png`; a.click(); };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-2"><h1 className="font-display text-3xl font-bold">Tables & QR codes</h1>
        <button onClick={() => window.print()} disabled={!tables.length} className="btn-ghost"><Printer size={16} />Print QR stickers</button></div>
      <div className="no-print flex flex-wrap gap-2"><input value={num} onChange={(e) => setNum(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} className="input max-w-[12rem]" placeholder="Table no. e.g. 1" aria-label="Table number" /><button onClick={add} className="btn-primary"><Plus size={16} />Add table</button></div>
      {err && <p role="alert" className="no-print text-sm text-red-300">{err}</p>}

      {loading ? <p className="text-slate-400">Loading…</p> : tables.length === 0 ? <p className="card no-print text-slate-400">No tables yet. Add Table 1 to generate its QR code.</p> : (
        <div className="no-print grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {tables.map((t) => (
            <div key={t.id} className={cn('card text-center', !t.active && 'opacity-50')}>
              <p className="text-lg font-bold">Table {t.number}</p>
              {qr[t.id] && <img src={qr[t.id]} alt={`QR code for table ${t.number}`} className="mx-auto my-2 w-40 rounded-lg bg-white p-1" />}
              <p className="text-xs text-slate-400">Status: {!t.active ? 'Inactive' : busyIds[t.id] ? <span className="text-amber-300">Occupied · order {busyIds[t.id].replace('_', ' ')}</span> : <span className="text-emerald-300">Free</span>}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                <button onClick={() => download(t)} className="btn-ghost px-3 py-1.5" aria-label="Download QR"><Download size={14} /></button>
                <button onClick={() => rename(t)} className="btn-ghost px-3 py-1.5">Rename</button>
                <button onClick={() => toggle(t)} className="btn-ghost px-3 py-1.5">{t.active ? 'Deactivate' : 'Activate'}</button>
                <button onClick={() => del(t)} className="btn-danger px-3 py-1.5" aria-label="Delete"><Trash2 size={14} /></button>
              </div>
            </div>))}
        </div>
      )}

      {/* Print layout: one sticker per table */}
      <div className="print-only"><div className="grid grid-cols-2 gap-6">
        {tables.filter((t) => t.active).map((t) => (
          <div key={t.id} style={{ breakInside: 'avoid', border: '2px solid #000', borderRadius: 16, padding: 16, textAlign: 'center' }}>
            <p style={{ fontSize: 22, fontWeight: 800 }}>{restaurantName}</p>
            {qr[t.id] && <img src={qr[t.id]} alt="" style={{ width: 220, margin: '8px auto' }} />}
            <p style={{ fontSize: 28, fontWeight: 800 }}>Table {t.number}</p>
            <p style={{ fontSize: 13 }}>Scan to view the menu and order</p>
          </div>))}
      </div></div>
    </div>
  );
}
