-- DineFlow multi-tenant schema. Run in Supabase SQL editor (or supabase db push).
create extension if not exists pgcrypto;

create type app_role as enum ('owner','manager','kitchen','waiter','cashier');
create type order_status as enum ('placed','accepted','preparing','almost_ready','ready','served','completed','rejected','cancelled');
create type payment_method as enum ('online','cash_table','cash_counter');
create type payment_status as enum ('pending','paid','failed','refunded');

-- ---------- Platform ----------
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text, phone text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create table subscription_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  monthly_price numeric(10,2) not null default 0,
  yearly_price numeric(10,2) not null default 0,
  trial_days int not null default 0,
  max_tables int, max_staff int, max_orders_per_month int,
  features jsonb not null default '[]',
  is_trial boolean not null default false,
  active boolean not null default true,
  sort_order int not null default 0
);
create table platform_settings (
  key text primary key, value jsonb not null, updated_at timestamptz default now()
);
create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null, email text not null, message text not null,
  created_at timestamptz default now()
);

-- ---------- Tenants ----------
create table restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name text not null,
  logo_url text, address text, phone text, gst_number text,
  opening_hours jsonb not null default '{}',
  owner_id uuid not null references auth.users,
  status text not null default 'active' check (status in ('active','suspended','inactive')),
  created_at timestamptz not null default now()
);
create table staff (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role app_role not null,
  full_name text,
  active boolean not null default true,
  created_at timestamptz default now(),
  unique (restaurant_id, user_id)
);
create index on staff (user_id);
create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  plan_id uuid not null references subscription_plans,
  status text not null default 'trial' check (status in ('trial','active','expired','cancelled')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly','yearly')),
  current_period_end timestamptz not null,
  created_at timestamptz default now()
);
create index on subscriptions (restaurant_id);
create table restaurant_settings (
  restaurant_id uuid primary key references restaurants on delete cascade,
  tax_percent numeric(5,2) not null default 5,
  service_charge_percent numeric(5,2) not null default 0,
  packaging_charge numeric(10,2) not null default 0,
  currency text not null default 'INR',
  upi_id text,
  online_payments_enabled boolean not null default false,
  partial_payments_enabled boolean not null default false,
  refunds_enabled boolean not null default false,
  last_order_no int not null default 0
);
create table restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  number text not null,
  qr_token text not null unique default encode(gen_random_bytes(12),'hex'),
  active boolean not null default true,
  unique (restaurant_id, number)
);
create table menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  name text not null, sort_order int default 0, active boolean default true
);
create table menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  category_id uuid references menu_categories on delete set null,
  name text not null, description text, image_url text,
  price numeric(10,2) not null check (price >= 0),
  is_veg boolean not null default true,
  is_bestseller boolean not null default false,
  prep_minutes int not null default 10,
  available boolean not null default true
);
create index on menu_items (restaurant_id, category_id);
create table item_variants (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  item_id uuid not null references menu_items on delete cascade,
  name text not null, price numeric(10,2) not null check (price >= 0)
);
create table item_addons (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  item_id uuid not null references menu_items on delete cascade,
  name text not null, price numeric(10,2) not null default 0 check (price >= 0)
);
create table orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  table_id uuid not null references restaurant_tables,
  order_no int not null,
  session_token text not null default encode(gen_random_bytes(16),'hex'),
  idempotency_key text not null,
  status order_status not null default 'placed',
  subtotal numeric(10,2) not null, tax numeric(10,2) not null default 0,
  service_charge numeric(10,2) not null default 0,
  packaging_charge numeric(10,2) not null default 0,
  discount numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  estimated_minutes int,
  priority boolean not null default false,
  notes text, cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, order_no),
  unique (restaurant_id, idempotency_key)
);
create index on orders (restaurant_id, status, created_at desc);
create table order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  order_id uuid not null references orders on delete cascade,
  item_id uuid references menu_items on delete set null,
  name text not null, variant_name text,
  addons jsonb not null default '[]',
  unit_price numeric(10,2) not null, qty int not null check (qty > 0),
  line_total numeric(10,2) not null, note text
);
create index on order_items (order_id);
create table order_status_history (
  id bigserial primary key,
  restaurant_id uuid not null references restaurants on delete cascade,
  order_id uuid not null references orders on delete cascade,
  status order_status not null, reason text,
  changed_by uuid references auth.users,
  created_at timestamptz default now()
);
create table payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  order_id uuid not null references orders on delete cascade,
  method payment_method not null,
  status payment_status not null default 'pending',
  amount numeric(10,2) not null,
  gateway_ref text unique,
  collected_by uuid references auth.users,
  paid_at timestamptz,
  created_at timestamptz default now()
);
create unique index one_paid_per_order on payments (order_id) where status = 'paid';
create index on payments (restaurant_id, created_at desc);
create table notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants on delete cascade,
  target_role app_role, kind text not null, message text not null,
  order_id uuid references orders on delete cascade,
  read boolean default false, created_at timestamptz default now()
);
create table activity_logs (
  id bigserial primary key,
  restaurant_id uuid references restaurants on delete cascade,
  user_id uuid, action text not null, detail jsonb,
  created_at timestamptz default now()
);

-- ---------- Helpers ----------
create function is_super_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select is_super_admin from profiles where id = auth.uid()), false) $$;

create function has_role(rid uuid, roles app_role[]) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from staff where restaurant_id = rid and user_id = auth.uid() and active and role = any(roles)) $$;

create function restaurant_is_live(rid uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from restaurants r join subscriptions s on s.restaurant_id = r.id
   where r.id = rid and r.status = 'active' and s.status in ('trial','active') and s.current_period_end > now()) $$;

-- new auth user -> profile
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as
$$ begin insert into profiles (id, full_name) values (new.id, new.raw_user_meta_data->>'full_name'); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------- Row Level Security ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','subscription_plans','platform_settings','contact_messages','restaurants','staff','subscriptions',
    'restaurant_settings','restaurant_tables','menu_categories','menu_items','item_variants','item_addons','orders','order_items',
    'order_status_history','payments','notifications','activity_logs'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- profiles: own row; super admin all. Users may only edit name/phone.
create policy profiles_sel on profiles for select using (id = auth.uid() or is_super_admin());
create policy profiles_upd on profiles for update using (id = auth.uid());
revoke update on profiles from authenticated;
grant update (full_name, phone) on profiles to authenticated;

-- plans & platform settings: public read, super admin write
create policy plans_sel on subscription_plans for select using (true);
create policy plans_all on subscription_plans for all using (is_super_admin()) with check (is_super_admin());
create policy ps_sel on platform_settings for select using (true);
create policy ps_all on platform_settings for all using (is_super_admin()) with check (is_super_admin());
create policy cm_ins on contact_messages for insert with check (true);
create policy cm_sel on contact_messages for select using (is_super_admin());

-- restaurants
create policy r_sel on restaurants for select using (is_super_admin() or has_role(id, array['owner','manager','kitchen','waiter','cashier']::app_role[]));
create policy r_upd on restaurants for update using (is_super_admin() or has_role(id, array['owner']::app_role[]));
revoke update on restaurants from authenticated;
grant update (name, logo_url, address, phone, gst_number, opening_hours) on restaurants to authenticated;
-- super admin changes status via function below

create policy staff_sel on staff for select using (user_id = auth.uid() or is_super_admin() or has_role(restaurant_id, array['owner','manager']::app_role[]));
create policy staff_all on staff for all using (has_role(restaurant_id, array['owner']::app_role[]))
  with check (has_role(restaurant_id, array['owner']::app_role[]) and role <> 'owner');

create policy sub_sel on subscriptions for select using (is_super_admin() or has_role(restaurant_id, array['owner']::app_role[]));
create policy sub_all on subscriptions for all using (is_super_admin()) with check (is_super_admin());

-- tenant config tables: any staff read, owner/manager write
do $$
declare t text;
begin
  foreach t in array array['restaurant_settings','restaurant_tables','menu_categories','menu_items','item_variants','item_addons'] loop
    execute format('create policy %I on %I for select using (is_super_admin() or has_role(restaurant_id, array[''owner'',''manager'',''kitchen'',''waiter'',''cashier'']::app_role[]))', t||'_sel', t);
    execute format('create policy %I on %I for all using (has_role(restaurant_id, array[''owner'',''manager'']::app_role[])) with check (has_role(restaurant_id, array[''owner'',''manager'']::app_role[]))', t||'_w', t);
  end loop;
end $$;

-- orders & related: staff read only; all writes go through security-definer functions
do $$
declare t text;
begin
  foreach t in array array['orders','order_items','order_status_history','payments','activity_logs'] loop
    execute format('create policy %I on %I for select using (is_super_admin() or has_role(restaurant_id, array[''owner'',''manager'',''kitchen'',''waiter'',''cashier'']::app_role[]))', t||'_sel', t);
  end loop;
end $$;
create policy notif_sel on notifications for select using (has_role(restaurant_id, array['owner','manager','kitchen','waiter','cashier']::app_role[]));
create policy notif_upd on notifications for update using (has_role(restaurant_id, array['owner','manager','kitchen','waiter','cashier']::app_role[]));

-- ---------- Registration ----------
create function register_restaurant(p_name text, p_slug text, p_phone text default null, p_address text default null, p_gst text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid; plan subscription_plans;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into plan from subscription_plans where is_trial and active order by sort_order limit 1;
  if plan.id is null then raise exception 'No trial plan configured'; end if;
  insert into restaurants (slug, name, phone, address, gst_number, owner_id) values (lower(p_slug), p_name, p_phone, p_address, p_gst, auth.uid()) returning id into rid;
  insert into staff (restaurant_id, user_id, role) values (rid, auth.uid(), 'owner');
  insert into restaurant_settings (restaurant_id) values (rid);
  insert into subscriptions (restaurant_id, plan_id, status, current_period_end) values (rid, plan.id, 'trial', now() + make_interval(days => plan.trial_days));
  return rid;
end $$;

-- ---------- Public menu (anonymous customers) ----------
create function get_menu(p_slug text, p_qr_token text) returns json language plpgsql stable security definer set search_path = public as $$
declare r restaurants; t restaurant_tables; s restaurant_settings;
begin
  select * into r from restaurants where slug = p_slug;
  if r.id is null then raise exception 'Restaurant not found'; end if;
  select * into t from restaurant_tables where restaurant_id = r.id and qr_token = p_qr_token and active;
  if t.id is null then raise exception 'Invalid table QR'; end if;
  if not restaurant_is_live(r.id) then raise exception 'This restaurant is not accepting orders right now'; end if;
  select * into s from restaurant_settings where restaurant_id = r.id;
  return json_build_object(
    'restaurant', json_build_object('name', r.name, 'logo_url', r.logo_url),
    'table', json_build_object('number', t.number),
    'settings', json_build_object('tax_percent', s.tax_percent, 'service_charge_percent', s.service_charge_percent,
        'packaging_charge', s.packaging_charge, 'online_payments_enabled', s.online_payments_enabled),
    'categories', (select coalesce(json_agg(c order by c.sort_order), '[]') from menu_categories c where c.restaurant_id = r.id and c.active),
    'items', (select coalesce(json_agg(json_build_object(
        'id', i.id, 'category_id', i.category_id, 'name', i.name, 'description', i.description, 'image_url', i.image_url,
        'price', i.price, 'is_veg', i.is_veg, 'is_bestseller', i.is_bestseller, 'available', i.available,
        'variants', (select coalesce(json_agg(json_build_object('id', v.id, 'name', v.name, 'price', v.price)), '[]') from item_variants v where v.item_id = i.id),
        'addons', (select coalesce(json_agg(json_build_object('id', a.id, 'name', a.name, 'price', a.price)), '[]') from item_addons a where a.item_id = i.id)
      )), '[]') from menu_items i where i.restaurant_id = r.id));
end $$;

-- ---------- Place order (server-side pricing, idempotent) ----------
create function place_order(p_slug text, p_qr_token text, p_items jsonb, p_method payment_method, p_idem text, p_notes text default null)
returns json language plpgsql security definer set search_path = public as $$
declare r restaurants; t restaurant_tables; s restaurant_settings; o orders; it jsonb; mi menu_items; v item_variants;
  qty int; unit numeric; addon_total numeric; addon_names jsonb; line numeric; sub numeric := 0; v_tax numeric; v_svc numeric;
  n int; est int := 0; queue int; aid uuid; ad item_addons;
begin
  if p_idem is null or length(p_idem) < 8 then raise exception 'Missing idempotency key'; end if;
  select * into r from restaurants where slug = p_slug;
  if r.id is null or not restaurant_is_live(r.id) then raise exception 'Restaurant unavailable'; end if;
  select * into t from restaurant_tables where restaurant_id = r.id and qr_token = p_qr_token and active;
  if t.id is null then raise exception 'Invalid table'; end if;
  select * into o from orders where restaurant_id = r.id and idempotency_key = p_idem;
  if o.id is not null then
    return json_build_object('order_id', o.id, 'order_no', o.order_no, 'session_token', o.session_token, 'duplicate', true);
  end if;
  select * into s from restaurant_settings where restaurant_id = r.id;
  if p_method = 'online' and not s.online_payments_enabled then raise exception 'Online payments are not enabled'; end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Cart is empty'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'Too many items in one order'; end if;

  update restaurant_settings set last_order_no = last_order_no + 1 where restaurant_id = r.id returning last_order_no into n;
  select count(*) into queue from orders where restaurant_id = r.id and status in ('placed','accepted','preparing');
  insert into orders (restaurant_id, table_id, order_no, idempotency_key, subtotal, total, notes)
    values (r.id, t.id, n, p_idem, 0, 0, left(p_notes, 500)) returning * into o;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::int;
    if qty is null or qty < 1 or qty > 50 then raise exception 'Invalid quantity'; end if;
    select * into mi from menu_items where id = (it->>'item_id')::uuid and restaurant_id = r.id;
    if mi.id is null then raise exception 'Item not found'; end if;
    if not mi.available then raise exception '% is currently unavailable', mi.name; end if;
    unit := mi.price; v := null;
    if it->>'variant_id' is not null then
      select * into v from item_variants where id = (it->>'variant_id')::uuid and item_id = mi.id;
      if v.id is null then raise exception 'Invalid variant'; end if;
      unit := v.price;
    end if;
    addon_total := 0; addon_names := '[]';
    for aid in select (jsonb_array_elements_text(coalesce(it->'addon_ids', '[]')))::uuid loop
      select * into ad from item_addons where id = aid and item_id = mi.id;
      if ad.id is null then raise exception 'Invalid add-on'; end if;
      addon_total := addon_total + ad.price;
      addon_names := addon_names || jsonb_build_array(jsonb_build_object('name', ad.name, 'price', ad.price));
    end loop;
    line := (unit + addon_total) * qty;
    sub := sub + line;
    est := greatest(est, mi.prep_minutes);
    insert into order_items (restaurant_id, order_id, item_id, name, variant_name, addons, unit_price, qty, line_total, note)
      values (r.id, o.id, mi.id, mi.name, v.name, addon_names, unit + addon_total, qty, line, left(it->>'note', 200));
  end loop;

  v_tax := round(sub * s.tax_percent / 100, 2);
  v_svc := round(sub * s.service_charge_percent / 100, 2);
  update orders set subtotal = sub, tax = v_tax, service_charge = v_svc, packaging_charge = s.packaging_charge,
    total = sub + v_tax + v_svc + s.packaging_charge, estimated_minutes = est + least(queue * 2, 30) where id = o.id returning * into o;
  insert into payments (restaurant_id, order_id, method, amount) values (r.id, o.id, p_method, o.total);
  insert into order_status_history (restaurant_id, order_id, status) values (r.id, o.id, 'placed');
  insert into notifications (restaurant_id, target_role, kind, message, order_id)
    values (r.id, 'kitchen', 'new_order', 'New order #' || n || ' from table ' || t.number, o.id);
  return json_build_object('order_id', o.id, 'order_no', o.order_no, 'session_token', o.session_token, 'total', o.total, 'duplicate', false);
end $$;

-- ---------- Customer tracking (token-gated) ----------
create function track_order(p_order_id uuid, p_token text) returns json language plpgsql stable security definer set search_path = public as $$
declare o orders; r restaurants; t restaurant_tables; p payments;
begin
  select * into o from orders where id = p_order_id and session_token = p_token;
  if o.id is null then raise exception 'Order not found'; end if;
  select * into r from restaurants where id = o.restaurant_id;
  select * into t from restaurant_tables where id = o.table_id;
  select * into p from payments where order_id = o.id order by created_at desc limit 1;
  return json_build_object('order_no', o.order_no, 'restaurant', r.name, 'table', t.number, 'status', o.status,
    'estimated_minutes', o.estimated_minutes, 'created_at', o.created_at, 'cancel_reason', o.cancel_reason,
    'subtotal', o.subtotal, 'tax', o.tax, 'service_charge', o.service_charge, 'packaging_charge', o.packaging_charge, 'total', o.total,
    'payment_method', p.method, 'payment_status', p.status, 'session_token', o.session_token,
    'items', (select coalesce(json_agg(json_build_object('name', name, 'variant', variant_name, 'qty', qty, 'addons', addons, 'line_total', line_total)), '[]') from order_items where order_id = o.id),
    'history', (select coalesce(json_agg(json_build_object('status', status, 'at', created_at) order by id), '[]') from order_status_history where order_id = o.id));
end $$;

-- ---------- Staff status updates ----------
create function set_order_status(p_order_id uuid, p_status order_status, p_reason text default null, p_est int default null)
returns void language plpgsql security definer set search_path = public as $$
declare o orders; allowed app_role[]; paid boolean;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'Order not found'; end if;
  allowed := case
    when p_status in ('accepted','preparing','almost_ready','ready') then array['owner','manager','kitchen']
    when p_status = 'rejected' then array['owner','manager','kitchen']
    when p_status = 'served' then array['owner','manager','waiter']
    when p_status = 'completed' then array['owner','manager','waiter','cashier']
    when p_status = 'cancelled' then array['owner','manager']
    else array[]::text[] end::text[]::app_role[];
  if not has_role(o.restaurant_id, allowed) then raise exception 'Not permitted'; end if;
  if o.status in ('completed','cancelled','rejected') then raise exception 'Order is already closed'; end if;
  if p_status in ('rejected','cancelled') and coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  if p_status = 'completed' then
    select exists (select 1 from payments where order_id = o.id and status = 'paid') into paid;
    if not paid then raise exception 'Payment not collected yet'; end if;
  end if;
  update orders set status = p_status, cancel_reason = case when p_status in ('rejected','cancelled') then p_reason else cancel_reason end,
    estimated_minutes = coalesce(p_est, estimated_minutes), updated_at = now() where id = o.id;
  -- An ETA-only update (same status) must not add a duplicate timeline entry
  if p_status is distinct from o.status then
    insert into order_status_history (restaurant_id, order_id, status, reason, changed_by) values (o.restaurant_id, o.id, p_status, p_reason, auth.uid());
  end if;
  if p_status = 'ready' and o.status is distinct from 'ready' then
    insert into notifications (restaurant_id, target_role, kind, message, order_id)
      values (o.restaurant_id, 'waiter', 'order_ready', 'Order #' || o.order_no || ' is ready to serve', o.id);
  end if;
  insert into activity_logs (restaurant_id, user_id, action, detail) values (o.restaurant_id, auth.uid(), 'order_status', jsonb_build_object('order', o.id, 'status', p_status));
end $$;

-- ---------- Cash collection ----------
create function mark_cash_collected(p_order_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o orders; p payments;
begin
  select * into o from orders where id = p_order_id;
  if o.id is null or not has_role(o.restaurant_id, array['owner','manager','waiter','cashier']::app_role[]) then raise exception 'Not permitted'; end if;
  select * into p from payments where order_id = o.id and status = 'pending' and method in ('cash_table','cash_counter') for update;
  if p.id is null then raise exception 'No pending cash payment for this order'; end if;
  update payments set status = 'paid', collected_by = auth.uid(), paid_at = now() where id = p.id;
  update orders set updated_at = now() where id = o.id;
  insert into activity_logs (restaurant_id, user_id, action, detail) values (o.restaurant_id, auth.uid(), 'cash_collected', jsonb_build_object('order', o.id, 'amount', p.amount));
end $$;

-- ---------- Verified online payment (service role only; called by webhook) ----------
create function record_online_payment(p_order_id uuid, p_gateway_ref text, p_amount numeric) returns void language plpgsql security definer set search_path = public as $$
declare p payments;
begin
  select * into p from payments where order_id = p_order_id and method = 'online' and status = 'pending' for update;
  if p.id is null then return; end if;  -- already processed: idempotent
  if p.amount <> p_amount then raise exception 'Amount mismatch'; end if;
  update payments set status = 'paid', gateway_ref = p_gateway_ref, paid_at = now() where id = p.id;
  update orders set updated_at = now() where id = p_order_id;
end $$;
revoke all on function record_online_payment(uuid, text, numeric) from public, anon, authenticated;
grant execute on function record_online_payment(uuid, text, numeric) to service_role;

-- ---------- Super admin ----------
create function admin_set_restaurant_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_super_admin() then raise exception 'Not permitted'; end if;
  update restaurants set status = p_status where id = p_id;
end $$;

-- ---------- Reports ----------
create function report_summary(p_rid uuid, p_from timestamptz, p_to timestamptz) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role(p_rid, array['owner','manager']::app_role[]) then raise exception 'Not permitted'; end if;
  return json_build_object(
    'totals', (select json_build_object('orders', count(*), 'sales', coalesce(sum(total) filter (where status not in ('cancelled','rejected')), 0),
        'cancelled', count(*) filter (where status in ('cancelled','rejected')),
        'completed', count(*) filter (where status = 'completed'),
        'pending', count(*) filter (where status in ('placed','accepted','preparing','almost_ready','ready','served')),
        'avg_order', coalesce(avg(total) filter (where status not in ('cancelled','rejected')), 0))
      from orders where restaurant_id = p_rid and created_at >= p_from and created_at < p_to),
    'by_day', (select coalesce(json_agg(x order by x.day), '[]') from (select date_trunc('day', created_at at time zone 'Asia/Kolkata')::date as day, count(*) orders, sum(total) sales
      from orders where restaurant_id = p_rid and created_at >= p_from and created_at < p_to and status not in ('cancelled','rejected') group by 1) x),
    'by_item', (select coalesce(json_agg(x order by x.qty desc), '[]') from (select oi.name, sum(oi.qty) qty, sum(oi.line_total) sales
      from order_items oi join orders o on o.id = oi.order_id where o.restaurant_id = p_rid and o.created_at >= p_from and o.created_at < p_to
      and o.status not in ('cancelled','rejected') group by 1) x),
    'by_category', (select coalesce(json_agg(x), '[]') from (select coalesce(c.name, 'Uncategorised') category, sum(oi.line_total) sales
      from order_items oi join orders o on o.id = oi.order_id left join menu_items mi on mi.id = oi.item_id left join menu_categories c on c.id = mi.category_id
      where o.restaurant_id = p_rid and o.created_at >= p_from and o.created_at < p_to and o.status not in ('cancelled','rejected') group by 1) x),
    'by_method', (select coalesce(json_agg(x), '[]') from (select method, count(*) payments, sum(amount) amount from payments
      where restaurant_id = p_rid and status = 'paid' and paid_at >= p_from and paid_at < p_to group by 1) x),
    'by_hour', (select coalesce(json_agg(x order by x.hour), '[]') from (select extract(hour from created_at at time zone 'Asia/Kolkata')::int as hour, count(*) orders
      from orders where restaurant_id = p_rid and created_at >= p_from and created_at < p_to group by 1) x),
    'by_staff', (select coalesce(json_agg(x), '[]') from (select collected_by, count(*) collections, sum(amount) amount from payments
      where restaurant_id = p_rid and status = 'paid' and collected_by is not null and paid_at >= p_from and paid_at < p_to group by 1) x));
end $$;

-- ---------- Realtime ----------
alter publication supabase_realtime add table orders, order_items, payments, notifications;

-- Customer broadcast: unguessable per-order topic (no anon table access needed)
create function broadcast_order_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform realtime.send(jsonb_build_object('status', new.status), 'order_update', 'order:' || new.session_token, false);
  return new;
end $$;
create trigger orders_broadcast after update on orders for each row execute function broadcast_order_update();

-- ---------- Seed: editable plans (super admin can change all of these) ----------
insert into subscription_plans (name, monthly_price, yearly_price, trial_days, max_tables, max_staff, is_trial, sort_order, features) values
 ('Free Trial', 0, 0, 14, 5, 3, true, 0, '["QR ordering","Kitchen display"]'),
 ('Starter', 999, 9990, 0, 15, 5, false, 1, '["QR ordering","Kitchen display","Waiter dashboard","Basic reports"]'),
 ('Professional', 2499, 24990, 0, 50, 20, false, 2, '["Everything in Starter","Online payments","Advanced reports","Priority support"]'),
 ('Enterprise', 0, 0, 0, null, null, false, 3, '["Unlimited tables & staff","Custom onboarding","Dedicated support"]');

-- After creating your own account, promote yourself once in the SQL editor:
--   update profiles set is_super_admin = true where id = '<your auth user id>';
