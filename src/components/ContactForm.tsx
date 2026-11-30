'use client';
import { useState } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export function ContactForm() {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [err, setErr] = useState('');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get('name') || '').trim();
    const email = String(f.get('email') || '').trim();
    const message = String(f.get('message') || '').trim();
    if (name.length < 2) return fail('Please enter your name.');
    if (!/^\S+@\S+\.\S+$/.test(email)) return fail('Please enter a valid email.');
    if (message.length < 10) return fail('Message must be at least 10 characters.');
    if (!isSupabaseConfigured()) return fail('Backend is not configured yet.');
    setState('sending');
    const { error } = await createClient().from('contact_messages').insert({ name, email, message });
    if (error) return fail('Could not send your message. Please try again.');
    setState('done');
  }
  function fail(m: string) { setErr(m); setState('error'); }

  if (state === 'done') return <div className="card text-center text-emerald-300">Thanks! We received your message and will reply by email.</div>;
  return (
    <form onSubmit={submit} className="card space-y-4" noValidate>
      <div><label className="label" htmlFor="c-name">Name</label><input id="c-name" name="name" className="input" required /></div>
      <div><label className="label" htmlFor="c-email">Email</label><input id="c-email" name="email" type="email" className="input" required /></div>
      <div><label className="label" htmlFor="c-msg">Message</label><textarea id="c-msg" name="message" rows={4} className="input" required /></div>
      {state === 'error' && <p role="alert" className="text-sm text-red-300">{err}</p>}
      <button className="btn-primary w-full" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send message'}</button>
    </form>
  );
}
