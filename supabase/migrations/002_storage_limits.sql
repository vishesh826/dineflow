-- Storage buckets (public read, tenant-scoped write: first path segment must be the restaurant_id)
insert into storage.buckets (id, name, public) values ('menu-images', 'menu-images', true), ('logos', 'logos', true)
on conflict (id) do nothing;

create policy "tenant_images_read" on storage.objects for select using (bucket_id in ('menu-images', 'logos'));
create policy "tenant_images_write" on storage.objects for insert to authenticated
  with check (bucket_id in ('menu-images', 'logos') and has_role(((storage.foldername(name))[1])::uuid, array['owner','manager']::app_role[]));
create policy "tenant_images_update" on storage.objects for update to authenticated
  using (bucket_id in ('menu-images', 'logos') and has_role(((storage.foldername(name))[1])::uuid, array['owner','manager']::app_role[]));
create policy "tenant_images_delete" on storage.objects for delete to authenticated
  using (bucket_id in ('menu-images', 'logos') and has_role(((storage.foldername(name))[1])::uuid, array['owner','manager']::app_role[]));

-- Plan limits enforced in the database (cannot be bypassed from the client)
create function plan_for(rid uuid) returns subscription_plans language sql stable security definer set search_path = public as $$
  select p.* from subscriptions s join subscription_plans p on p.id = s.plan_id where s.restaurant_id = rid order by s.created_at desc limit 1 $$;

create function enforce_table_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare p subscription_plans; n int;
begin
  p := plan_for(new.restaurant_id);
  if p.max_tables is not null then
    select count(*) into n from restaurant_tables where restaurant_id = new.restaurant_id;
    if n >= p.max_tables then raise exception 'Your plan allows up to % tables. Upgrade to add more.', p.max_tables; end if;
  end if;
  return new;
end $$;
create trigger tables_limit before insert on restaurant_tables for each row execute function enforce_table_limit();

create function enforce_staff_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare p subscription_plans; n int;
begin
  if new.role = 'owner' then return new; end if;
  p := plan_for(new.restaurant_id);
  if p.max_staff is not null then
    select count(*) into n from staff where restaurant_id = new.restaurant_id and role <> 'owner' and active;
    if n >= p.max_staff then raise exception 'Your plan allows up to % staff accounts. Upgrade to add more.', p.max_staff; end if;
  end if;
  return new;
end $$;
create trigger staff_limit before insert on staff for each row execute function enforce_staff_limit();

-- Monthly order limit, enforced inside place_order's insert
create function enforce_order_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare p subscription_plans; n int;
begin
  p := plan_for(new.restaurant_id);
  if p.max_orders_per_month is not null then
    select count(*) into n from orders where restaurant_id = new.restaurant_id and created_at >= date_trunc('month', now());
    if n >= p.max_orders_per_month then raise exception 'This restaurant has reached its monthly order limit'; end if;
  end if;
  return new;
end $$;
create trigger orders_limit before insert on orders for each row execute function enforce_order_limit();

-- Super admin overview numbers
create function admin_overview() returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_super_admin() then raise exception 'Not permitted'; end if;
  return json_build_object(
    'restaurants', (select count(*) from restaurants),
    'active', (select count(*) from restaurants where status = 'active'),
    'inactive', (select count(*) from restaurants where status <> 'active'),
    'orders', (select count(*) from orders),
    'staff', (select count(*) from staff),
    'mrr', (select coalesce(sum(case when s.billing_cycle = 'monthly' then p.monthly_price else p.yearly_price / 12 end), 0)
            from subscriptions s join subscription_plans p on p.id = s.plan_id where s.status = 'active' and s.current_period_end > now()),
    'expiring', (select coalesce(json_agg(x), '[]') from (select r.name, s.current_period_end, s.status from subscriptions s join restaurants r on r.id = s.restaurant_id
                  where s.status in ('trial','active') and s.current_period_end between now() and now() + interval '7 days' order by s.current_period_end) x));
end $$;

-- Subscription expiry reminders for restaurant owners (call daily via pg_cron or a scheduled Edge Function)
create function create_expiry_reminders() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into notifications (restaurant_id, target_role, kind, message)
  select s.restaurant_id, 'owner', 'subscription_expiry', 'Your subscription ends on ' || to_char(s.current_period_end, 'DD Mon YYYY') || '. Renew to keep taking orders.'
  from subscriptions s where s.status in ('trial','active') and s.current_period_end between now() and now() + interval '3 days'
    and not exists (select 1 from notifications n2 where n2.restaurant_id = s.restaurant_id and n2.kind = 'subscription_expiry' and n2.created_at > now() - interval '1 day');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function create_expiry_reminders() from public, anon, authenticated;
grant execute on function create_expiry_reminders() to service_role;
