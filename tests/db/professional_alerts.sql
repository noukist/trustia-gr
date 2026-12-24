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
delete from notification_requests; delete from notifications; delete from alert_mailboxes;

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

-- How often: 30 days for an address nobody proved, a day for a proven one
update notification_requests set email = 'On.e+x@gmail.com' where email like 'near@%';
update notification_requests set email = 'one@googlemail.com' where email like 'name@%';
delete from notification_requests where email like 'anywhere@%';
create temp table got as select * from claim_professional_alert();
select pg_temp.eq('the first is given out, with a link to stop', count(stop_token)::text, '1') from got;
select pg_temp.eq('the token is not the id', (stop_token <> id)::text, 'true') from got;
select pg_temp.eq('the other waits meanwhile', count(*)::text, '0') from claim_professional_alert();
update notification_requests set notified_at = now() where id = (select id from got);
create function pg_temp.after(ago interval) returns text language plpgsql as $$ declare n int; begin
  update notification_requests set notified_at = now() - ago, email_tried_at = now() - ago where notified_at is not null;
  update notification_requests set email_attempts = 0, email_tried_at = null where notified_at is null;
  select count(*) into n from claim_professional_alert(); return n::text; end $$;
select pg_temp.eq('not after 29 days', pg_temp.after('29 days'), '0');
select pg_temp.eq('after 31 days', pg_temp.after('31 days'), '1');
update notification_requests set proven = true where notified_at is null;
select pg_temp.eq('proven: not the same day', pg_temp.after('23 hours'), '0');
select pg_temp.eq('proven: the next day', pg_temp.after('25 hours'), '1');
select pg_temp.eq('never the same request twice', (select count(*)::text from matched_requests()), '1');

-- Limits of a day
update notification_requests set email_tried_at = null, email_attempts = 0 where notified_at is null;
insert into notification_requests (email, category_id, location, notified_at) select 'n' || i || '@trustia.test', 'plumber', 'x', now() from generate_series(1, 10) i;
select pg_temp.eq('10 unproven a day: a proven one still leaves', count(*)::text, '1') from claim_professional_alert();
update notification_requests set email_tried_at = null, email_attempts = 0, proven = false where notified_at is null;
select pg_temp.eq('an unproven one waits', count(*)::text, '0') from claim_professional_alert();
update notification_requests set proven = true where notified_at is null;
insert into notification_requests (email, category_id, location, notified_at) select 'n' || i || '@trustia.test', 'plumber', 'x', now() from generate_series(11, 20) i;
select pg_temp.eq('20 a day', count(*)::text, '0') from claim_professional_alert();
select pg_temp.eq('they count with the others', (emails_sent_today() >= 20)::text, 'true');

-- Old requests go
update notification_requests set created_at = now() - interval '13 months' where email like 'n1@%';
select run_professional_alerts();
select pg_temp.eq('deleted after a year', count(*)::text, '0') from notification_requests where email like 'n1@%';

-- What a visitor may do
create function pg_temp.visitor(q text) returns text language plpgsql as $$ declare r text := 'ok'; begin
  begin perform set_config('role', 'anon', true); execute q; exception when others then r := sqlstate; end;
  perform set_config('role', 'postgres', true); return r; end $$;
create function pg_temp.asks(who text, cat text, place text) returns text language sql as $$ select pg_temp.visitor(format('select request_alert(%L, %L, %L)', who, cat, place)) $$;
create function pg_temp.kept(who text) returns text language sql as $$ select count(*)::text from notification_requests where email = who $$;
select pg_temp.eq('ask', pg_temp.asks(' V@trustia.test ', 'plumber', 'Αθήνα, 0'), 'ok');
select pg_temp.eq('saved clean', pg_temp.kept('v@trustia.test'), '1');
select pg_temp.eq('the same town in other words: same answer', pg_temp.asks('v+2@trustia.test', 'plumber', 'ΑΘΉΝΑ, 1'), 'ok');
select pg_temp.eq('and not saved', (select count(*)::text from notification_requests where mailbox(email) = 'v@trustia.test'), '1');
select pg_temp.eq('a stranger is asked for 30 times: same answer', string_agg(distinct pg_temp.asks('stranger@trustia.test', 'plumber', 'Πόλη ' || i), ' '), 'ok') from generate_series(1, 30) i;
select pg_temp.eq('3 are kept', pg_temp.kept('stranger@trustia.test'), '3');
select pg_temp.eq('no address: ' || replace(bad, chr(10), ' '), pg_temp.asks(bad, 'plumber', ''), '23514')
from unnest(array['not an email', 'a@x.gr,b@x.gr', 'a@x.gr' || chr(10) || 'Bcc: b@x.gr', 'a@x', 'a b@x.gr', '<a@x.gr>', '@x.gr', 'a@@x.gr']) bad;
select pg_temp.eq('unknown trade', pg_temp.asks('v@trustia.test', 'nothing', ''), 'P0001');
select pg_temp.eq('no endless place', pg_temp.asks('long@trustia.test', 'plumber', repeat('x', 201)), '23514');
-- The same error for somebody who is already there: v@ waits for a plumber in Αθήνα
select pg_temp.eq('tells nothing: ' || left(q, 40), pg_temp.visitor('select request_alert(p_category => ''plumber'', p_email => ''' || who || '@trustia.test'', ' || q || ')'), '23514')
from unnest(array['v', 'new', 'stranger']) who, unnest(array['p_location => ''Αθήνα'', p_lat => 999, p_lng => 1', 'p_location => ''Αθήνα'', p_lat => 38', 'p_location => ''Αθήνα,' || repeat('x', 300) || '''', 'p_area_ids => array_fill(''a''::text, array[101])']) q;
select pg_temp.eq('not straight into the table', pg_temp.visitor($$insert into notification_requests (email, category_id) values ('w@trustia.test', 'plumber')$$), '42501');
select pg_temp.eq('nobody reads the tokens', pg_temp.visitor('select * from alert_mailboxes'), '42501');

create function pg_temp.fill() returns text language sql as $$ insert into notification_requests (email, category_id) select 'f' || i || '@trustia.test', 'plumber' from generate_series(1, 200) i; select 'ok' $$;

-- The link that stops
insert into alert_mailboxes (fingerprint) select mailbox_fingerprint('stranger@trustia.test');
select pg_temp.eq('an unknown token: same answer', pg_temp.visitor(format('select stop_alerts(%L)', gen_random_uuid())), 'ok');
select pg_temp.eq('and nothing changed', pg_temp.kept('stranger@trustia.test'), '3');
select pg_temp.eq('stop', pg_temp.visitor(format('select stop_alerts(%L)', (select stop_token from alert_mailboxes where fingerprint = mailbox_fingerprint('stranger@trustia.test')))), 'ok');
select pg_temp.eq('open requests are gone', pg_temp.kept('stranger@trustia.test'), '0');
select pg_temp.eq('others stay', pg_temp.kept('v@trustia.test'), '1');
select pg_temp.eq('asked again: same answer', pg_temp.asks('Stranger+new@trustia.test', 'plumber', ''), 'ok');
select pg_temp.eq('not saved', (select count(*)::text from notification_requests where mailbox(email) = 'stranger@trustia.test'), '0');
-- Its owner signs in and asks: allowed again
update auth.users set email = 'stranger@trustia.test', email_confirmed_at = now() where id = (select user_id from professionals where id in (select id from p));
create function pg_temp.owner(q text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select user_id from professionals where id in (select id from p)), 'role', 'authenticated')::text, true);
  execute q; perform set_config('request.jwt.claims', '', true); end $$;
select pg_temp.owner($$select request_alert('stranger@trustia.test', 'plumber', '')$$);
select pg_temp.eq('the owner is proven', (select string_agg(proven::text, ' ') from notification_requests where email = 'stranger@trustia.test'), 'true');
select pg_temp.owner($$select request_alert('other@trustia.test', 'plumber', '')$$);
select pg_temp.eq('for somebody else it is not', (select string_agg(proven::text, ' ') from notification_requests where email = 'other@trustia.test'), 'false');
select pg_temp.eq('everybody together: 200 an hour', (select pg_temp.asks('last@trustia.test', 'plumber', '')), 'P0001')
from (select count(*) from (select 1) x) y where pg_temp.fill() is not null;
select pg_temp.owner($$select request_alert('stranger@trustia.test', 'electrician', 'Βόλος')$$);
select pg_temp.eq('but not for a proven one', (select count(*)::text from notification_requests where location = 'Βόλος'), '1');

select pg_temp.eq(f || ' for ' || r, has_function_privilege(r, 'public.' || f || '()', 'execute')::text, 'false')
from unnest(array['anon', 'authenticated']) r, unnest(array['matched_requests', 'claim_professional_alert', 'run_professional_alerts', 'emails_sent_today']) f;

\o
select 'FAILED ' || name || ': got ' || coalesce(got, 'null') || ', want ' || coalesce(want, 'null') from res where got is distinct from want order by n;
select count(*) filter (where got is not distinct from want) || ' of ' || count(*) || ' passed' from res;
rollback;
