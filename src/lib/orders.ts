import { createClient } from '@/lib/supabase/client';

export type OrderRow = {
  id: string; order_no: number; status: string; total: number; notes: string | null; priority: boolean; estimated_minutes: number | null;
  created_at: string; updated_at: string; cancel_reason: string | null;
  restaurant_tables: { number: string } | null;
  order_items: { id: string; name: string; variant_name: string | null; addons: { name: string }[]; qty: number; note: string | null; line_total: number }[];
  payments: { id: string; method: 'online' | 'cash_table' | 'cash_counter'; status: 'pending' | 'paid' | 'failed' | 'refunded'; amount: number; paid_at: string | null }[];
};

export const ORDER_SELECT = '*, restaurant_tables(number), order_items(*), payments(id,method,status,amount,paid_at)';

export async function fetchOrders(rid: string, opts: { statuses?: string[]; since?: string; limit?: number } = {}) {
  let q = createClient().from('orders').select(ORDER_SELECT).eq('restaurant_id', rid).order('created_at', { ascending: true });
  if (opts.statuses) q = q.in('status', opts.statuses);
  if (opts.since) q = q.gte('created_at', opts.since);
  if (opts.limit) q = q.limit(opts.limit);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as OrderRow[];
}

export async function setStatus(orderId: string, status: string, reason?: string, est?: number) {
  const { error } = await createClient().rpc('set_order_status', { p_order_id: orderId, p_status: status, p_reason: reason ?? null, p_est: est ?? null });
  if (error) throw new Error(error.message.replace(/^.*?:\s*/, ''));
}

export async function collectCash(orderId: string) {
  const { error } = await createClient().rpc('mark_cash_collected', { p_order_id: orderId });
  if (error) throw new Error(error.message.replace(/^.*?:\s*/, ''));
}

/** Subscribes to changes for one restaurant. Returns an unsubscribe function. */
export function subscribeRestaurant(rid: string, name: string, tables: string[], onChange: (table: string, payload: any) => void) {
  const sb = createClient();
  let ch = sb.channel(`${name}-${rid}`);
  for (const t of tables) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: `restaurant_id=eq.${rid}` }, (p) => onChange(t, p));
  ch.subscribe();
  return () => { sb.removeChannel(ch); };
}
