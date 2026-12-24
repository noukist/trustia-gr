-- =============================================================
-- tests/db/danger_reports.sql
-- =============================================================
-- Checks of migration 151: which staff hears of a danger, and that its
-- email passes the 70 a day. ONLY on a local copy. Rolls everything back:
--
--   psql -d <local copy> -At -f tests/db/danger_reports.sql
\set ON_ERROR_STOP on
\set QUIET on
begin;
\o /dev/null
create temp table res(n serial, name text, got text, want text);
create function pg_temp.eq(nm text, got text, want text) returns void language sql as $$ insert into res(name,got,want) values(nm,got,want) $$;
create temp table pro as select p.id, p.category_id, c.tier from professionals p join categories c on c.id = p.category_id where p.deleted_at is null limit 1;
create temp table who as select u.id, row_number() over (order by u.id) n from auth.users u
  where not exists (select 1 from user_roles r where r.user_id = u.id) limit 5;
delete from notifications; delete from reports;

-- 1 reports of this category, 2 reports of another, 3 may hide this tier, 4 other right, 5 no group
insert into roles (id, name) select gen_random_uuid(), 'danger test ' || n from generate_series(1, 4) n;
insert into role_permissions (role_id, permission, scope_type, scope_id)
select r.id, v.p, v.t, v.s from pro, lateral (values
  (1, 'reports.handle', 'category', category_id::text),
  (2, 'reports.handle', 'category', (select id::text from categories c where c.id::text <> category_id::text limit 1)),
  (3, 'pros.hide', 'tier', tier::text), (4, 'reviews.moderate', 'all', '')) v(n, p, t, s) join roles r on r.name = 'danger test ' || v.n;
insert into user_roles (user_id, role_id) select w.id, r.id from who w join roles r on r.name = 'danger test ' || w.n;

select submit_report('professional', id, 'danger') from pro;
select pg_temp.eq('who hears of it', string_agg(w.n::text, ',' order by w.n), '1,3') from who w join notifications n on n.user_id = w.id and n.kind = 'danger_report';
select pg_temp.eq('every Global admin too', count(*)::text, (select count(distinct user_id)::text from user_roles join roles r on r.id = role_id where r.is_system))
from notifications where kind = 'danger_report' and user_id not in (select id from who);

-- A professional about a customer: reason of migration 157, target is a booking of theirs
insert into bookings (id, professional_id, customer_id, customer_name, booking_date) select '00000000-0000-4000-8000-00000000d151', id, (select id from customers limit 1), 'Πελάτης', current_date from pro;
insert into reports (reporter_id, target_type, target_id, reason) select id, 'booking', '00000000-0000-4000-8000-00000000d151', 'customer_danger' from who where n = 5;
select pg_temp.eq('danger from a customer', count(*)::text, '1') from notifications where kind = 'danger_report' and body like '%από πελάτη%' and user_id = (select id from who where n = 1);

-- The 70 emails of the day are gone
delete from notifications where user_id <> (select id from who where n = 1);
insert into notifications (user_id, title, body, kind, email_status, email_tried_at) select id, 'sent', 'x', 'booking_new', 'sent', now() from who, generate_series(1, 70) where n = 1;
insert into notifications (user_id, title, body, kind, created_at) select id, 'older news', 'x', 'booking_new', now() - interval '2 hours' from who where n = 1;
select pg_temp.eq('the day is full', (emails_sent_today() >= 70)::text, 'true');
select pg_temp.eq('danger goes out', (select kind from claim_notification_email()), 'danger_report');
select pg_temp.eq('and the other one', (select kind from claim_notification_email()), 'danger_report');
select pg_temp.eq('the rest waits', (select kind from claim_notification_email()), null);
\o
select 'FAILED ' || name || ': got ' || coalesce(got, 'null') || ', want ' || coalesce(want, 'null') from res where got is distinct from want;
select count(*) filter (where got is not distinct from want) || ' of ' || count(*) || ' passed' from res;
rollback;
