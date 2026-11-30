'use client';
import { createContext, useContext } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, UtensilsCrossed, QrCode, ClipboardList, Users, Settings, BarChart3, LogOut, ChefHat, ConciergeBell, ExternalLink } from 'lucide-react';
import { useStaff, signOut, type Ctx } from '@/lib/useStaff';
import { cn } from '@/lib/utils';

const DashCtx = createContext<Ctx | null>(null);
export const useDash = () => useContext(DashCtx)!;

const nav = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/orders', label: 'Orders', icon: ClipboardList },
  { href: '/dashboard/menu', label: 'Menu', icon: UtensilsCrossed },
  { href: '/dashboard/tables', label: 'Tables & QR', icon: QrCode },
  { href: '/dashboard/staff', label: 'Staff', icon: Users, ownerOnly: true },
  { href: '/dashboard/reports', label: 'Reports', icon: BarChart3 },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

export function DashShell({ children }: { children: React.ReactNode }) {
  const ctx = useStaff();
  const path = usePathname();

  if (ctx.loading) return <main className="grid min-h-screen place-items-center text-slate-400">Loading…</main>;
  if (!ctx.rid) return <main className="grid min-h-screen place-items-center p-6"><div className="card max-w-sm text-center"><p className="font-semibold">No restaurant linked to this account</p><p className="mt-2 text-sm text-slate-400">Register a restaurant, or ask your owner to create a staff login for you.</p><button onClick={signOut} className="btn-ghost mt-4">Log out</button></div></main>;
  if (!['owner', 'manager'].includes(ctx.role ?? '')) return <main className="grid min-h-screen place-items-center p-6"><div className="card max-w-sm text-center"><p className="font-semibold">Admin panel is for owners and managers</p><Link href={ctx.role === 'kitchen' ? '/kitchen' : '/waiter'} className="btn-primary mt-4">Go to your dashboard</Link></div></main>;

  const items = nav.filter((n) => !n.ownerOnly || ctx.role === 'owner');
  return (
    <DashCtx.Provider value={ctx}>
      <div className="min-h-screen md:flex">
        <aside className="no-print border-b border-white/10 bg-navy-900 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between p-4 md:block"><div><p className="font-display text-lg font-bold">Dine<span className="text-brand-500">Flow</span></p><p className="truncate text-xs text-slate-400">{ctx.restaurantName}</p></div>
            <button onClick={signOut} className="btn-ghost md:hidden" aria-label="Log out"><LogOut size={16} /></button></div>
          <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible md:pb-0">
            {items.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className={cn('flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm', path === href ? 'bg-brand-500/15 font-semibold text-brand-400' : 'text-slate-300 hover:bg-white/5')}><Icon size={16} />{label}</Link>))}
            <hr className="my-2 hidden border-white/10 md:block" />
            <Link href="/kitchen" className="hidden items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-300 hover:bg-white/5 md:flex"><ChefHat size={16} />Kitchen display</Link>
            <Link href="/waiter" className="hidden items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-300 hover:bg-white/5 md:flex"><ConciergeBell size={16} />Waiter view</Link>
            {ctx.slug && <p className="hidden px-3 py-2 text-xs text-slate-500 md:block"><ExternalLink size={12} className="mr-1 inline" />/r/{ctx.slug}</p>}
          </nav>
          <button onClick={signOut} className="btn-ghost m-3 hidden md:flex"><LogOut size={16} />Log out</button>
        </aside>
        <main className="min-w-0 flex-1 p-4 md:p-8">
          {ctx.restaurantStatus !== 'active' && <p role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">This restaurant account is {ctx.restaurantStatus}. Customers cannot order until it is reactivated.</p>}
          {children}
        </main>
      </div>
    </DashCtx.Provider>
  );
}
