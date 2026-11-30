-- Subscription payment ledger. Recorded by the platform admin (manual/offline renewals) or by a future billing webhook.
create table subscription_payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  subscription_id uuid references subscriptions on delete set null,
  plan_id uuid references subscription_plans,
  billing_cycle text not null check (billing_cycle in ('monthly','yearly')),
  amount numeric(10,2) not null check (amount >= 0),
  reference text,
  recorded_by uuid references auth.users,
  created_at timestamptz not null default now()
);
create index on subscription_payments (restaurant_id, created_at desc);
alter table subscription_payments enable row level security;
create policy sp_sel on subscription_payments for select using (is_super_admin() or has_role(restaurant_id, array['owner']::app_role[]));
-- no insert/update policy: writes only through admin_renew_subscription

create function admin_renew_subscription(p_sub uuid, p_plan uuid, p_cycle text, p_amount numeric, p_ref text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s subscriptions; base timestamptz;
begin
  if not is_super_admin() then raise exception 'Not permitted'; end if;
  if p_cycle not in ('monthly','yearly') then raise exception 'Invalid billing cycle'; end if;
  select * into s from subscriptions where id = p_sub for update;
  if s.id is null then raise exception 'Subscription not found'; end if;
  base := greatest(now(), s.current_period_end);
  update subscriptions set plan_id = p_plan, status = 'active', billing_cycle = p_cycle,
    current_period_end = base + case when p_cycle = 'yearly' then interval '1 year' else interval '1 month' end where id = s.id;
  insert into subscription_payments (restaurant_id, subscription_id, plan_id, billing_cycle, amount, reference, recorded_by)
    values (s.restaurant_id, s.id, p_plan, p_cycle, p_amount, p_ref, auth.uid());
end $$;

-- Marks lapsed subscriptions as expired (schedule daily with pg_cron or an Edge Function)
create function expire_subscriptions() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update subscriptions set status = 'expired' where status in ('trial','active') and current_period_end <= now();
  get diagnostics n = row_count; return n;
end $$;
revoke all on function expire_subscriptions() from public, anon, authenticated;
grant execute on function expire_subscriptions() to service_role;

-- Optional (requires pg_cron extension enabled in Supabase):
-- select cron.schedule('dineflow-expire', '5 0 * * *', $$select expire_subscriptions(); select create_expiry_reminders();$$);
