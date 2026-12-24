-- =============================================================
-- tests/db/booking_clock.sql
-- =============================================================
-- 91 checks of the booking rules and the clock (migration 031, as 130 and 131 changed it).
-- ONLY on a local copy of the database, never on the live one. It needs
-- the schema (all migrations), not the data, and rolls everything back:
--
--   psql -d <local copy> -At -f tests/db/booking_clock.sql
--
-- Prints every check that failed, then "91 of 91 passed", then all the
-- texts of the notifications, so that they can be read.
--
-- Every now() inside the functions is replaced by a clock we can move,
-- so a whole week of a booking runs in one second.
\set ON_ERROR_STOP on
\set QUIET on
begin;
-- An empty start. A copy with made-up people (@trustia.test) may be used too: everything comes back at the end.
do $$ begin
  if exists (select 1 from auth.users where email !~ '\.(test|invalid)$') then raise exception 'Real accounts here: this is not a copy'; end if;
end $$;
set local client_min_messages = error;
set local session_replication_role = replica;
truncate auth.users, public.professionals, public.customers, public.bookings, public.reviews, public.notifications, public.reports cascade;
set local session_replication_role = origin;
select set_config('t.now','2027-01-11 10:00+02',false);  -- a Monday
create function public.t_now() returns timestamptz language sql stable as $$ select current_setting('t.now')::timestamptz $$;
do $$ declare f record; begin
  for f in select pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang
    where n.nspname in ('public','private') and l.lanname in ('sql','plpgsql') and p.proname<>'t_now' and p.prosrc ~ 'now\(\)' loop
    execute replace(f.d,'now()','public.t_now()'); end loop;
  execute 'alter table bookings alter created_at set default public.t_now()';
  execute 'alter table booking_steps alter done_at set default public.t_now()';
  execute 'alter table notifications alter created_at set default public.t_now()';
end $$;
create temp table res(n serial, name text, got text, want text);
create function pg_temp.eq(nm text, got text, want text) returns void language sql as $$ insert into res(name,got,want) values(nm,got,want) $$;
create function pg_temp.try(nm text, who uuid, q text, want text) returns void language plpgsql as $f$
declare r text; c int; begin
  begin
    perform set_config('request.jwt.claims', case when who is null then '{"role":"anon"}' else json_build_object('sub',who,'role','authenticated')::text end, true);
    perform set_config('role', case when who is null then 'anon' else 'authenticated' end, true);
    if q ilike 'select%' then execute q into r; else execute q; get diagnostics c=row_count; r:=c::text; end if;
  exception when others then r := case when sqlerrm ~ '^[a-z_]+$' then sqlerrm else 'ERR '||sqlstate end; end;
  perform set_config('role','postgres',true); perform set_config('request.jwt.claims','',true);
  insert into res(name,got,want) values(nm,r,want); end $f$;
create function pg_temp.act(nm text, who uuid, b uuid, a text, reason text, want text) returns void language sql as
 $$ select pg_temp.try(nm,who,format('select booking_action(%L,%L,%L)',b,a,reason),want) $$;
-- moves the clock and lets it run (twice: the second run must add nothing)
create function pg_temp.at(t text) returns void language plpgsql as $$ begin perform set_config('t.now',t||'+02',false); perform run_booking_clock(); perform run_booking_clock(); end $$;
create function pg_temp.sent(b uuid) returns text language sql as $$ select coalesce(string_agg(kind||'>'||case when user_id=(select user_id from customers c join bookings k on k.customer_id=c.id where k.id=b) then 'c' else 'p' end, ' ' order by kind, user_id<>(select user_id from customers c join bookings k on k.customer_id=c.id where k.id=b)),'') from notifications where booking_id=b $$;
create function pg_temp.st(b uuid) returns text language sql as $$ select status from bookings where id=b $$;

-- a request as a browser would write it: both services of the professional
create function pg_temp.new(nm text, who uuid, pro uuid, d date, h time, price numeric, txt text, mode text, want text) returns void language sql as $$
 select pg_temp.try(nm,who,format('insert into bookings(professional_id,customer_id,booking_date,start_time,end_time,booking_mode,total_price,description,services,created_at) select %L,c.id,%L,%L,''00:01'',%L,%L,%L,(select jsonb_agg(jsonb_build_object(''service_id'',id,''name'',name_en,''price'',0) order by name_en desc) from professional_services where professional_id=%L),''2000-01-01'' from customers c where user_id=%L',pro,d,h,mode,price,txt,pro,who),want) $$;

insert into platform_settings(key,value) values('response_deadline_hours','24') on conflict(key) do update set value='24';
insert into categories(id,name_el,name_en,tier) values('plumber','Υδραυλικός','Plumber','free') on conflict do nothing;
create temp table who as select gen_random_uuid() cu, gen_random_uuid() pu, gen_random_uuid() pu2, gen_random_uuid() pu3, gen_random_uuid() xu, 'd0000000-0000-4000-8000-000000000001'::uuid du;
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) select x,x||'@example.invalid','{}','{}' from who, unnest(array[cu,pu,pu2,pu3,xu,du]) x;
insert into customers(user_id,display_name) select x,'Μαρία Π.' from who, unnest(array[cu,xu,du]) x where not exists(select 1 from customers where user_id=x);
insert into professionals(user_id,first_name,last_name,phone,email,category_id,tier,city,status,profile_complete,booking_mode,slug,lat,lng,booking_enabled)
 select u,n,'Δοκιμή','2100000000',n||'@example.invalid','plumber','free','Αθήνα','active',true,m,'t-'||n,37.98,23.72,true
 from who, lateral (values (pu,'Νίκος','date'),(pu2,'Άννα','date'),(pu3,'Πέτρος','contact')) v(u,n,m);
update professionals set status='active',profile_complete=true where user_id in (select unnest(array[pu,pu2,pu3]) from who);
create function pg_temp.book(d date, h time) returns uuid language plpgsql as $$ declare i uuid; begin
 insert into bookings(professional_id,customer_id,customer_name,customer_phone,booking_date,start_time,end_time,booking_mode,description,address)
 select p.id,c.id,'Μαρία Π.','6900000000',d,h,h+interval '1 hour','date','Στάζει','Κρυφή 5' from who join professionals p on p.user_id=pu join customers c on c.user_id=cu returning id into i; return i; end $$;

do $$ declare w record; b uuid; b2 uuid; b3 uuid; p uuid; p2 uuid; p3 uuid; begin
 select * into w from who; select id into p from professionals where user_id=w.pu; select id into p2 from professionals where user_id=w.pu2; select id into p3 from professionals where user_id=w.pu3;
 -- A: nobody answers
 b:=pg_temp.book('2027-01-20','12:00');
 perform pg_temp.eq('deadline 24h',(select (response_deadline-created_at)::text from bookings where id=b),'1 day');
 perform pg_temp.at('2027-01-11 12:50'); perform pg_temp.eq('A quiet before 3h',pg_temp.sent(b),'requested>p');
 perform pg_temp.at('2027-01-11 13:05'); perform pg_temp.eq('A 3h',pg_temp.sent(b),'answer_reminder>p requested>p');
 perform pg_temp.try('A too early to ask another',w.cu,format('select send_to_another(%L,%L)',b,p2),'changed_meanwhile');
 perform pg_temp.at('2027-01-11 22:30'); perform pg_temp.eq('A night: silence',pg_temp.sent(b),'answer_reminder>p requested>p');
 perform pg_temp.at('2027-01-12 08:05'); perform pg_temp.eq('A morning: half time',pg_temp.sent(b),'answer_reminder>p answer_reminder>p no_answer_yet>c requested>p');
 perform pg_temp.at('2027-01-12 10:05'); perform pg_temp.eq('A expired',pg_temp.st(b),'expired');
 perform pg_temp.eq('A both told',pg_temp.sent(b),'answer_reminder>p answer_reminder>p expired>c expired_unanswered>p no_answer_yet>c requested>p');
 perform pg_temp.eq('A hour free',(select count(*)::text from busy_times(p,'2027-01-20')),'0');
 perform pg_temp.act('A late accept',w.pu,b,'accept',null,'changed_meanwhile');
 perform pg_temp.try('A offers: Anna by press, Petros by phone',w.cu,format('select string_agg(first_name||can_send,'','' order by first_name) from similar_professionals(%L)',b),'Άννα'||'true,Πέτρος'||'false');
 perform pg_temp.try('A cannot send to phone-only',w.cu,format('select send_to_another(%L,%L)',b,p3),'changed_meanwhile');
 perform pg_temp.try('A stranger cannot send',w.xu,format('select send_to_another(%L,%L)',b,p2),'not_yours');
 perform pg_temp.try('A sent',w.cu,format('select length(send_to_another(%L,%L)::text)',b,p2),'36');
 perform pg_temp.try('A same one twice',w.cu,format('select send_to_another(%L,%L)',b,p2),'changed_meanwhile');
 select id into b2 from bookings where repeat_of=b;
 perform pg_temp.eq('A copy',(select description||address||status||customer_phone from bookings where id=b2),'ΣτάζειΚρυφή 5pending6900000000');
 perform pg_temp.act('A second accepts',w.pu2,b2,'accept',null,'confirmed');
 perform pg_temp.try('A phone shown',w.cu,format('select booking_phone(%L)',b2),'2100000000');
 perform pg_temp.try('A phone not to stranger',w.xu,format('select booking_phone(%L)',b2),null);
 -- B: two asked, one says yes, the other is withdrawn
 perform set_config('t.now','2027-01-12 11:00+02',false);
 b:=pg_temp.book('2027-01-21','12:00'); perform pg_temp.at('2027-01-12 23:30'); perform pg_temp.at('2027-01-13 08:10');
 perform pg_temp.try('B asks second',w.cu,format('select length(send_to_another(%L,%L)::text)',b,p2),'36');
 select id into b2 from bookings where repeat_of=b;
 perform pg_temp.act('B first accepts',w.pu,b,'accept',null,'confirmed');
 perform pg_temp.eq('B other withdrawn',(select status||cancelled_by||cancel_reason from bookings where id=b2),'cancelledcustomerfound_other');
 perform pg_temp.eq('B other told',pg_temp.sent(b2),'cancelled_by_customer>p requested>p');
 perform pg_temp.act('B customer cancels confirmed',w.cu,b,'cancel','changed_mind','cancelled');
 -- C: whole good path
 b:=pg_temp.book('2027-01-15','12:00');
 perform pg_temp.act('C customer cannot accept',w.cu,b,'accept',null,'not_yours');
 perform pg_temp.act('C stranger',w.xu,b,'cancel',null,'not_yours');
 perform pg_temp.act('C bad reason',w.pu,b,'decline','έλα','unknown_reason');
 perform pg_temp.act('C accept',w.pu,b,'accept',null,'confirmed');
 perform pg_temp.act('C twice',w.pu,b,'accept',null,'changed_meanwhile');
 perform pg_temp.act('C too early',w.pu,b,'happened',null,'too_early');
 perform pg_temp.at('2027-01-14 10:05'); perform pg_temp.eq('C day before',pg_temp.sent(b),'confirmed>c day_before>c day_before>p requested>p');
 perform pg_temp.at('2027-01-15 12:30'); perform pg_temp.act('C too late to cancel',w.cu,b,'cancel',null,'too_late');
 perform pg_temp.at('2027-01-15 15:05'); perform pg_temp.eq('C asked',pg_temp.sent(b),'confirmed>c day_before>c day_before>p did_it_happen>c did_it_happen>p requested>p');
 perform pg_temp.act('C pro says no',w.pu,b,'not_happened','customer_absent','no_show');
 perform pg_temp.eq('C customer told',right(pg_temp.sent(b),19),'said_not_happened>c');
 perform pg_temp.act('C customer says it did',w.cu,b,'happened',null,'completed');
 perform pg_temp.eq('C one disagreement is no work for staff',(select count(*)::text from reports),'0');
 perform pg_temp.eq('C the professional reads it',(select count(*)::text from notifications where booking_id=b and user_id=w.pu and kind='disagreement'),'1');
 perform pg_temp.act('C no way back',w.cu,b,'not_happened',null,'changed_meanwhile');
 perform pg_temp.try('C verified review',w.cu,format('insert into reviews(customer_id,professional_id,booking_id,rating,text,type) select customer_id,professional_id,id,5,''καλός'',''verified'' from bookings where id=%L',b),'1');
 perform pg_temp.at('2027-01-19 10:00'); perform pg_temp.eq('C no review reminder after review',(select count(*)::text from notifications where kind='review_reminder'),'0');
 -- D: pro says yes, review reminder once; silence path asks twice
 delete from reviews;  -- the review of C would rightly silence the reminder here
 perform set_config('t.now','2027-02-01 10:00+02',false);
 b:=pg_temp.book('2027-02-03',null); perform pg_temp.act('D accept',w.pu,b,'accept',null,'confirmed');
 b2:=pg_temp.book('2027-02-04','09:00'); perform pg_temp.act('D2 accept',w.pu,b2,'accept',null,'confirmed');
 perform pg_temp.at('2027-02-03 09:00'); perform pg_temp.act('D done on its day',w.pu,b,'happened',null,'completed');
 perform pg_temp.eq('D asks for review',(select count(*)::text from notifications where booking_id=b and kind='completed'),'1');
 perform pg_temp.at('2027-02-03 10:30'); perform pg_temp.at('2027-02-04 12:30'); perform pg_temp.at('2027-02-07 13:00'); perform pg_temp.at('2027-02-12 13:00'); perform pg_temp.at('2027-03-12 13:00');
 perform pg_temp.eq('D nobody is reminded of a review',(select count(*)::text from notifications where booking_id=b and kind='review_reminder'),'0');
 perform pg_temp.eq('D2 silence: stays confirmed',pg_temp.st(b2),'confirmed');
 perform pg_temp.eq('D2 each side once',pg_temp.sent(b2),'confirmed>c day_before>c day_before>p did_it_happen>c did_it_happen>p requested>p');
 -- E: short windows
 perform set_config('t.now','2027-03-15 09:00+02',false);
 b:=pg_temp.book('2027-03-15','12:00'); perform pg_temp.eq('E today noon: 11:00',(select response_deadline::text=('2027-03-15 11:00+02'::timestamptz)::text||'' from bookings where id=b)::text,'true');
 b2:=pg_temp.book('2027-03-15','09:30'); perform pg_temp.eq('E in half an hour: until its hour',(select (response_deadline-created_at)::text from bookings where id=b2),'00:30:00');
 b3:=pg_temp.book('2027-03-16',null); perform pg_temp.eq('E tomorrow no hour: 09:00',(select (response_deadline='2027-03-16 09:00+02')::text from bookings where id=b3),'true');
 perform pg_temp.act('E decline',w.pu,b,'decline','busy','declined'); perform pg_temp.eq('E reason kept',(select decline_reason from bookings where id=b),'busy');
 perform pg_temp.act('E pro cannot cancel a pending',w.pu,b3,'cancel',null,'changed_meanwhile');
 -- F: old site, direct writes
 perform pg_temp.try('F pro accepts directly',w.pu,format('update bookings set status=''confirmed'' where id=%L',b3),'1');
 perform pg_temp.try('F pro cannot complete before the day',w.pu,format('update bookings set status=''completed'' where id=%L',b3),'ERR 42501');
 perform pg_temp.try('F customer cannot complete directly',w.cu,format('update bookings set status=''completed'' where id=%L',b3),'ERR 42501');
 perform pg_temp.try('F customer cannot expire',w.cu,format('update bookings set status=''expired'' where id=%L',b3),'ERR 42501');
 perform pg_temp.try('F forged answers ignored',w.cu,format('update bookings set customer_happened=true, repeat_of=%L where id=%L',b,b3),'1');
 perform pg_temp.eq('F nothing changed',(select (customer_happened is null and repeat_of is null)::text from bookings where id=b3),'true');
 -- G: closed doors
 perform pg_temp.try('G clock closed',w.cu,'select run_booking_clock()','ERR 42501');
 perform pg_temp.try('G steps closed',w.cu,'select count(*) from booking_steps','ERR 42501');
 perform pg_temp.try('G step writer closed',w.cu,format('select booking_step(%L,''x'')',b),'ERR 42501');
 perform pg_temp.try('G text writer closed',w.cu,format('select notify_booking(b,''customer'',''expired'') from bookings b where id=%L',b),'ERR 42501');
 perform pg_temp.try('G anon action',null,format('select booking_action(%L,''cancel'')',b),'ERR 42501');
 -- H: demo customers and very old requests
 insert into bookings(professional_id,customer_id,booking_date,booking_mode) select p,c.id,'2027-03-20','date' from customers c where user_id=w.du returning id into b;
 perform pg_temp.at('2027-03-18 12:00'); perform pg_temp.eq('H demo untouched',pg_temp.st(b),'pending');
 perform set_config('t.now','2027-04-01 10:00+03',false); b:=pg_temp.book('2027-04-20','12:00');
 perform pg_temp.at('2027-04-09 12:00'); perform pg_temp.eq('H very old closes quietly',pg_temp.st(b)||pg_temp.sent(b),'expiredrequested>p');
 -- J: a request written by hand, past the form
 perform set_config('t.now','2027-05-03 10:00+03',false);  -- a Monday
 update professionals set booking_mode='full' where id=p;
 insert into availability_slots(professional_id,day_of_week,start_time,end_time) select p,d,'09:00','17:00' from generate_series(1,5) d;
 insert into availability_slots(professional_id,is_blocked,blocked_date) values(p,true,'2027-05-12');
 insert into professional_services(professional_id,name_el,name_en,duration_minutes,price) values(p,'Βρύση','Tap',60,40.10),(p,'Σιφόνι','Drain',30,20.20);
 insert into professional_services(professional_id,name_el,duration_minutes,price) values(p2,'Ξένη',60,1);
 perform pg_temp.new('J good one',w.cu,p,'2027-05-10','10:00',60.3,null,'full','1');
 perform pg_temp.eq('J filled in by the database',(select end_time||' '||total_duration||' '||total_price||' '||(services->0->>'name') from bookings where professional_id=p and booking_date='2027-05-10'),'11:30:00 90 '||60.30||' Tap');
 perform pg_temp.new('J same hour again',w.xu,p,'2027-05-10','11:00',60.3,null,'full','slot_taken');
 perform pg_temp.new('J price 0.01',w.cu,p,'2027-05-11','10:00',0.01,null,'full','price_changed');
 perform pg_temp.new('J price -500',w.cu,p,'2027-05-11','10:00',-500,null,'full','price_changed');
 perform pg_temp.new('J 03:00',w.cu,p,'2027-05-11','03:00',60.3,null,'full','outside_hours');
 perform pg_temp.new('J ends after closing',w.cu,p,'2027-05-11','16:00',60.3,null,'full','outside_hours');
 perform pg_temp.new('J Sunday',w.cu,p,'2027-05-09','10:00',60.3,null,'full','outside_hours');
 perform pg_temp.new('J day off',w.cu,p,'2027-05-12','10:00',60.3,null,'full','outside_hours');
 perform pg_temp.new('J full without an hour',w.cu,p,'2027-05-11',null,60.3,null,'full','outside_hours');
 perform pg_temp.new('J past day',w.cu,p,'2020-01-01','10:00',60.3,null,'full','past_time');
 perform pg_temp.new('J today, hour gone',w.cu,p,'2027-05-03','09:30',60.3,null,'full','past_time');
 perform pg_temp.new('J in ten years',w.cu,p,'2037-05-04','10:00',60.3,null,'full','too_far');
 perform pg_temp.new('J 2 MB of text',w.cu,p,'2027-05-11','10:00',60.3,repeat('x',2000000),'full','too_long');
 perform pg_temp.new('J own profile',w.pu,p,'2027-05-11','10:00',60.3,null,'full','own_profile');
 perform pg_temp.new('J other mode than offered',w.cu,p,'2027-05-11',null,null,null,'date','not_bookable');
 perform pg_temp.new('J only takes calls',w.cu,p3,'2027-05-11',null,null,null,'date','not_bookable');
 perform pg_temp.new('J date mode',w.cu,p2,'2027-05-11','03:00',-5,null,'date','1');
 perform pg_temp.eq('J date mode keeps only the day',(select (start_time is null and total_price is null and services is null)::text from bookings where professional_id=p2 and booking_date='2027-05-11'),'true');
 perform pg_temp.try('J service of another professional',w.cu,format('insert into bookings(professional_id,customer_id,booking_date,start_time,booking_mode,total_price,services) select %L,c.id,''2027-05-11'',''10:00'',''full'',1,jsonb_build_array(jsonb_build_object(''service_id'',(select id from professional_services where professional_id=%L))) from customers c where user_id=%L',p,p2,w.cu),'price_changed');
 select id into b from bookings where professional_id=p and booking_date='2027-05-10';
 perform pg_temp.act('J cancelled',w.cu,b,'cancel',null,'cancelled');
 perform pg_temp.try('J pro cannot complete a cancelled one',w.pu,format('update bookings set status=''completed'' where id=%L',b),'ERR 42501');
 perform pg_temp.act('J nor through the button',w.pu,b,'happened',null,'changed_meanwhile');
 -- I: nothing private in any text
 perform pg_temp.eq('I no address, phone, description',(select count(*)::text from notifications where title||body ~ 'Κρυφή|6900000000|2100000000|Στάζει' or link !~ '^/bookings/' and kind is distinct from 'new_review'),'0');
end $$;
\pset format unaligned
select 'FAIL '||name||': got '||coalesce(got,'null')||' want '||coalesce(want,'null') from res where got is distinct from want order by n;
select count(*) filter(where got is not distinct from want)||' of '||count(*)||' passed' from res;
select distinct on (kind) kind, title, body from notifications order by kind;
rollback;
