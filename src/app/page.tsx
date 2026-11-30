import Link from 'next/link';
import { QrCode, ChefHat, ConciergeBell, CreditCard, BarChart3, ShieldCheck, Smartphone, Zap, Store, Check } from 'lucide-react';
import { createServer } from '@/lib/supabase/server';
import { ContactForm } from '@/components/ContactForm';
import { inr } from '@/lib/utils';

export const revalidate = 60;

async function loadPublic() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return { plans: [], settings: {} as Record<string, any> };
  try {
    const sb = createServer();
    const [{ data: plans }, { data: ps }] = await Promise.all([
      sb.from('subscription_plans').select('*').eq('active', true).order('sort_order'),
      sb.from('platform_settings').select('key,value'),
    ]);
    return { plans: plans ?? [], settings: Object.fromEntries((ps ?? []).map((r: any) => [r.key, r.value])) };
  } catch { return { plans: [], settings: {} as Record<string, any> }; }
}

const features = [
  { icon: QrCode, t: 'QR table ordering', d: 'Every table gets its own QR. Guests order without installing anything or creating an account.' },
  { icon: ChefHat, t: 'Kitchen display (KDS)', d: 'Orders land on the kitchen TV instantly with sound, flashing alerts and prep timers.' },
  { icon: ConciergeBell, t: 'Waiter dashboard', d: 'Ready orders appear the moment the kitchen marks them. Serve and collect payment from one screen.' },
  { icon: CreditCard, t: 'Three payment options', d: 'Online (UPI/gateway, verified by webhook), cash at table, or cash at counter.' },
  { icon: BarChart3, t: 'Reports & exports', d: 'Daily to yearly sales, item and category breakdowns, peak hours. CSV and PDF export.' },
  { icon: ShieldCheck, t: 'True multi-tenant security', d: 'Every record is tied to a restaurant and protected by database-level Row Level Security.' },
];

const faqs = [
  ['Do my customers need to install an app?', 'No. They scan the table QR and order in the browser. No account is needed.'],
  ['Can I run more than one restaurant?', 'Each restaurant has its own isolated account, menu, tables, staff and reports.'],
  ['How do online payments work?', 'Payments are only marked successful after the gateway confirms them through a verified webhook, never from a button click.'],
  ['Is the estimated time guaranteed?', 'No. It is an estimate based on item preparation times and current kitchen load, and is labelled that way for customers.'],
  ['Can I change plans later?', 'Yes. Plans, limits and billing cycles are managed by the platform admin and can be changed at any time.'],
];

export default async function Home() {
  const { plans, settings } = await loadPublic();
  const testimonials: { name: string; role: string; quote: string }[] = Array.isArray(settings.testimonials) ? settings.testimonials : [];
  const contact = settings.contact ?? {};

  return (
    <main className="overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-navy-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand-400 to-brand-600 text-navy-950"><Zap size={18} /></span>
            Dine<span className="text-brand-500">Flow</span>
          </Link>
          <nav className="hidden gap-6 text-sm text-slate-300 md:flex">
            <a href="#how">How it works</a><a href="#features">Features</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a><a href="#contact">Contact</a>
          </nav>
          <div className="flex gap-2">
            <Link href="/login" className="btn-ghost">Log in</Link>
            <Link href="/register" className="btn-primary">Start free trial</Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_70%_0%,rgba(255,154,31,.18),transparent),radial-gradient(40%_40%_at_0%_30%,rgba(34,51,106,.6),transparent)]" />
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div className="animate-fadeUp">
            <span className="badge bg-brand-500/15 text-brand-400">Built for Indian restaurants</span>
            <h1 className="mt-4 font-display text-4xl font-bold leading-tight md:text-6xl">Smart Ordering.<br /><span className="text-brand-500">Faster Service.</span><br />Better Business.</h1>
            <p className="mt-5 max-w-lg text-lg text-slate-300">Guests scan a QR, order from their phone, and track it live. Your kitchen sees it instantly. Your waiters serve it faster.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className="btn-primary px-6 py-3">Register your restaurant</Link>
              <a href="#how" className="btn-ghost px-6 py-3">See how it works</a>
            </div>
          </div>
          <div aria-label="Illustration of the customer ordering screen" className="mx-auto w-full max-w-sm animate-fadeUp">
            <div className="rounded-[2rem] border border-white/15 bg-navy-900 p-3 shadow-2xl shadow-brand-600/10">
              <div className="rounded-[1.5rem] bg-navy-800 p-4">
                <div className="mb-3 flex items-center justify-between text-xs text-slate-400"><span>Table 4</span><span className="badge bg-emerald-500/20 text-emerald-300">Illustration</span></div>
                {['Paneer Tikka', 'Butter Naan', 'Masala Chai'].map((n, i) => (
                  <div key={n} className="mb-2 flex items-center gap-3 rounded-xl bg-navy-900 p-3">
                    <div className="grid h-12 w-12 place-items-center rounded-lg bg-gradient-to-br from-brand-400/30 to-brand-700/30 text-xl">{['🍢', '🫓', '☕'][i]}</div>
                    <div className="flex-1"><p className="text-sm font-semibold">{n}</p><p className="text-xs text-slate-400">Your menu item here</p></div>
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-500 text-navy-950">+</span>
                  </div>
                ))}
                <div className="mt-3 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 py-2.5 text-center text-sm font-bold text-navy-950">View cart</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="font-display text-3xl font-bold md:text-4xl">How it works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {[[Smartphone, 'Scan', 'Guest scans the QR on their table.'], [QrCode, 'Order', 'Browses the menu, customises, pays.'], [ChefHat, 'Cook', 'Kitchen TV shows the order instantly.'], [ConciergeBell, 'Serve', 'Waiter is alerted the moment it is ready.']].map(([Icon, t, d]: any, i) => (
            <div key={t} className="card"><div className="mb-3 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-500/15 text-brand-400"><Icon size={20} /></span><span className="text-sm text-slate-500">Step {i + 1}</span></div><h3 className="font-semibold">{t}</h3><p className="mt-1 text-sm text-slate-400">{d}</p></div>
          ))}
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <div className="card"><h3 className="mb-3 font-semibold">Customer QR ordering <span className="badge ml-2 bg-white/10 text-slate-300">Illustration</span></h3>
            <p className="text-sm text-slate-400">Table and restaurant are detected from the QR. Guests choose items, add-ons and notes, pick a payment option, then follow a live progress timeline with a clearly labelled time estimate.</p></div>
          <div className="card"><h3 className="mb-3 font-semibold">Kitchen display <span className="badge ml-2 bg-white/10 text-slate-300">Illustration</span></h3>
            <div className="grid grid-cols-4 gap-2 text-center text-[10px] font-bold uppercase text-slate-400">
              {['New', 'Accepted', 'Preparing', 'Ready'].map((c, i) => (<div key={c} className="rounded-lg bg-navy-900 p-2"><p className={['text-sky-300', 'text-indigo-300', 'text-amber-300', 'text-emerald-300'][i]}>{c}</p><div className="mt-2 h-10 rounded bg-white/5" /></div>))}
            </div>
            <p className="mt-3 text-sm text-slate-400">Large cards, sound and flashing alerts, prep timers and full-screen mode for continuous operation.</p></div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="font-display text-3xl font-bold md:text-4xl">Everything your restaurant needs</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, t, d }) => (
            <div key={t} className="card transition hover:-translate-y-1 hover:border-brand-500/40"><Icon className="text-brand-500" /><h3 className="mt-3 font-semibold">{t}</h3><p className="mt-1 text-sm text-slate-400">{d}</p></div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="font-display text-3xl font-bold md:text-4xl">Simple pricing</h2>
        {plans.length === 0 ? (
          <p className="card mt-8 text-slate-400">Pricing plans will appear here once they are configured by the platform administrator.</p>
        ) : (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((p: any) => (
              <div key={p.id} className={`card flex flex-col ${p.name === 'Professional' ? 'border-brand-500/60' : ''}`}>
                <h3 className="font-semibold">{p.name}</h3>
                <p className="mt-3 text-3xl font-bold">{p.is_trial ? 'Free' : Number(p.monthly_price) > 0 ? inr(p.monthly_price) : 'Custom'}<span className="text-sm font-normal text-slate-400">{Number(p.monthly_price) > 0 ? ' /month' : ''}</span></p>
                {Number(p.yearly_price) > 0 && <p className="text-xs text-slate-400">or {inr(p.yearly_price)} /year</p>}
                {p.is_trial && <p className="text-xs text-slate-400">{p.trial_days}-day trial</p>}
                <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-300">
                  <li className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-brand-500" />{p.max_tables ? `Up to ${p.max_tables} tables` : 'Unlimited tables'}</li>
                  <li className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-brand-500" />{p.max_staff ? `Up to ${p.max_staff} staff` : 'Unlimited staff'}</li>
                  {(p.features ?? []).map((f: string) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-brand-500" />{f}</li>)}
                </ul>
                <Link href={Number(p.monthly_price) > 0 || p.is_trial ? '/register' : '#contact'} className="btn-primary mt-5">{p.is_trial ? 'Start free trial' : Number(p.monthly_price) > 0 ? 'Get started' : 'Contact sales'}</Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Testimonials: only real ones added by the platform admin */}
      {testimonials.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="font-display text-3xl font-bold md:text-4xl">Loved by restaurant teams</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {testimonials.map((t) => (<figure key={t.name} className="card"><blockquote className="text-slate-200">“{t.quote}”</blockquote><figcaption className="mt-3 text-sm text-slate-400">{t.name}, {t.role}</figcaption></figure>))}
          </div>
        </section>
      )}

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-4 py-16">
        <h2 className="font-display text-3xl font-bold md:text-4xl">FAQ</h2>
        <div className="mt-8 space-y-3">
          {faqs.map(([q, a]) => (<details key={q} className="card group"><summary className="cursor-pointer list-none font-medium">{q}</summary><p className="mt-2 text-sm text-slate-400">{a}</p></details>))}
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="mx-auto grid max-w-6xl gap-8 px-4 py-16 md:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl font-bold md:text-4xl">Contact us</h2>
          <p className="mt-3 text-slate-400">Questions about plans, onboarding or Enterprise needs? Send us a message.</p>
          {(contact.email || contact.phone) && <p className="mt-4 text-sm text-slate-300">{contact.email}{contact.email && contact.phone ? ' · ' : ''}{contact.phone}</p>}
        </div>
        <ContactForm />
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-sm text-slate-500">
        © {new Date().getFullYear()} DineFlow · <Link href="/legal/terms" className="hover:text-slate-300">Terms</Link> · <Link href="/legal/privacy" className="hover:text-slate-300">Privacy</Link>
      </footer>
    </main>
  );
}
