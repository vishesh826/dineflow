'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export type Ctx = {
  loading: boolean; userId: string | null; isSuperAdmin: boolean;
  rid: string | null; role: string | null; slug: string | null; restaurantName: string | null; restaurantStatus: string | null; fullName: string | null;
};

export function useStaff(): Ctx {
  const router = useRouter();
  const [ctx, setCtx] = useState<Ctx>({ loading: true, userId: null, isSuperAdmin: false, rid: null, role: null, slug: null, restaurantName: null, restaurantStatus: null, fullName: null });

  useEffect(() => {
    const sb = createClient();
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return router.replace('/login');

      let { data: staff } = await sb.from('staff').select('role,restaurant_id,restaurants(name,slug,status)').eq('user_id', user.id).eq('active', true).limit(1);

      // Completes registration if the owner had to confirm their email first.
      if (!staff?.length) {
        const raw = sessionStorage.getItem('dineflow_pending_restaurant');
        if (raw) {
          const p = JSON.parse(raw);
          const { error } = await sb.rpc('register_restaurant', { p_name: p.name, p_slug: p.slug, p_phone: p.phone || null, p_address: p.address || null, p_gst: p.gst || null });
          if (!error) { sessionStorage.removeItem('dineflow_pending_restaurant'); ({ data: staff } = await sb.from('staff').select('role,restaurant_id,restaurants(name,slug,status)').eq('user_id', user.id).eq('active', true).limit(1)); }
        }
      }
      const { data: prof } = await sb.from('profiles').select('is_super_admin,full_name').eq('id', user.id).maybeSingle();
      const s: any = staff?.[0];
      setCtx({ loading: false, userId: user.id, isSuperAdmin: !!prof?.is_super_admin, fullName: prof?.full_name ?? null,
        rid: s?.restaurant_id ?? null, role: s?.role ?? null, slug: s?.restaurants?.slug ?? null, restaurantName: s?.restaurants?.name ?? null, restaurantStatus: s?.restaurants?.status ?? null });
    })();
  }, [router]);

  return ctx;
}

export async function signOut() { await createClient().auth.signOut(); window.location.href = '/login'; }
