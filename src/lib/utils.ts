export const inr = (n: number | string | null | undefined) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n ?? 0));

export const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const STATUS_LABEL: Record<string, string> = {
  placed: 'Order Placed', accepted: 'Order Accepted', preparing: 'Preparing', almost_ready: 'Almost Ready',
  ready: 'Ready for Serving', served: 'Served', completed: 'Completed', rejected: 'Rejected', cancelled: 'Cancelled',
};
export const STATUS_COLOR: Record<string, string> = {
  placed: 'bg-sky-500/20 text-sky-300', accepted: 'bg-indigo-500/20 text-indigo-300', preparing: 'bg-amber-500/20 text-amber-300',
  almost_ready: 'bg-orange-500/20 text-orange-300', ready: 'bg-emerald-500/20 text-emerald-300', served: 'bg-teal-500/20 text-teal-300',
  completed: 'bg-slate-500/20 text-slate-300', rejected: 'bg-red-500/20 text-red-300', cancelled: 'bg-red-500/20 text-red-300',
};
export const TIMELINE = ['placed', 'accepted', 'preparing', 'almost_ready', 'ready', 'served', 'completed'] as const;

export function beep() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    [880, 1175, 880].forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.22 + 0.2);
      o.start(ctx.currentTime + i * 0.22); o.stop(ctx.currentTime + i * 0.22 + 0.2);
    });
  } catch { /* audio blocked until user interaction */ }
}

export function browserNotify(title: string, body: string) {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(title, { body });
}

export function downloadCSV(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename; a.click();
}
