\set ON_ERROR_STOP 0
\pset tuples_only on
create schema t; grant usage on schema t to anon, authenticated, service_role;
create function t.as_user(u uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(u::text,''), false); end $$;
-- run sql, expect an error
create function t.fails(name text, q text) returns void language plpgsql as $$
begin execute q; raise notice 'FAIL  % (no error)', name; exception when others then raise notice 'PASS  % -> %', name, left(sqlerrm, 70); end $$;
-- run sql, expect it to succeed
create function t.works(name text, q text) returns void language plpgsql as $$
begin execute q; raise notice 'PASS  %', name; exception when others then raise notice 'FAIL  % -> %', name, sqlerrm; end $$;
create function t.eq(name text, got text, want text) returns void language plpgsql as $$
begin if got is not distinct from want then raise notice 'PASS  % = %', name, got; else raise notice 'FAIL  % got [%] want [%]', name, got, want; end if; end $$;
create function t.affected(name text, q text, want int) returns void language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count;
 if n = want then raise notice 'PASS  % (% rows)', name, n; else raise notice 'FAIL  % got % rows want %', name, n, want; end if;
exception when others then raise notice 'PASS  % -> %', name, left(sqlerrm,70); end $$;
grant execute on all functions in schema t to anon, authenticated, service_role;

insert into auth.users (id, email, raw_user_meta_data) values
 ('aaaaaaaa-0000-0000-0000-000000000001','ownerA@x.com','{"full_name":"Owner A"}'),
 ('bbbbbbbb-0000-0000-0000-000000000002','ownerB@x.com','{"full_name":"Owner B"}'),
 ('cccccccc-0000-0000-0000-000000000003','waiter@x.com','{"full_name":"Wally Waiter"}'),
 ('dddddddd-0000-0000-0000-000000000004','kitchen@x.com','{"full_name":"Kit Chen"}'),
 ('eeeeeeee-0000-0000-0000-000000000005','admin@x.com','{"full_name":"Platform Admin"}');
update profiles set is_super_admin = true where id = 'eeeeeeee-0000-0000-0000-000000000005';

\echo === 1. Registration (tenants)
set role authenticated;
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select register_restaurant('Spice Hub', 'spice-hub', '9999999999', 'Prayagraj', null) is not null as a_registered;
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select register_restaurant('Other Place', 'other-place') is not null as b_registered;
select t.fails('duplicate slug rejected', $$select register_restaurant('Dup', 'spice-hub')$$);
select t.fails('bad slug rejected', $$select register_restaurant('Bad', 'A B')$$);

\echo === 2. Owner A builds menu (as authenticated owner, RLS-checked)
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
create temp table ids as select id as rid from restaurants where slug='spice-hub';
grant all on ids to authenticated;
select t.works('A adds table 1', $$insert into restaurant_tables (restaurant_id, number) select rid,'1' from ids$$);
select t.works('A adds table 2', $$insert into restaurant_tables (restaurant_id, number) select rid,'2' from ids$$);
select t.works('A adds category', $$insert into menu_categories (restaurant_id,name) select rid,'Starters' from ids$$);
select t.works('A adds item', $$insert into menu_items (restaurant_id,name,price,prep_minutes,category_id) select rid,'Paneer Tikka',250,15,(select id from menu_categories limit 1) from ids$$);
select t.works('A adds unavailable item', $$insert into menu_items (restaurant_id,name,price,available) select rid,'Sold Out Soup',100,false from ids$$);
select t.works('A adds variant', $$insert into item_variants (restaurant_id,item_id,name,price) select rid,(select id from menu_items where name='Paneer Tikka'),'Full',400 from ids$$);
select t.works('A adds addon', $$insert into item_addons (restaurant_id,item_id,name,price) select rid,(select id from menu_items where name='Paneer Tikka'),'Extra cheese',30 from ids$$);
select t.works('A sets tax 5 / service 10 / packaging 20', $$update restaurant_settings set tax_percent=5, service_charge_percent=10, packaging_charge=20 where restaurant_id=(select rid from ids)$$);
select t.fails('B cannot add table to A', $$set local role authenticated; select t.as_user('bbbbbbbb-0000-0000-0000-000000000002'); insert into restaurant_tables (restaurant_id,number) select rid,'99' from ids$$);
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');

\echo === 3. Customer (anonymous) orders from table 1
reset role; create temp table tok as select qr_token as t1 from restaurant_tables where number='1' and restaurant_id=(select rid from ids); grant all on tok to anon, authenticated;
set role anon; select t.as_user(null);
select t.eq('menu loads for valid QR', (get_menu('spice-hub',(select t1 from tok))::json->'table'->>'number'), '1');
select t.fails('menu rejects wrong QR token', $$select get_menu('spice-hub','deadbeef')$$);
select t.fails('menu rejects token of other restaurant slug', $$select get_menu('other-place',(select t1 from tok))$$);
reset role;
create temp table mi as select (select id from menu_items where name='Paneer Tikka') as pt, (select id from menu_items where name='Sold Out Soup') as soup,
  (select id from item_variants limit 1) as v, (select id from item_addons limit 1) as a;
grant all on mi to anon, authenticated, service_role;
set role anon;
create temp table ord as select place_order('spice-hub',(select t1 from tok),
  (select jsonb_build_array(jsonb_build_object('item_id',pt,'variant_id',v,'addon_ids',jsonb_build_array(a),'qty',2,'note','less spicy')) from mi),
  'cash_table','idem-key-0001','no onions')::json as r;
grant all on ord to anon, authenticated, service_role;
select t.eq('server-side total: (400+30)*2=860 +5% +10% +20 = 1009', (select (r->>'total') from ord), '1009.00');
select t.eq('first call not duplicate', (select r->>'duplicate' from ord), 'false');
select t.eq('repeat click returns SAME order', (place_order('spice-hub',(select t1 from tok),'[]'::jsonb,'cash_table','idem-key-0001')::json->>'order_no'), (select r->>'order_no' from ord));
select t.eq('repeat click flagged duplicate', (place_order('spice-hub',(select t1 from tok),'[]'::jsonb,'cash_table','idem-key-0001')::json->>'duplicate'), 'true');
select t.fails('unavailable item rejected', $$select place_order('spice-hub',(select t1 from tok),(select jsonb_build_array(jsonb_build_object('item_id',soup,'qty',1)) from mi),'cash_table','idem-key-0002')$$);
select t.fails('NULL cart rejected (regression: used to create a Rs20 order)', $$select place_order('spice-hub',(select t1 from tok),null,'cash_table','idem-key-0099')$$);
select t.fails('non-array cart rejected', $$select place_order('spice-hub',(select t1 from tok),'{"a":1}'::jsonb,'cash_table','idem-key-0098')$$);
select t.fails('empty cart rejected', $$select place_order('spice-hub',(select t1 from tok),'[]'::jsonb,'cash_table','idem-key-0003')$$);
select t.fails('qty 0 rejected', $$select place_order('spice-hub',(select t1 from tok),(select jsonb_build_array(jsonb_build_object('item_id',pt,'qty',0)) from mi),'cash_table','idem-key-0004')$$);
select t.fails('online rejected while gateway not enabled', $$select place_order('spice-hub',(select t1 from tok),(select jsonb_build_array(jsonb_build_object('item_id',pt,'qty',1)) from mi),'online','idem-key-0005')$$);
select t.eq('anon cannot read orders table', (select count(*)::text from orders), '0');
select t.eq('anon cannot read payments', (select count(*)::text from payments), '0');
select t.fails('anon cannot call record_online_payment', $$select record_online_payment((select (r->>'order_id')::uuid from ord),'pay_fake',1009)$$);
select t.eq('track_order with right key works', (track_order((select (r->>'order_id')::uuid from ord),(select r->>'session_token' from ord))::json->>'status'), 'placed');
select t.fails('track_order with wrong key fails', $$select track_order((select (r->>'order_id')::uuid from ord),'wrongkey')$$);

\echo === 4. Staff + kitchen flow
reset role;
insert into staff (restaurant_id,user_id,role,full_name) select rid,'cccccccc-0000-0000-0000-000000000003','waiter','Wally' from ids;
insert into staff (restaurant_id,user_id,role,full_name) select rid,'dddddddd-0000-0000-0000-000000000004','kitchen','Kit' from ids;
set role authenticated; select t.as_user('dddddddd-0000-0000-0000-000000000004');
select t.eq('kitchen sees the new order', (select count(*)::text from orders where status='placed'), '1');
select t.eq('new-order notification created for kitchen', (select count(*)::text from notifications where kind='new_order'), '1');
select t.fails('kitchen cannot mark served', $$select set_order_status((select (r->>'order_id')::uuid from ord),'served')$$);
select t.fails('reject requires reason', $$select set_order_status((select (r->>'order_id')::uuid from ord),'rejected')$$);
select t.works('kitchen accepts', $$select set_order_status((select (r->>'order_id')::uuid from ord),'accepted')$$);
select t.works('kitchen starts preparing', $$select set_order_status((select (r->>'order_id')::uuid from ord),'preparing')$$);
select t.works('kitchen updates ETA to 25 (+5m flow)', $$select set_order_status((select (r->>'order_id')::uuid from ord),'preparing',null,25)$$);
select t.eq('ETA stored', (select estimated_minutes::text from orders where status='preparing'), '25');
select t.works('kitchen almost ready', $$select set_order_status((select (r->>'order_id')::uuid from ord),'almost_ready')$$);
select t.works('kitchen ready', $$select set_order_status((select (r->>'order_id')::uuid from ord),'ready')$$);
select t.eq('last broadcast went to customer topic', (select (current_setting('test.last_broadcast')) like 'order:%:{"status": "ready"}')::text, 'true');
select t.fails('kitchen cannot collect cash', $$select mark_cash_collected((select (r->>'order_id')::uuid from ord))$$);

\echo === 5. Waiter flow + cash at table
select t.as_user('cccccccc-0000-0000-0000-000000000003');
select t.eq('ready-for-waiter notification exists', (select count(*)::text from notifications where kind='order_ready' and target_role='waiter'), '1');
select t.fails('cannot complete before payment', $$select set_order_status((select (r->>'order_id')::uuid from ord),'completed')$$);
select t.works('waiter marks served', $$select set_order_status((select (r->>'order_id')::uuid from ord),'served')$$);
select t.works('waiter collects cash', $$select mark_cash_collected((select (r->>'order_id')::uuid from ord))$$);
select t.fails('double collection blocked', $$select mark_cash_collected((select (r->>'order_id')::uuid from ord))$$);
select t.eq('payment paid with collector recorded', (select status||'/'||(collected_by is not null)::text from payments where order_id=(select (r->>'order_id')::uuid from ord)), 'paid/true');
select t.works('waiter completes order', $$select set_order_status((select (r->>'order_id')::uuid from ord),'completed')$$);
select t.fails('closed order cannot change', $$select set_order_status((select (r->>'order_id')::uuid from ord),'preparing')$$);
select t.eq('status history has 7 entries', (select count(*)::text from order_status_history where order_id=(select (r->>'order_id')::uuid from ord)), '7');

\echo === 6. Online payment (webhook path) + cash at counter
reset role; update restaurant_settings set online_payments_enabled = true where restaurant_id=(select rid from ids);
set role anon; select t.as_user(null);
create temp table ord2 as select place_order('spice-hub',(select t1 from tok),(select jsonb_build_array(jsonb_build_object('item_id',pt,'qty',1)) from mi),'online','idem-key-0010')::json as r;
grant all on ord2 to service_role, authenticated, anon;
select t.eq('order 2 online payment starts pending', (select (track_order((r->>'order_id')::uuid, r->>'session_token')::json->>'payment_status') from ord2), 'pending');
reset role; set role service_role;
select t.fails('webhook with wrong amount rejected', $$select record_online_payment((select (r->>'order_id')::uuid from ord2),'pay_X1',1.00)$$);
select t.works('verified webhook marks paid', $$select record_online_payment((select (r->>'order_id')::uuid from ord2),'pay_X1',(select total from orders where id=(select (r->>'order_id')::uuid from ord2)))$$);
select t.works('replayed webhook is harmless (idempotent)', $$select record_online_payment((select (r->>'order_id')::uuid from ord2),'pay_X1',(select total from orders where id=(select (r->>'order_id')::uuid from ord2)))$$);
select t.eq('exactly one paid payment row', (select count(*)::text from payments where order_id=(select (r->>'order_id')::uuid from ord2) and status='paid'), '1');
reset role; set role anon;
select t.eq('customer tracking now shows paid', (select (track_order((r->>'order_id')::uuid, r->>'session_token')::json->>'payment_status') from ord2), 'paid');
select t.eq('track_order exposes real payment method', (select (track_order((r->>'order_id')::uuid, r->>'session_token')::json->>'payment_method') from ord2), 'online');
create temp table ord3 as select place_order('spice-hub',(select t1 from tok),(select jsonb_build_array(jsonb_build_object('item_id',pt,'qty',1)) from mi),'cash_counter','idem-key-0011')::json as r;
grant all on ord3 to authenticated;
reset role; set role authenticated; select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.works('owner collects counter cash', $$select mark_cash_collected((select (r->>'order_id')::uuid from ord3))$$);

\echo === 7. TENANT ISOLATION (Owner B attacks Restaurant A)
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.eq('B sees 0 of A orders', (select count(*)::text from orders), '0');
select t.eq('B sees 0 of A menu items', (select count(*)::text from menu_items), '0');
select t.eq('B sees 0 of A payments', (select count(*)::text from payments), '0');
select t.eq('B sees 0 of A tables', (select count(*)::text from restaurant_tables), '0');
select t.eq('B sees only own restaurant row', (select string_agg(slug,',') from restaurants), 'other-place');
select t.fails('B cannot change A order status', $$select set_order_status((select (r->>'order_id')::uuid from ord),'cancelled','x')$$);
select t.fails('B cannot collect cash on A order', $$select mark_cash_collected((select (r->>'order_id')::uuid from ord3))$$);
select t.fails('B cannot read A report', $$select report_summary((select rid from ids),'2000-01-01','2100-01-01')$$);
select t.affected('B update of A item affects 0 rows', $$update menu_items set price=1$$, 0);
select t.affected('B delete of A table affects 0 rows', $$delete from restaurant_tables$$, 0);
select t.fails('B cannot insert item into A', $$insert into menu_items (restaurant_id,name,price) select rid,'evil',1 from ids$$);
select t.fails('B cannot add staff to A', $$insert into staff (restaurant_id,user_id,role) select rid,'bbbbbbbb-0000-0000-0000-000000000002','manager' from ids$$);
select t.fails('B cannot self-promote to super admin', $$update profiles set is_super_admin = true where id = auth.uid()$$);
select t.fails('B cannot suspend A', $$select admin_set_restaurant_status((select rid from ids),'suspended')$$);
select t.fails('B cannot read admin overview', $$select admin_overview()$$);
select t.eq('B cannot see A subscription', (select count(*)::text from subscriptions where restaurant_id=(select rid from ids)), '0');
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.fails('owner cannot grant themselves owner on a new staff row', $$insert into staff (restaurant_id,user_id,role) select rid,'dddddddd-0000-0000-0000-000000000004','owner' from ids$$);
select t.fails('owner cannot edit restaurant status', $$update restaurants set status='active' where id=(select rid from ids)$$);
select t.eq('A reads own report: sales = 1009 + 307.50 + 307.50', (report_summary((select rid from ids),'2000-01-01','2100-01-01')::json->'totals'->>'sales'), '1624.00');

\echo === 8. Plan limits (trial = 5 tables)
select t.works('table 3', $$insert into restaurant_tables (restaurant_id,number) select rid,'3' from ids$$);
select t.works('table 4', $$insert into restaurant_tables (restaurant_id,number) select rid,'4' from ids$$);
select t.works('table 5', $$insert into restaurant_tables (restaurant_id,number) select rid,'5' from ids$$);
select t.fails('table 6 blocked by plan limit', $$insert into restaurant_tables (restaurant_id,number) select rid,'6' from ids$$);

\echo === 9. Super admin
select t.as_user('eeeeeeee-0000-0000-0000-000000000005');
select t.eq('admin overview counts 2 restaurants', (admin_overview()::json->>'restaurants'), '2');
select t.works('admin suspends Spice Hub', $$select admin_set_restaurant_status((select rid from ids),'suspended')$$);
select t.as_user(null); reset role; set role anon;
select t.fails('suspended restaurant cannot take orders', $$select place_order('spice-hub',(select t1 from tok),(select jsonb_build_array(jsonb_build_object('item_id',pt,'qty',1)) from mi),'cash_table','idem-key-0020')$$);
select t.fails('suspended restaurant menu closed', $$select get_menu('spice-hub',(select t1 from tok))$$);
reset role; set role authenticated; select t.as_user('eeeeeeee-0000-0000-0000-000000000005');
select t.works('admin reactivates', $$select admin_set_restaurant_status((select rid from ids),'active')$$);
select t.works('admin renews: Starter yearly', $$select admin_renew_subscription((select id from subscriptions where restaurant_id=(select rid from ids)),(select id from subscription_plans where name='Starter'),'yearly',9990,'UTR123')$$);
select t.eq('subscription is active after renew', (select status from subscriptions where restaurant_id=(select rid from ids)), 'active');
select t.eq('payment ledger row written', (select count(*)::text from subscription_payments), '1');
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.fails('owner cannot self-renew for free', $$select admin_renew_subscription((select id from subscriptions where restaurant_id=(select rid from ids)),(select id from subscription_plans where name='Professional'),'yearly',0)$$);
