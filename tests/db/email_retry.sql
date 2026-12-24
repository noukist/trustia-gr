-- =============================================================
-- tests/db/email_retry.sql
-- =============================================================
-- Checks of migration 070: which email goes next, how long it waits
-- after a failure, and that part of the day's emails stays free.
-- ONLY on a local copy of the database. Rolls everything back:
--
--   psql -d <local copy> -At -f tests/db/email_retry.sql
--
-- Prints every check that failed, then "N of N passed".
\set ON_ERROR_STOP on
\set QUIET on
begin;
\o /dev/null
create temp table res(n serial, name text, got text, want text);
create function pg_temp.eq(nm text, got text, want text) returns void language sql as $$ insert into res(name,got,want) values(nm,got,want) $$;
create temp table who as select id from auth.users where email = 'maria.pelatis@trustia.test';
create function pg_temp.next() returns text language sql as $$ select (select title from claim_notification_email()) $$;
create function pg_temp.age(t text, ago interval) returns void language sql as $$ update notifications set email_tried_at = now() - ago where title = t $$;

delete from notifications;
insert into notifications (user_id, title, body, kind, created_at)
select id, t, 'x', k, now() - a from who, (values
  ('welcome', 'welcome_customer', interval '3 hours'), ('older', 'booking_new', interval '2 hours'),
  ('newer', 'booking_new', interval '1 hour'), ('yesterday', 'booking_new', interval '25 hours')) v(t, k, a);

select pg_temp.eq('the oldest news first', pg_temp.next(), 'older');
select pg_temp.eq('then the next, not the same again', pg_temp.next(), 'newer');
select pg_temp.eq('the welcome after the news', pg_temp.next(), 'welcome');
select pg_temp.eq('nothing older than a day', pg_temp.next(), null);
select pg_temp.eq('taken and counted', email_status || email_attempts, 'sending1') from notifications where title = 'older';

-- One that keeps failing: 5 minutes, 15 minutes, 1 hour, 4 hours, the end
delete from notifications where title <> 'older';
do $$ declare w interval; begin
  foreach w in array array['5 minutes', '15 minutes', '1 hour', '4 hours']::interval[] loop
    update notifications set email_status = 'pending';
    perform pg_temp.age('older', w - interval '1 minute');
    perform pg_temp.eq('too early before ' || w, pg_temp.next(), null);
    perform pg_temp.age('older', w + interval '1 minute');
    perform pg_temp.eq('again after ' || w, pg_temp.next(), 'older');
  end loop;
end $$;
update notifications set email_status = 'pending', email_tried_at = now() - interval '9 hours';
select pg_temp.eq('five tries at most', email_attempts::text || coalesce(pg_temp.next(), ' none'), '5 none') from notifications;
select tidy_notification_emails();
select pg_temp.eq('then given up', email_status, 'failed') from notifications;

-- A sender that stopped half-way
update notifications set email_status = 'sending', email_attempts = 1, email_tried_at = now() - interval '9 minutes';
select tidy_notification_emails();
select pg_temp.eq('nine minutes: still being sent', email_status, 'sending') from notifications;
select pg_temp.age('older', interval '11 minutes');
select tidy_notification_emails();
select pg_temp.eq('eleven minutes: free again', email_status, 'pending') from notifications;
update notifications set email_status = 'sending', email_tried_at = null, email_attempts = 0;
select tidy_notification_emails();
select pg_temp.eq('left by the older function: free too', email_status, 'pending') from notifications;

-- The day's emails
delete from notifications;
insert into notifications (user_id, title, body, email_status, email_attempts, email_tried_at)
select id, 'gone', 'x', 'sent', 1, now() from who, generate_series(1, 69);
insert into notifications (user_id, title, body, email_status, email_attempts, email_tried_at)
select id, 'before midnight', 'x', 'sent', 1, date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' - interval '1 second' from who, generate_series(1, 50);
insert into notifications (user_id, title, body) select id, 'the 70th', 'x' from who;
insert into notifications (user_id, title, body, created_at) select id, 'the 71st', 'x', now() + interval '1 second' from who;
select pg_temp.eq('yesterday does not count', pg_temp.next(), 'the 70th');
select pg_temp.eq('30 stay free for sign-in', pg_temp.next(), null);
select pg_temp.eq('and the rest waits', email_status, 'pending') from notifications where title = 'the 71st';

-- Nobody but the sender
select pg_temp.eq(f || ' for ' || r, has_function_privilege(r, 'public.' || f || '()', 'execute')::text, 'false')
from unnest(array['anon', 'authenticated']) r, unnest(array['claim_notification_email', 'emails_sent_today', 'tidy_notification_emails']) f;
select pg_temp.eq('the sender may', has_function_privilege('service_role', 'public.claim_notification_email()', 'execute')::text, 'true');

\o
select 'FAILED ' || name || ': got ' || coalesce(got, 'null') || ', want ' || coalesce(want, 'null') from res where got is distinct from want order by n;
select count(*) filter (where got is not distinct from want) || ' of ' || count(*) || ' passed' from res;
rollback;
