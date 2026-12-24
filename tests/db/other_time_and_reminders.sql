-- =============================================================
-- tests/db/other_time_and_reminders.sql
-- =============================================================
-- Checks of "another time" and of the yearly service reminders
-- (migration 041). ONLY on a local copy of the database, never on the
-- live one. It needs the schema (all migrations) and rolls back:
--
--   psql -d <local copy> -At -f tests/db/other_time_and_reminders.sql
--
-- Prints every check that failed, then how many passed, then the new
-- texts, so that they can be read. The clock is one that we can move,
-- as explained in booking_clock.sql.
\set ON_ERROR_STOP on
\set QUIET on
begin;
select set_config('t.now','2027-01-11 10:00+02',false);  -- a Monday
create function public.t_now() returns timestamptz language sql stable as $$ select current_setting('t.now')::timestamptz $$;
do $$ declare f record; begin
  for f in select pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang
    where n.nspname='public' and l.lanname in ('sql','plpgsql') and p.proname<>'t_now' and p.prosrc ~ 'now\(\)' loop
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

create function pg_temp.prop(nm text, who uuid, b uuid, d text, h text, want text) returns void language sql as
 $$ select pg_temp.try(nm,who,format('select propose_time(%L,%L,%L)',b,d,h),want) $$;
create function pg_temp.ans(nm text, who uuid, b uuid, yes boolean, d text, h text, want text) returns void language sql as
 $$ select pg_temp.try(nm,who,format('select answer_time(%L,%L,%L,%L)',b,yes,d,h),want) $$;
-- status, day, hours, open proposal
create function pg_temp.now_(b uuid) returns text language sql as $$ select concat_ws(' ',status,to_char(booking_date,'DD/MM'),to_char(start_time,'HH24:MI'),to_char(end_time,'HH24:MI'),'|',proposed_by,to_char(proposed_date,'DD/MM'),to_char(proposed_start,'HH24:MI')) from bookings where id=b $$;
create function pg_temp.last(b uuid) returns text language sql as $$ select kind||'>'||case when n.user_id=c.user_id then 'c' else 'p' end from notifications n join bookings k on k.id=n.booking_id join customers c on c.id=k.customer_id where k.id=b order by n.created_at desc, n.ctid desc limit 1 $$;

do $$ declare w record; b uuid; b2 uuid; p uuid; p2 uuid; c uuid; hv uuid; n int; begin
 select * into w from who; select id into p from professionals where user_id=w.pu; select id into p2 from professionals where user_id=w.pu2; select id into c from customers where user_id=w.cu;

 -- A: the professional cannot then, but can another day
 b:=pg_temp.book('2027-01-20','12:00');
 perform pg_temp.prop('A stranger',w.xu,b,'2027-01-21','12:00','not_yours');
 perform pg_temp.prop('A not signed in',null,b,'2027-01-21','12:00','ERR 42501');
 perform pg_temp.prop('A same time',w.pu,b,'2027-01-20','12:00','same_time');
 perform pg_temp.prop('A past',w.pu,b,'2027-01-10','12:00','past_time');
 perform pg_temp.prop('A today, hour gone',w.pu,b,'2027-01-11','09:00','past_time');
 perform pg_temp.prop('A in two years',w.pu,b,'2029-01-10','12:00','too_far');
 perform pg_temp.prop('A over midnight',w.pu,b,'2027-01-21','23:30','outside_hours');
 perform pg_temp.prop('A no day',w.pu,b,null,'12:00','past_time');
 perform pg_temp.prop('A proposes',w.pu,b,'2027-01-21','17:00','');
 perform pg_temp.eq('A state',pg_temp.now_(b),'pending 20/01 12:00 13:00 | professional 21/01 17:00');
 perform pg_temp.eq('A customer told',pg_temp.last(b),'time_proposed>c');
 perform pg_temp.ans('A cannot answer oneself',w.pu,b,true,'2027-01-21','17:00','changed_meanwhile');
 perform pg_temp.ans('A stranger cannot answer',w.xu,b,true,'2027-01-21','17:00','not_yours');
 perform pg_temp.ans('A other hour than proposed',w.cu,b,true,'2027-01-21','18:00','changed_meanwhile');
 perform pg_temp.ans('A customer cannot accept the first one',w.cu,b,true,'2027-01-20','12:00','changed_meanwhile');
 perform pg_temp.ans('A a no is a cancellation',w.cu,b,false,'2027-01-21','17:00','changed_meanwhile');
 -- reminders: only to the customer now, once, never at night
 perform pg_temp.at('2027-01-11 14:00'); perform pg_temp.eq('A pro not reminded',pg_temp.last(b),'time_proposed>c');
 perform pg_temp.at('2027-01-11 22:30'); perform pg_temp.eq('A night: silence',pg_temp.last(b),'time_proposed>c');
 perform pg_temp.at('2027-01-12 08:05'); perform pg_temp.eq('A half time',pg_temp.sent(b),'requested>p time_proposed>c time_reminder>c');
 perform pg_temp.ans('A yes',w.cu,b,true,'2027-01-21','17:00','');
 perform pg_temp.eq('A booked',pg_temp.now_(b),'confirmed 21/01 17:00 18:00 |');
 perform pg_temp.eq('A pro told, customer not',pg_temp.sent(b),'requested>p time_accepted>p time_proposed>c time_reminder>c');
 perform pg_temp.ans('A twice',w.cu,b,true,'2027-01-21','17:00','changed_meanwhile');
 perform pg_temp.eq('A old hour free',(select count(*)::text from busy_times(p,'2027-01-20')),'0');
 perform pg_temp.eq('A new hour taken',(select count(*)::text from busy_times(p,'2027-01-21')),'1');

 -- B: nobody answers the proposal: closed, and the texts do not blame the professional
 perform set_config('t.now','2027-01-12 10:00+02',false); b:=pg_temp.book('2027-01-25','12:00');
 perform pg_temp.prop('B proposes',w.pu,b,'2027-01-26','12:00','');
 perform pg_temp.at('2027-01-13 10:05'); perform pg_temp.eq('B closed, says whose turn it was',pg_temp.now_(b),'expired 25/01 12:00 13:00 | professional 26/01 12:00');
 perform pg_temp.eq('B both told',pg_temp.sent(b),'requested>p time_closed>c time_closed>p time_proposed>c');
 perform pg_temp.ans('B too late',w.cu,b,true,'2027-01-26','12:00','changed_meanwhile');

 -- C: the customer moves the request; the professional's old screen
 perform set_config('t.now','2027-01-13 11:00+02',false); b:=pg_temp.book('2027-01-27','12:00');
 perform pg_temp.at('2027-01-13 15:00'); perform pg_temp.eq('C first reminder',pg_temp.sent(b),'answer_reminder>p requested>p');
 perform pg_temp.prop('C customer moves it',w.cu,b,'2027-01-28','09:00','');
 perform pg_temp.eq('C moved, still a request',pg_temp.now_(b),'pending 28/01 09:00 10:00 |');
 perform pg_temp.eq('C full time to answer again',(select (response_deadline-asked_at)::text from bookings where id=b),'1 day');
 perform pg_temp.ans('C accepts what is no longer there',w.pu,b,true,'2027-01-27','12:00','changed_meanwhile');
 perform pg_temp.at('2027-01-13 18:05'); perform pg_temp.eq('C reminded again',pg_temp.sent(b),'answer_reminder>p answer_reminder>p requested>p time_asked>p');
 perform pg_temp.ans('C accepts',w.pu,b,true,'2027-01-28','09:00','');
 perform pg_temp.eq('C customer told',pg_temp.last(b),'confirmed>c');

 -- D: the professional proposes, then can after all / then declines
 b:=pg_temp.book('2027-01-29','12:00'); perform pg_temp.prop('D proposes',w.pu,b,'2027-01-30','12:00','');
 perform pg_temp.ans('D accepts the first after all',w.pu,b,true,'2027-01-29','12:00','');
 perform pg_temp.eq('D booked at the first',pg_temp.now_(b)||' '||pg_temp.last(b),'confirmed 29/01 12:00 13:00 | confirmed>c');
 b:=pg_temp.book('2027-01-31','12:00'); perform pg_temp.prop('D2 proposes',w.pu,b,'2027-02-01','12:00','');
 perform pg_temp.try('D2 ask another at once',w.cu,format('select send_to_another(%L,%L) is not null',b,p2),'true');
 perform pg_temp.act('D2 declines',w.pu,b,'decline','busy','declined');
 perform pg_temp.eq('D2 proposal gone',pg_temp.now_(b),'declined 31/01 12:00 13:00 |');
 perform pg_temp.prop('D2 nothing after a no',w.pu,b,'2027-02-01','12:00','changed_meanwhile');

 -- E: a booked one. It stands until the other side says yes
 b:=pg_temp.book('2027-02-10','12:00'); perform pg_temp.ans('E accept',w.pu,b,true,'2027-02-10','12:00','');
 perform pg_temp.prop('E customer proposes',w.cu,b,'2027-02-11','12:00','');
 perform pg_temp.eq('E stands',pg_temp.now_(b)||' '||pg_temp.last(b),'confirmed 10/02 12:00 13:00 | customer 11/02 12:00 time_proposed>p');
 perform pg_temp.ans('E no',w.pu,b,false,'2027-02-11','12:00','');
 perform pg_temp.eq('E as it was',pg_temp.now_(b)||' '||pg_temp.last(b),'confirmed 10/02 12:00 13:00 | time_refused>c');
 perform pg_temp.prop('E pro proposes',w.pu,b,'2027-02-12','09:00','');
 perform pg_temp.prop('E customer answers with another',w.cu,b,'2027-02-12','10:00','');
 perform pg_temp.ans('E pro says yes to it',w.pu,b,true,'2027-02-12','10:00','');
 perform pg_temp.eq('E moved',pg_temp.now_(b)||' '||pg_temp.last(b),'confirmed 12/02 10:00 11:00 | time_accepted>c');
 perform pg_temp.prop('E again',w.pu,b,'2027-02-13','10:00','');
 perform pg_temp.at('2027-01-14 18:10'); perform pg_temp.eq('E unanswered: stays, both told',pg_temp.now_(b)||' '||(select count(*) from notifications where booking_id=b and kind='time_unanswered'),'confirmed 12/02 10:00 11:00 | 2');
 -- the day before comes again after a move
 perform pg_temp.at('2027-02-11 10:30'); n:=(select count(*) from notifications where booking_id=b and kind='day_before');
 perform pg_temp.prop('E last minute',w.cu,b,'2027-02-13','10:00','');
 perform pg_temp.ans('E last minute yes',w.pu,b,true,'2027-02-13','10:00','');
 perform pg_temp.at('2027-02-12 14:30'); perform pg_temp.eq('E day before, twice in all',n||' '||(select count(*) from notifications where booking_id=b and kind='day_before'),'2 4');
 perform pg_temp.act('E cancel closes a proposal',w.cu,b,'cancel',null,'cancelled');
 -- half an hour before
 perform set_config('t.now','2027-02-14 10:00+02',false); b:=pg_temp.book('2027-02-14','11:30'); perform pg_temp.ans('E2 accept',w.pu,b,true,'2027-02-14','11:30','');
 perform set_config('t.now','2027-02-14 11:00+02',false); perform pg_temp.prop('E2 proposes',w.pu,b,'2027-02-14','18:00','');
 perform pg_temp.eq('E2 answer before it starts',(select (response_deadline=booking_starts(booking_date,start_time))::text from bookings where id=b),'true');
 perform pg_temp.at('2027-02-14 11:35'); perform pg_temp.eq('E2 stays',pg_temp.now_(b),'confirmed 14/02 11:30 12:30 |');
 perform pg_temp.prop('E2 after it started',w.pu,b,'2027-02-15','18:00','too_late');

 -- F: not for ever; and nothing written by hand
 perform set_config('t.now','2027-02-15 10:00+02',false); b:=pg_temp.book('2027-03-01','12:00');
 for n in 1..8 loop perform pg_temp.prop('F change '||n,case when n%2=0 then w.pu else w.cu end,b,(date '2027-03-01'+n)::text,'12:00',''); end loop;
 perform pg_temp.prop('F the ninth',w.cu,b,'2027-03-20','12:00','too_many');
 perform pg_temp.try('F by hand',w.cu,format('update bookings set proposed_by=''professional'',proposed_date=''2027-03-05'' where id=%L',b),'1');
 perform pg_temp.eq('F nothing changed',(select proposed_date::text from bookings where id=b),'2027-03-09');
 perform pg_temp.try('F new with a proposal',w.cu,format('insert into bookings(professional_id,customer_id,booking_date,booking_mode,proposed_by,proposed_date,time_changes) values(%L,%L,''2027-03-25'',''date'',''professional'',''2027-03-26'',-99)',p2,c),'1');
 perform pg_temp.eq('F insert cleaned',(select concat(proposed_by,time_changes) from bookings where professional_id=p2 and booking_date='2027-03-25'),'0');
 perform pg_temp.try('F inner functions closed',w.cu,format('select settle_other_time(x,true) from bookings x where id=%L',b),'ERR 42501');
 perform pg_temp.try('F inner functions closed 2',w.cu,format('select put_other_time(x,''professional'',''2027-03-21'',null) from bookings x where id=%L',b),'ERR 42501');
 perform pg_temp.try('F play a real professional',w.cu,format('select try_other_time(%L,''yes'')',b),'not_yours');
 -- only a day, then a day with an hour
 select id into b from bookings where professional_id=p2 and booking_date='2027-03-25';
 perform pg_temp.prop('F the same day, now with an hour',w.pu2,b,'2027-03-25','17:00','');
 perform pg_temp.ans('F yes',w.cu,b,true,'2027-03-25','17:00',''); perform pg_temp.eq('F has an hour',pg_temp.now_(b),'confirmed 25/03 17:00 |');

 -- G: with a calendar
 update professionals set booking_mode='full' where id=p;
 insert into availability_slots(professional_id,day_of_week,start_time,end_time) select p,d,'09:00','17:00' from generate_series(1,5) d;
 insert into availability_slots(professional_id,is_blocked,blocked_date) values(p,true,'2027-04-07');
 b:=pg_temp.book('2027-04-05','10:00'); b2:=pg_temp.book('2027-04-06','10:00'); update bookings set booking_mode='full' where id in(b,b2);
 perform pg_temp.prop('G taken',w.cu,b,'2027-04-06','10:30','slot_taken');
 perform pg_temp.prop('G evening, customer',w.cu,b,'2027-04-06','19:00','outside_hours');
 perform pg_temp.prop('G day off, customer',w.cu,b,'2027-04-07','10:00','outside_hours');
 perform pg_temp.prop('G without an hour',w.cu,b,'2027-04-08',null,'outside_hours');
 perform pg_temp.prop('G evening, professional may',w.pu,b,'2027-04-06','19:00','');
 perform pg_temp.prop('G proposes an hour',w.pu,b,'2027-04-08','10:00','');
 update bookings set booking_date='2027-04-08' where id=b2;  -- taken meanwhile
 perform pg_temp.ans('G taken since',w.cu,b,true,'2027-04-08','10:00','slot_taken');
 perform pg_temp.prop('G overlaps only itself',w.cu,b,'2027-04-05','10:30','');

 -- H: a made-up professional
 update professionals set booking_mode='date', user_id=null where id=p2;
 insert into bookings(professional_id,customer_id,booking_date,booking_mode) values(p2,c,'2027-04-20','date') returning id into b;
 perform pg_temp.try('H plays a proposal',w.cu,format('select try_other_time(%L,''propose'')',b),''); perform pg_temp.eq('H proposed',pg_temp.now_(b),'pending 20/04 | professional 21/04 10:00');
 perform pg_temp.try('H not somebody else''s',w.xu,format('select try_other_time(%L,''propose'')',b),'not_yours');
 perform pg_temp.ans('H yes',w.cu,b,true,'2027-04-21','10:00','');
 perform pg_temp.prop('H customer proposes',w.cu,b,'2027-04-22','10:00','');
 perform pg_temp.try('H plays no',w.cu,format('select try_other_time(%L,''no'')',b),''); perform pg_temp.eq('H as it was',pg_temp.now_(b),'confirmed 21/04 10:00 |');

 -- R: service reminders
 perform set_config('t.now','2027-06-15 12:00+03',false);
 insert into categories(id,name_el,name_en,tier) select x,x,x,(select tier from categories limit 1) from unnest(array['hvac','heating']) x on conflict do nothing;
 insert into professionals(user_id,first_name,last_name,phone,email,category_id,tier,city,status,profile_complete,booking_mode,slug,booking_enabled) values(null,'Ψύξη','Δοκιμή','2100000000','h@example.invalid','hvac',(select tier from professionals where id=p),'Αθήνα','active',true,'date','t-hvac',true) returning id into hv;
 update professionals set status='active',slug='t-hvac' where id=hv;
 perform pg_temp.eq('R nobody has one unasked',(select count(*)::text from service_reminders),'0');
 perform pg_temp.try('R on',w.cu,'select set_service_reminder(''heating'',true)','2027-09-01');
 perform pg_temp.try('R twice is once',w.cu,'select set_service_reminder(''heating'',true)','2027-09-01');
 perform pg_temp.try('R no season',w.cu,'select set_service_reminder(''plumber'',true)','unknown_category');
 perform pg_temp.try('R not signed in',null,'select set_service_reminder(''hvac'',true)','ERR 42501');
 perform pg_temp.try('R by hand',w.cu,format('insert into service_reminders values(%L,''hvac'',null,''2020-01-01'')',c),'ERR 42501');
 perform pg_temp.try('R sees own',w.cu,'select count(*) from service_reminders','1'); perform pg_temp.try('R not others',w.xu,'select count(*) from service_reminders','0');
 insert into bookings(professional_id,customer_id,booking_date,booking_mode,status) values(hv,c,'2027-06-10','date','completed') returning id into b;
 perform pg_temp.try('R from a job',w.cu,format('select set_service_reminder(''hvac'',true,%L)',b),'2028-04-01');
 perform pg_temp.try('R from a stranger''s job',w.xu,format('select set_service_reminder(''hvac'',true,%L)',b),'not_yours');
 perform pg_temp.try('R from a job of another category',w.cu,format('select set_service_reminder(''heating'',true,%L)',b),'not_yours');
 perform pg_temp.try('R demo customer on',w.du,'select set_service_reminder(''heating'',true)','2027-09-01');
 perform set_config('t.now','2027-08-31 12:00+03',false); perform run_booking_clock(); perform pg_temp.eq('R not early',(select count(*)::text from notifications where kind='service_reminder'),'0');
 perform set_config('t.now','2027-09-01 09:00+03',false); perform run_booking_clock(); perform pg_temp.eq('R not at nine',(select count(*)::text from notifications where kind='service_reminder'),'0');
 perform set_config('t.now','2027-09-01 10:05+03',false); perform run_booking_clock(); perform run_booking_clock();
 perform pg_temp.eq('R once, not to the made-up customer',(select string_agg(link||' '||(user_id=w.cu),',') from notifications where kind='service_reminder'),'/services?category=heating true');
 perform pg_temp.eq('R next year',(select next_on::text from service_reminders where customer_id=c and category_id='heating'),'2028-09-01');
 -- a job in winter covers April
 insert into bookings(professional_id,customer_id,booking_date,booking_mode,status) values(hv,c,'2028-02-10','date','completed') returning id into b2;
 perform set_config('t.now','2028-04-01 12:00+03',false); perform run_booking_clock();
 perform pg_temp.eq('R serviced in February: silent',(select count(*) from notifications where kind='service_reminder')||' '||(select next_on from service_reminders where category_id='hvac'),'1 2029-04-01');
 perform set_config('t.now','2029-04-01 12:00+03',false); perform run_booking_clock();
 perform pg_temp.eq('R leads to the same professional',(select link from notifications where kind='service_reminder' and title like '%κλιματιστικού'),'/professional/t-hvac?again='||b);
 update professionals set status='pending' where id=hv; perform set_config('t.now','2030-04-01 12:00+03',false); perform run_booking_clock();
 perform pg_temp.eq('R professional gone: the category',(select count(*)::text from notifications where kind='service_reminder' and link='/services?category=hvac'),'1');
 perform pg_temp.try('R off',w.cu,'select set_service_reminder(''hvac'',false)',null);
 perform set_config('t.now','2031-04-01 12:00+03',false); n:=(select count(*) from notifications where kind='service_reminder'); perform run_booking_clock();
 perform pg_temp.eq('R off is off',((select count(*) from notifications where kind='service_reminder')-n)::text,'0');
 perform pg_temp.eq('R nothing long after the season',(select count(*)||' '||(select next_on from service_reminders where category_id='heating' and customer_id=c) from notifications where kind='service_reminder' and title like '%λέβητα'),'1 2031-09-01');
 perform pg_temp.eq('I nothing private',(select count(*)::text from notifications where title||body ~ 'Κρυφή|6900000000|2100000000|Στάζει'),'0');
end $$;
\pset format unaligned
select 'FAIL '||name||': got '||coalesce(got,'null')||' want '||coalesce(want,'null') from res where got is distinct from want order by n;
select count(*) filter(where got is not distinct from want)||' of '||count(*)||' passed' from res;
select distinct on (kind,title) kind, title, body from notifications where kind like 'time%' or kind='service_reminder' order by kind,title;
rollback;
