-- =============================================================
-- tests/db/list_score.sql
-- =============================================================
-- Checks of migration 152 with five made-up plumbers: the order, the four
-- signs, and that nobody writes their own place.
-- ONLY on a local copy. Rolls everything back:
--
--   psql -d <local copy> -At -f tests/db/list_score.sql
\set ON_ERROR_STOP on
\set QUIET on
begin;
\o /dev/null
create temp table res(n serial, name text, got text, want text);
grant all on res to authenticated; grant all on sequence res_n_seq to authenticated;
create function pg_temp.eq(nm text, got text, want text) returns void language sql as $$ insert into res(name,got,want) values(nm,got,want) $$;
create temp table five(name text, best int, best_n int, less_n int, recent boolean, whole boolean, came int);
insert into five values ('Μαρία', 5, 24, 6, true, true, 3), ('Νίκος', 5, 36, 4, false, false, 0), ('Γιώργος', 5, 36, 84, true, true, 3),
  ('Ελένη', 5, 2, 0, true, false, 0), ('Πέτρος', 4, 6, 54, true, true, 3), ('Νέα', 5, 0, 0, false, true, 0);

set local session_replication_role = replica; -- only what 152 counts, without the emails and limits of the real thing
insert into professionals (first_name, last_name, phone, email, category_id, tier, status, profile_complete, city, avatar_url, bio, price_text)
select name, 'Πέντε', '2100000000', name || '@trustia.test', 'plumber', 'trades', 'active', true, 'Αθήνα',
       case when whole then 'x' end, case when whole then 'Υδραυλικές εργασίες' end, case when whole then '40' end from five;
create temp table p as select p.id, f.* from professionals p join five f on f.name = p.first_name and p.last_name = 'Πέντε';
insert into portfolio_photos (professional_id, photo_url) select id, 'x' from p where whole;
insert into reviews (professional_id, customer_id, rating, type, weight, status, created_at)
select p.id, gen_random_uuid(), case when i <= best_n then best else best - 1 end, 'invitation', 1, 'active', now() - case when recent then interval '5 days' else interval '200 days' end
from p, generate_series(1, best_n + less_n) i;
create temp table who as select id, row_number() over (order by id) n from auth.users u where not exists (select 1 from professionals x where x.user_id = u.id) limit 3;
insert into link_customers (professional_id, user_id) select p.id, w.id from p join who w on w.n <= p.came;
set local session_replication_role = origin;

select private.refresh_list_scores();
create function pg_temp.scores() returns text language sql as $$ select string_agg(first_name || ' ' || round(list_score, 2), ', ' order by list_score desc, review_count desc, id) from professionals where last_name = 'Πέντε' $$;
select pg_temp.eq('five plumbers and one without reviews', pg_temp.scores(), 'Μαρία 4.84, Νίκος 4.80, Γιώργος 4.44, Ελένη 4.34, Πέτρος 3.32, Νέα 0.05');
update platform_settings set value = '0' where key = 'list_push';
select private.refresh_list_scores();
select pg_temp.eq('without the push the stars decide', pg_temp.scores(), 'Νίκος 4.80, Μαρία 4.69, Γιώργος 4.29, Ελένη 4.29, Πέτρος 3.17, Νέα 0.00');
update platform_settings set value = '900' where key = 'list_push';
select private.refresh_list_scores();
select pg_temp.eq('never more than 0.3', (select max(list_score)::text from professionals where first_name = 'Μαρία' and last_name = 'Πέντε'), '4.986');
update platform_settings set value = '5' where key = 'list_push';

-- Fast answers: three customers, one answer late out of five is 8 of 10
create temp table asks(n int, customer int, hours int);
create function pg_temp.answers() returns text language sql as $$ select answers::text from private.list_signs((select id from p where name = 'Νίκος')) $$;
create temp table c as select id, row_number() over (order by id) n from customers limit 3;
create function pg_temp.ask(k int, customer int, hours int) returns void language plpgsql as $$
declare b uuid := gen_random_uuid(); begin
  insert into bookings (id, professional_id, customer_id, booking_date, created_at) select b, (select id from p where name = 'Νίκος'), c.id, current_date, now() - interval '10 days' from c where c.n = customer;
  if hours is not null then
    insert into person_events (user_id, type, professional_id, booking_id, details, created_at)
    select (select id from who limit 1), 'booking_declined', (select id from p where name = 'Νίκος'), b, '{"by":"professional"}', now() - interval '10 days' + hours * interval '1 hour';
  end if;
end $$;
set local session_replication_role = replica;
select pg_temp.ask(1, 1, 2), pg_temp.ask(2, 1, 2), pg_temp.ask(3, 2, 23);
select pg_temp.eq('two customers are not enough', pg_temp.answers(), 'false');
select pg_temp.ask(4, 3, 1);
select pg_temp.eq('three customers, all answered', pg_temp.answers(), 'true');
select pg_temp.ask(5, 3, 30);
select pg_temp.eq('one late out of five', pg_temp.answers(), 'true');
select pg_temp.ask(6, 3, null);
select pg_temp.eq('and one never answered', pg_temp.answers(), 'false');
set local session_replication_role = origin;

-- The owner cannot move themselves, and nobody counts for their own link
update professionals set user_id = (select id from who where n = 1) where id = (select id from p where name = 'Πέτρος');
delete from link_customers;
grant select on p to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id from who where n = 1), 'role', 'authenticated')::text, true);
set local role authenticated;
update professionals set list_score = 9, bio = 'νέο κείμενο' where id = (select id from p where name = 'Πέτρος');
select came_by_link((select id from p where name = 'Πέτρος')), came_by_link((select id from p where name = 'Νίκος')), came_by_link((select id from p where name = 'Νίκος'));
reset role;
select pg_temp.eq('nobody writes their own place', (list_score < 4)::text || ' ' || bio, 'true νέο κείμενο') from professionals where id = (select id from p where name = 'Πέτρος');
select pg_temp.eq('one person counts once, never for themselves', count(*)::text, '1') from link_customers;
\o
select 'FAILED ' || name || ': got ' || coalesce(got, 'null') || ', want ' || coalesce(want, 'null') from res where got is distinct from want;
select count(*) filter (where got is not distinct from want) || ' of ' || count(*) || ' passed' from res;
rollback;
