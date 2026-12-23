-- =============================================================
-- tests/db/professional_alerts.sql
-- =============================================================
-- Checks of migration 071: who is told that a professional joined, who
-- is not, how often, and what a visitor may write into the table.
-- ONLY on a local copy of the database. Rolls everything back:
--
--   psql -d <local copy> -At -f tests/db/professional_alerts.sql
--
-- Prints every check that failed, then "N of N passed".
\set ON_ERROR_STOP on
\set QUIET on
begin;
\o /dev/null
create temp table res(n serial, name text, got text, want text);
create function pg_temp.eq(nm text, got text, want text) returns void language sql as $$ insert into res(name,got,want) values(nm,got,want) $$;
create function pg_temp.matches() returns text language sql as $$ select coalesce(string_agg(split_part(email, '@', 1), ' ' order by email), 'none') from matched_requests() $$;
delete from notification_requests; delete from notifications;

-- A real professional: a plumber near Kalamaria, two hours old
create temp table p as select id from professionals where category_id = 'plumber' and user_id is not null limit 1;
delete from professional_areas where professional_id in (select id from p);
update professionals set created_at = now() - interval '2 hours', status = 'active', profile_complete = true, deleted_at = null,
  vacation_start = null, vacation_end = null, city = 'Θεσσαλονίκη', lat = 40.583, lng = 22.950 where id in (select id from p);
update professionals set created_at = now() - interval '9 days' where id not in (select id from p);

create function pg_temp.ask(who text, cat text, place text, la float8 default null, ln float8 default null, areas text[] default '{}', ago interval default '3 days') returns void language sql as $$
  insert into notification_requests (email, category_id, location, lat, lng, area_ids, created_at) values (who || '@trustia.test', cat, place, la, ln, areas, now() - ago) $$;
select pg_temp.ask('near', 'plumber', 'Πανόραμα', 40.586, 23.031, '{panorama}');
select pg_temp.ask('far', 'plumber', 'Αθήνα', 37.98, 23.73, '{athens-kentro}');
select pg_temp.ask('name', 'plumber', 'ΘΕΣΣΑΛΟΝΊΚΗ, Ελλάδα');
select pg_temp.ask('othername', 'plumber', 'Λάρισα');
select pg_temp.ask('anywhere', 'plumber', '');
select pg_temp.ask('othertrade', 'electrician', '');
select pg_temp.ask('late', 'plumber', '', ago => '1 hour');
insert into notification_requests (email, category_id, created_at) values ('demo-wait-1@example.invalid', 'plumber', now() - interval '3 days');
select pg_temp.eq('60 km, same town name, anywhere', pg_temp.matches(), 'anywhere name near');

insert into professional_areas (professional_id, area_id) select id, 'kalamaria' from p;
select pg_temp.eq('chosen areas decide over distance', pg_temp.matches(), 'anywhere name');
update notification_requests set area_ids = '{kalamaria,panorama}' where email like 'near@%';
select pg_temp.eq('one common area is enough', pg_temp.matches(), 'anywhere name near');

-- When the professional is not there for customers
create function pg_temp.hidden(nm text, change text, undo text) returns void language plpgsql as $$ begin
  execute 'update professionals set ' || change || ' where id in (select id from p)';
  perform pg_temp.eq(nm, pg_temp.matches(), 'none');
  execute 'update professionals set ' || undo || ' where id in (select id from p)'; end $$;
select pg_temp.hidden('not active', 'status = ''inactive''', 'status = ''active''');
select pg_temp.hidden('profile not complete', 'profile_complete = false', 'profile_complete = true');
select pg_temp.hidden('deleted', 'deleted_at = now()', 'deleted_at = null');
select pg_temp.hidden('on vacation', 'vacation_start = current_date, vacation_end = current_date', 'vacation_start = null, vacation_end = null');
select pg_temp.hidden('registered minutes ago', 'created_at = now() - interval ''10 minutes''', 'created_at = now() - interval ''2 hours''');
update auth.users set email = 'x@example.invalid' where id = (select user_id from professionals where id in (select id from p));
select pg_temp.eq('a made-up professional', pg_temp.matches(), 'none');
update auth.users set email = 'x@trustia.test' where id = (select user_id from professionals where id in (select id from p));
select pg_temp.eq('demo ids', string_agg(is_demo_professional(i::uuid)::text, ' '), 'true true false false')
from unnest(array['d0000000-0000-0000-0000-00000000c0de', 'a1000000-0000-0000-0000-000000000008', 'a1000000-0000-0000-0000-000000000009', '1903bc8d-19e0-4955-ad05-f12fa008127a']) i;

-- One a day to an address, whatever it asked for
update notification_requests set email = 'One@trustia.test' where email like 'near@%';
update notification_requests set email = 'one@trustia.test' where email like 'name@%';
delete from notification_requests where email like 'anywhere@%';
create temp table got as select * from claim_professional_alert();
select pg_temp.eq('the first is given out', count(*)::text, '1') from got;
select pg_temp.eq('the other waits meanwhile', count(*)::text, '0') from claim_professional_alert();
update notification_requests set notified_at = now() where id = (select id from got);
select pg_temp.eq('and for a day after', count(*)::text, '0') from claim_professional_alert();
update notification_requests set notified_at = now() - interval '25 hours', email_tried_at = now() - interval '25 hours' where notified_at is not null;
select pg_temp.eq('then it is its turn', count(*)::text, '1') from claim_professional_alert();
select pg_temp.eq('never the same request twice', lower(pg_temp.matches()), 'one');

-- Limits of a day
update notification_requests set email_tried_at = null, email_attempts = 0 where notified_at is null;
insert into notification_requests (email, category_id, location, notified_at) select 'n' || i || '@trustia.test', 'plumber', 'x', now() from generate_series(1, 20) i;
select pg_temp.eq('20 a day', count(*)::text, '0') from claim_professional_alert();
select pg_temp.eq('they count with the others', emails_sent_today()::text, '20');

-- Old requests go
update notification_requests set created_at = now() - interval '13 months' where email like 'n1@%';
select run_professional_alerts();
select pg_temp.eq('deleted after a year', count(*)::text, '0') from notification_requests where email like 'n1@%';

-- What a visitor may do
create function pg_temp.visitor(q text) returns text language plpgsql as $$ declare r text := 'ok'; begin
  begin perform set_config('role', 'anon', true); execute q; exception when others then r := sqlstate; end;
  perform set_config('role', 'postgres', true); return r; end $$;
select pg_temp.eq('fill in the form', pg_temp.visitor($$insert into notification_requests (email, category_id, location, area_ids, locale) values ('v@trustia.test', 'plumber', 'x', '{panorama}', 'en')$$), 'ok');
select pg_temp.eq('not say when it was sent', pg_temp.visitor($$insert into notification_requests (email, category_id, notified_at) values ('w@trustia.test', 'plumber', now())$$), '42501');
select pg_temp.eq('not date it back', pg_temp.visitor($$insert into notification_requests (email, category_id, created_at) values ('w@trustia.test', 'plumber', now() - interval '1 year')$$), '42501');
select pg_temp.eq('no odd language', pg_temp.visitor($$insert into notification_requests (email, category_id, locale) values ('w@trustia.test', 'plumber', 'xx')$$), '23514');
select pg_temp.eq(f || ' for ' || r, has_function_privilege(r, 'public.' || f || '()', 'execute')::text, 'false')
from unnest(array['anon', 'authenticated']) r, unnest(array['matched_requests', 'claim_professional_alert', 'run_professional_alerts', 'emails_sent_today']) f;

\o
select 'FAILED ' || name || ': got ' || coalesce(got, 'null') || ', want ' || coalesce(want, 'null') from res where got is distinct from want order by n;
select count(*) filter (where got is not distinct from want) || ' of ' || count(*) || ' passed' from res;
rollback;
