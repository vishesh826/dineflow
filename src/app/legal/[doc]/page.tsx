import { notFound } from 'next/navigation';
import { createServer } from '@/lib/supabase/server';

export default async function Legal({ params }: { params: { doc: string } }) {
  const key = params.doc === 'terms' ? 'terms' : params.doc === 'privacy' ? 'privacy' : null;
  if (!key) notFound();
  let text = '';
  try {
    const { data } = await createServer().from('platform_settings').select('value').eq('key', key).maybeSingle();
    text = typeof data?.value === 'string' ? data.value : '';
  } catch { /* not configured */ }
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-display text-3xl font-bold">{key === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'}</h1>
      <div className="mt-6 whitespace-pre-wrap text-slate-300">{text || 'This document has not been published yet. The platform administrator can add it under Platform Settings.'}</div>
    </main>
  );
}
