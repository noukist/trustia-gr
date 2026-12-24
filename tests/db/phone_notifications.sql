-- =============================================================
-- tests/db/phone_notifications.sql
-- =============================================================
-- Checks of the phone notifications (migration 038): who may switch a
-- device on or off, and that nobody can read keys or devices.
-- ONLY on a local copy of the database, never on the live one. It needs
-- the schema (all migrations), not the data, and rolls everything back:
--
--   psql -d <local copy> -At -f tests/db/phone_notifications.sql
--
-- Prints every check that failed, then "N of N passed".
\set ON_ERROR_STOP on
\set QUIET on
begin;
create temp table res(n serial, name text, got text, want text);
create function pg_temp.eq(nm text, got text, want text) returns void language sql as $$ insert into res(name,got,want) values(nm,got,want) $$;
-- runs a statement as a signed-in person, or as a visitor (null)
create function pg_temp.try(nm text, who uuid, q text, want text) returns void language plpgsql as $f$
declare r text; c int; begin
  begin
    perform set_config('request.jwt.claims', case when who is null then '{"role":"anon"}' else json_build_object('sub',who,'role','authenticated')::text end, true);
    perform set_config('role', case when who is null then 'anon' else 'authenticated' end, true);
    if q ilike 'select%' then execute q into r; else execute q; get diagnostics c=row_count; r:=c::text; end if;
  exception when others then r := case when sqlerrm ~ '^[a-z_]+$' then sqlerrm else 'ERR '||sqlstate end; end;
  perform set_config('role','postgres',true); perform set_config('request.jwt.claims','',true);
  insert into res(name,got,want) values(nm,r,want); end $f$;
create function pg_temp.save(nm text, who uuid, endpoint text, want text, p256dh text default repeat('A',87), auth text default repeat('b',22)) returns void language sql as $$
  select pg_temp.try(nm, who, format('select public.save_push_device(%L,%L,%L)', endpoint, p256dh, auth), want) $$;

delete from push_devices; delete from push_keys;
create temp table who as select gen_random_uuid() a, gen_random_uuid() b;
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) select x,x||'@example.invalid','{}','{}' from who, unnest(array[a,b]) x;
insert into push_keys(public_key,private_key) values('PUBLIC','PRIVATE');

-- ── Keys and devices are closed ──
select pg_temp.try('visitor: no public key', null, 'select public.push_public_key()', 'ERR 42501');
select pg_temp.try('signed in: public key', a, 'select public.push_public_key()', 'PUBLIC') from who;
select pg_temp.try(t||' '||c||' closed', w, format(case c when 'read' then 'select count(*) from %s' when 'delete' then 'delete from %s' end, t), 'ERR 42501')
  from who, unnest(array['push_keys','push_devices']) t, unnest(array['read','delete']) c, unnest(array[a,null]) w;
select pg_temp.try('a second key pair is refused', a, 'insert into push_keys(public_key,private_key) values(''x'',''y'')', 'ERR 42501') from who;

-- ── Only real push services ──
select pg_temp.save('visitor cannot save', null, 'https://fcm.googleapis.com/fcm/send/x', 'ERR 42501');
select pg_temp.save('accepted: '||e, a, e, '') from who, unnest(array[
  'https://fcm.googleapis.com/fcm/send/abc:APA91-_x', 'https://web.push.apple.com/QOk-_8', 'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
  'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAD%2b']) e;
select pg_temp.save('refused: '||e, a, e, 'unknown_push_service') from who, unnest(array[
  'http://fcm.googleapis.com/fcm/send/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com@evil.example/x',
  'https://169.254.169.254/latest', 'https://localhost/x', 'https://evil.example/https://fcm.googleapis.com/x', 'https://evil.example#.notify.windows.com/x',
  E'https://fcm.googleapis.com/x\nhttps://evil.example', 'https://fcm.googleapis.com/' || repeat('x', 1000), '']) e;
select pg_temp.save('wrong key refused', a, 'https://web.push.apple.com/k', 'bad_keys', 'short') from who;
select pg_temp.save('wrong secret refused', a, 'https://web.push.apple.com/k', 'bad_keys', repeat('A',87), 'x') from who;
select pg_temp.eq('four devices', count(*)::text, '4') from push_devices, who where user_id = a;

-- ── One device, one owner ──
select pg_temp.save('the next person on the same phone', b, 'https://web.push.apple.com/QOk-_8', '') from who;
select pg_temp.eq('belongs to them alone', string_agg((user_id = b)::text, ','), 'true') from push_devices, who where endpoint = 'https://web.push.apple.com/QOk-_8';
select pg_temp.try('others cannot switch it off', a, 'select public.remove_push_device(''https://web.push.apple.com/QOk-_8'')', null) from who;
select pg_temp.eq('still there', count(*)::text, '1') from push_devices, who where user_id = b;
select pg_temp.try('the owner can', b, 'select public.remove_push_device(''https://web.push.apple.com/QOk-_8'')', null) from who;
select pg_temp.eq('gone', count(*)::text, '0') from push_devices, who where user_id = b;
select pg_temp.save('device '||i, a, 'https://web.push.apple.com/d'||i, '') from who, generate_series(1,12) i;
select pg_temp.eq('ten at most', count(*)::text, '10') from push_devices, who where user_id = a;

-- ── The test message ──
select pg_temp.try('visitor: no test', null, 'select public.send_test_push()', 'ERR 42501');
select pg_temp.try('no device, no test', b, 'select public.send_test_push()', 'no_device') from who;
select pg_temp.try('a test', a, 'select (public.send_test_push() is not null)::text', 'true') from who;
select pg_temp.try('not twice at once', a, 'select public.send_test_push()', 'too_soon') from who;
select pg_temp.eq('to the phone, not by email', push_status||' '||email_status||' '||read, 'pending skipped true') from notifications, who where user_id = a and kind = 'push_test';
update notifications set created_at = now() - interval '31 seconds' from who where user_id = a;
select pg_temp.try('again later', a, 'select (public.send_test_push() is not null)::text', 'true') from who;
select pg_temp.eq('old tests do not pile up', count(*)::text, '1') from notifications, who where user_id = a;

-- ── The status is ours alone ──
select pg_temp.try('nobody can have it sent again', a, 'update notifications set push_status = ''pending''', 'ERR 42501') from who;
select pg_temp.try('marking as read still works', a, 'update notifications set read = true', '1') from who;
insert into notifications(user_id,title,body,channel) select a,'x','x','inbox' from who;
select pg_temp.eq('a new notification waits for both', push_status||' '||email_status, 'pending pending') from notifications where title = 'x';
delete from customers using who where user_id = a; -- made by a trigger
delete from auth.users using who where id = a;
select pg_temp.eq('an account that is deleted leaves no device', count(*)::text, '0') from push_devices, who where user_id = a;

select 'FAILED '||name||': got '||coalesce(got,'(null)')||', wanted '||coalesce(want,'(null)') from res where got is distinct from want;
select count(*) filter (where got is not distinct from want)||' of '||count(*)||' passed' from res;
rollback;
