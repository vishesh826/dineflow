import { isSupabaseConfigured } from '@/lib/supabase/client';

export function ConfigNotice() {
  if (isSupabaseConfigured()) return null;
  return (
    <div role="alert" className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
      Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and add your project URL and anon key.
    </div>
  );
}
