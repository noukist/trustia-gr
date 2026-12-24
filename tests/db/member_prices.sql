-- =============================================================
-- tests/db/member_prices.sql: the rules of docs/member-prices.md
-- =============================================================
-- Only on the copy; everything is rolled back:
--   docker exec -i supabase_db_trustia-copy psql -U postgres -d postgres < tests/db/member_prices.sql
-- Prints one line per rule and stops with an error if any failed. What is
-- tried between SAVEPOINT and ROLLBACK is remembered in a psql variable.
-- =============================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
BEGIN;
CREATE TEMP TABLE results (n serial, rule text, ok boolean);
GRANT ALL ON results TO PUBLIC; GRANT ALL ON SEQUENCE results_n_seq TO PUBLIC;
CREATE FUNCTION pg_temp.ok(rule text, passed boolean) RETURNS void LANGUAGE sql AS $$ INSERT INTO results (rule, ok) VALUES (rule, coalesce(passed, false)) $$;
-- Signs somebody in for the next statements; null = the system
CREATE FUNCTION pg_temp.as_(email_ text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims', coalesce((SELECT jsonb_build_object('sub', id, 'role', 'authenticated')::text FROM auth.users WHERE email = email_), '{}'), true); END $$;
-- The error of a statement, or 'fine'
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'fine'; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $$;
CREATE FUNCTION pg_temp.pro(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT p.id FROM professionals p JOIN auth.users u ON u.id = p.user_id WHERE u.email LIKE n || '.%' $$;
-- As if the whole membership were older by some days
CREATE FUNCTION pg_temp.ago(who uuid, d int) RETURNS void LANGUAGE sql AS $$
  UPDATE subscriptions SET created_at = created_at - make_interval(days => d), starts_at = starts_at - make_interval(days => d), ends_at = ends_at - make_interval(days => d),
    payment_verified_at = payment_verified_at - make_interval(days => d) WHERE professional_id = who;
  UPDATE private.member_deals SET given_at = given_at - make_interval(days => d), ends_at = ends_at - make_interval(days => d), ended_at = ended_at - make_interval(days => d) WHERE professional_id = who;
  UPDATE private.member_terms SET locked_day = locked_day - make_interval(days => d), late_since = late_since - make_interval(days => d),
    paused_at = paused_at - make_interval(days => d), on_time_until = on_time_until - make_interval(days => d) WHERE professional_id = who; $$;
CREATE FUNCTION pg_temp.owes(who uuid) RETURNS numeric LANGUAGE sql AS $$ SELECT total_amount FROM subscriptions WHERE professional_id = who AND payment_status = 'pending' ORDER BY created_at DESC LIMIT 1 $$;
CREATE FUNCTION pg_temp.pay(who uuid) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.try(format('UPDATE subscriptions SET payment_status = ''verified'' WHERE professional_id = %L AND payment_status = ''pending''', who)) $$;
CREATE FUNCTION pg_temp.told(who uuid, k text) RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM notifications n JOIN professionals p ON p.user_id = n.user_id WHERE p.id = who AND n.kind = k $$;
CREATE FUNCTION pg_temp.covered(who uuid) RETURNS int LANGUAGE sql AS $$ SELECT round(extract(epoch FROM private.covered_until(who) - now()) / 86400)::int $$;
\o /dev/null
-- The prices of the copy: trades 30 / 50 / 84. Clean start, whatever the site's tests left.
DELETE FROM private.member_terms; DELETE FROM private.member_deals; DELETE FROM private.member_steps; DELETE FROM notifications; DELETE FROM referrals;
DELETE FROM subscriptions WHERE id NOT IN (SELECT DISTINCT ON (professional_id) id FROM subscriptions ORDER BY professional_id, created_at);
UPDATE subscriptions SET payment_status = 'pending', billing_plan = 'annual', created_at = now() - interval '1 day', starts_at = now(), ends_at = now() + interval '180 days', payment_verified_at = null, total_amount = 84, monthly_price = 7 WHERE professional_id IN (pg_temp.pro('nikos'), pg_temp.pro('eleni'));
SELECT set_config('t.nikos', pg_temp.pro('nikos')::text, true), set_config('t.eleni', pg_temp.pro('eleni')::text, true), set_config('t.anna', pg_temp.pro('anna')::text, true);
CREATE TEMP VIEW me AS SELECT current_setting('t.nikos')::uuid AS nikos, current_setting('t.eleni')::uuid AS eleni, current_setting('t.anna')::uuid AS anna;

-- ── The locked price ──
SELECT pg_temp.ok('nobody holds a place before paying', NOT EXISTS (SELECT 1 FROM private.member_terms));
SELECT pg_temp.pay(nikos) FROM me;
SELECT pg_temp.ok('the first payment takes a place', (SELECT locked_day IS NOT NULL FROM private.member_terms, me WHERE professional_id = nikos));
SELECT pg_temp.ok('paid months go after the free ones', pg_temp.covered(nikos) BETWEEN 543 AND 547) FROM me;
-- One price each: earlier tests on the same copy may have left more
DELETE FROM private.price_history h USING private.price_history newer
 WHERE newer.tier = h.tier AND newer.billing_plan = h.billing_plan AND newer.valid_from > h.valid_from;
UPDATE private.price_history SET valid_from = '2020-01-01';
SELECT pg_temp.ago(nikos, 5) FROM me;
UPDATE subscription_prices SET total = 120 WHERE tier = 'trades' AND billing_plan = 'annual';
SELECT pg_temp.ok('a price rise does not reach them', private.member_price(nikos, 'trades', 'annual', NULL) = 84) FROM me;
SELECT pg_temp.ok('it does reach somebody without a place', private.member_price(eleni, 'trades', 'annual', NULL) = 120) FROM me;
SELECT pg_temp.ok('who chose before the rise pays what they saw', pg_temp.owes(eleni) = 84 ) FROM me;
UPDATE subscription_prices SET total = 60 WHERE tier = 'trades' AND billing_plan = 'annual';
SELECT pg_temp.ok('a lower price reaches everybody', private.member_price(nikos, 'trades', 'annual', NULL) = 60 AND pg_temp.owes(eleni) = 60) FROM me;
UPDATE subscription_prices SET total = 120 WHERE tier = 'trades' AND billing_plan = 'annual';
SAVEPOINT refund;
  UPDATE subscriptions SET payment_status = 'refunded' WHERE professional_id = (SELECT nikos FROM me);
  SELECT coalesce((SELECT count(*) = 0 FROM private.member_terms WHERE locked_day IS NOT NULL), false) AS r1 \gset
ROLLBACK TO refund;
SELECT pg_temp.ok('a refund of the only payment gives the place back', :'r1');
-- Money given back takes the months back (nikos: 175 free days left, then a paid year)
SAVEPOINT back;
  UPDATE subscriptions SET payment_status = 'failed' WHERE professional_id = (SELECT nikos FROM me);
  SELECT coalesce(pg_temp.covered(nikos) BETWEEN 173 AND 177, false) AS b1 FROM me \gset
  UPDATE subscriptions SET payment_status = 'pending' WHERE professional_id = (SELECT nikos FROM me);
  SELECT coalesce(pg_temp.covered(nikos) BETWEEN 173 AND 177, false) AS b2 FROM me \gset
  SELECT pg_temp.pay(nikos) FROM me;
  SELECT coalesce(pg_temp.covered(nikos) BETWEEN 538 AND 542, false) AS b3 FROM me \gset
  -- Near the end they open a renewal without paying it; then the year is refunded
  SELECT pg_temp.ago(nikos, 520) FROM me;
  SELECT pg_temp.as_('nikos.ydravlikos@trustia.test');
  SELECT choose_subscription_plan('annual', (SELECT total FROM my_subscription_prices() WHERE tier = 'trades' AND billing_plan = 'annual'));
  SELECT pg_temp.as_(NULL);
  SAVEPOINT paid;
    UPDATE subscriptions SET payment_status = 'refunded' WHERE professional_id = (SELECT nikos FROM me) AND payment_status = 'verified';
    SELECT coalesce(pg_temp.covered(nikos) < -300 AND nikos IN (SELECT expired_professional_ids()), false) AS b4 FROM me \gset
  ROLLBACK TO paid;
  SELECT pg_temp.pay(nikos) FROM me;
  UPDATE subscriptions SET payment_status = 'refunded' WHERE id = (SELECT id FROM subscriptions, me WHERE professional_id = nikos ORDER BY created_at LIMIT 1);
  SELECT coalesce(pg_temp.covered(nikos) BETWEEN 364 AND 367, false) AS b5 FROM me \gset
ROLLBACK TO back;
SELECT pg_temp.ok('a payment taken back takes its year back', :'b1');
SELECT pg_temp.ok('choosing a plan again does not return it', :'b2');
SELECT pg_temp.ok('paying again does, once', :'b3');
SELECT pg_temp.ok('nor does an unpaid renewal; the profile is hidden', :'b4');
SELECT pg_temp.ok('the next paid year moves forward, in full', :'b5');
SAVEPOINT places;
  UPDATE platform_settings SET value = '1' WHERE key = 'locked_price_places';
  SELECT pg_temp.pay(eleni) FROM me;
  SELECT coalesce(NOT EXISTS (SELECT 1 FROM private.member_terms, me WHERE professional_id = eleni), false) AS r2 \gset
ROLLBACK TO places;
SELECT pg_temp.ok('no place when all are taken', :'r2');

-- ── Deals ──
SELECT pg_temp.as_('admin.kopias@trustia.test');
SELECT pg_temp.ok('a reason is needed', pg_temp.try(format('SELECT staff_give_deal(%L, null, 12, '' '', null)', eleni)) = 'bad_reason') FROM me;
SELECT pg_temp.ok('0%, 100% and -5% are refused', (SELECT bool_and(pg_temp.try(format('SELECT staff_give_deal(%L, %s, 12, ''test'', null)', eleni, x)) = 'bad_deal') FROM unnest(ARRAY[0, 100, -5]) x)) FROM me;
SELECT staff_give_deal(eleni, NULL, 12, 'Έφερε δουλειά', NULL) FROM me;
SELECT pg_temp.ok('a free year counts after the free start', pg_temp.covered(eleni) BETWEEN 543 AND 547) FROM me;
SELECT pg_temp.ok('nothing to pay while it is free', pg_temp.owes(eleni) = 0) FROM me;
SELECT pg_temp.ok('a free place cannot be marked as paid', pg_temp.pay(eleni) = 'nothing_to_pay') FROM me;
SELECT pg_temp.ok('the member is told once', pg_temp.told(eleni, 'deal_given') = 1) FROM me;
SELECT pg_temp.ok('a second press does not give a second deal', pg_temp.try(format('SELECT staff_give_deal(%L, null, 12, ''test'', null)', eleni)) = 'changed_meanwhile') FROM me;
SELECT pg_temp.ok('the reason is in the history', EXISTS (SELECT 1 FROM audit_log, me WHERE action = 'deal.give' AND target_id = eleni AND details #>> '{after,note}' = 'Έφερε δουλειά' AND user_id = auth.uid()));
SELECT pg_temp.as_('eleni.ilektrologos@trustia.test');
SELECT pg_temp.ok('the member never sees the reason', my_membership()::text NOT LIKE '%δουλειά%' AND NOT EXISTS (SELECT 1 FROM notifications WHERE body LIKE '%δουλειά%' OR title LIKE '%δουλειά%'));
SELECT pg_temp.ok('the member sees that it is free', (my_membership() ->> 'free')::boolean AND (my_membership() ->> 'nothingToPay')::boolean);
SELECT pg_temp.ok('and has nothing to choose', pg_temp.try('SELECT choose_subscription_plan(''annual'', 0)') = 'nothing_to_pay');
SELECT pg_temp.as_('admin.kopias@trustia.test');
SELECT staff_give_deal(eleni, 25, NULL, 'Χωρίς τέλος', (SELECT id FROM private.member_deals WHERE professional_id = eleni AND ended_at IS NULL)) FROM me;
SELECT pg_temp.ok('a new deal replaces the old one', (SELECT count(*) = 1 FROM private.member_deals, me WHERE professional_id = eleni AND ended_at IS NULL));
SELECT pg_temp.ok('25% off the price they saw', pg_temp.owes(eleni) = 63) FROM me;
SELECT pg_temp.pay(eleni) FROM me;
SELECT pg_temp.ok('who pays with a discount takes a place too', EXISTS (SELECT 1 FROM private.member_terms, me WHERE professional_id = eleni AND locked_day IS NOT NULL));
SELECT pg_temp.ok('discount and locked price apply together', private.member_price(eleni, 'trades', 'annual', NULL) = 63) FROM me;
SAVEPOINT year;
  -- one year of 25% means one yearly payment, not two
  SELECT staff_give_deal(eleni, 25, 12, 'Ένας χρόνος', (SELECT id FROM private.member_deals WHERE professional_id = eleni AND ended_at IS NULL)) FROM me;
  SELECT pg_temp.ago(eleni, 520) FROM me;
  SELECT coalesce(private.member_price(eleni, 'trades', 'annual', NULL) = 63, false) AS r3 FROM me \gset
  SELECT pg_temp.as_('eleni.ilektrologos@trustia.test');
  SELECT choose_subscription_plan('annual', 63);
  SELECT pg_temp.pay(eleni) FROM me;
  SELECT pg_temp.ago(eleni, 365) FROM me;
  SELECT coalesce(private.member_price(eleni, 'trades', 'annual', NULL) = 84, false) AS r4 FROM me \gset
ROLLBACK TO year;
SELECT pg_temp.ok('one year off covers the next yearly payment', :'r3');
SELECT pg_temp.ok('and not the one after it', :'r4');

-- ── Late ──
SELECT pg_temp.as_(NULL);
SELECT pg_temp.ago(eleni, pg_temp.covered(eleni) + 6) FROM me;   -- ended six days ago
SELECT private.run_member_clock();
SELECT pg_temp.ok('six days late: same price, still visible', private.member_price(eleni, 'trades', 'annual', NULL) = 63 AND eleni NOT IN (SELECT expired_professional_ids())) FROM me;
SELECT pg_temp.ok('six days late: nothing paused', NOT EXISTS (SELECT 1 FROM private.member_terms, me WHERE professional_id = eleni AND paused_at IS NOT NULL));
SELECT pg_temp.ago(eleni, 4) FROM me;   -- ten days
SELECT private.pause_if_late(eleni), private.pause_if_late(eleni), private.pause_if_late(eleni) FROM me;
SELECT pg_temp.ok('ten days late: today''s price, out of the search', private.member_price(eleni, 'trades', 'annual', NULL) = 120 AND eleni IN (SELECT expired_professional_ids())) FROM me;
SELECT pg_temp.ok('paused, but nothing is lost', (SELECT locked_day IS NOT NULL AND paused_at IS NOT NULL FROM private.member_terms, me WHERE professional_id = eleni) AND EXISTS (SELECT 1 FROM private.member_deals, me WHERE professional_id = eleni AND ended_at IS NULL));
SELECT pg_temp.ok('told once, not three times', pg_temp.told(eleni, 'price_paused') = 1) FROM me;
SELECT pg_temp.ok('whoever decides is told', (SELECT count(*) = 1 FROM notifications n JOIN auth.users u ON u.id = n.user_id WHERE u.email LIKE 'admin.%' AND n.kind = 'deal_decision'));
SELECT pg_temp.as_('eleni.ilektrologos@trustia.test');
SELECT ask_to_keep_price();
SELECT pg_temp.ok('one press asks, and only once', pg_temp.try('SELECT ask_to_keep_price()') = 'nothing_to_ask' AND (my_membership() ->> 'asked')::boolean);
SAVEPOINT lawful;
  SELECT choose_subscription_plan('annual', 120);
  SELECT pg_temp.pay(eleni) FROM me;
  SELECT coalesce((SELECT paused_at IS NOT NULL FROM private.member_terms, me WHERE professional_id = eleni), false) AS r5 \gset
  SELECT pg_temp.as_('admin.kopias@trustia.test');
  SELECT staff_decide_late(eleni, true, 'Ευγενική, το ξέχασε') FROM me;
  SELECT coalesce(private.member_price(eleni, 'trades', 'annual', NULL) = 63, false) AS r6 FROM me \gset
ROLLBACK TO lawful;
SELECT pg_temp.ok('paying today''s price does not end the pause', :'r5');
SELECT pg_temp.ok('kept after paying: their price from the next payment', :'r6');
SELECT pg_temp.as_('admin.kopias@trustia.test');
SELECT staff_decide_late(eleni, false, 'Όχι τώρα') FROM me;
SELECT pg_temp.ok('"not this time" answers who asked', pg_temp.told(eleni, 'price_let_go') = 1) FROM me;
SELECT staff_decide_late(eleni, true, 'Το ξανασκέφτηκα') FROM me;
SELECT pg_temp.ok('kept: same price and visible again', private.member_price(eleni, 'trades', 'annual', NULL) = 63 AND eleni NOT IN (SELECT expired_professional_ids())) FROM me;
SELECT staff_decide_late(eleni, false, 'Λάθος πρόσωπο') FROM me;
SELECT pg_temp.ok('and this can be undone', private.member_price(eleni, 'trades', 'annual', NULL) = 120) FROM me;
SELECT pg_temp.ago(eleni, 365) FROM me;
SELECT staff_decide_late(eleni, true, 'Γύρισε μετά από έναν χρόνο') FROM me;
SELECT pg_temp.ok('a year later a person can still give it back', private.member_price(eleni, 'trades', 'annual', NULL) = 63) FROM me;
SELECT pg_temp.as_('eleni.ilektrologos@trustia.test');
SELECT choose_subscription_plan('annual', 63);
SELECT pg_temp.pay(eleni) FROM me;
SELECT pg_temp.ok('the new period starts on the day they pay', pg_temp.covered(eleni) BETWEEN 364 AND 367) FROM me;
SELECT pg_temp.as_('admin.kopias@trustia.test');
SELECT pg_temp.ok('no undo after they renewed', pg_temp.try(format('SELECT staff_decide_late(%L, false, ''αργά'')', eleni)) = 'changed_meanwhile') FROM me;

-- ── A free place that ends ──
SELECT staff_give_deal(eleni, NULL, NULL, 'Για πάντα', (SELECT id FROM private.member_deals WHERE professional_id = eleni AND ended_at IS NULL)) FROM me;
SELECT pg_temp.ok('no end: never expires', private.covered_until(eleni) = 'infinity' AND (staff_member(eleni) ->> 'noEnd')::boolean) FROM me;
SELECT pg_temp.ago(eleni, 1000) FROM me;
SELECT pg_temp.ok('no end: still visible after three years', eleni NOT IN (SELECT expired_professional_ids())) FROM me;
SELECT staff_stop_deal(eleni, 'Σταμάτησε', (SELECT id FROM private.member_deals WHERE professional_id = eleni AND ended_at IS NULL)) FROM me;
SELECT pg_temp.ok('stopped: 30 days to choose', pg_temp.covered(eleni) = 30 AND private.member_price(eleni, 'trades', 'annual', NULL) = 84) FROM me;
SELECT pg_temp.as_(NULL);
DELETE FROM notifications;
SELECT private.run_member_clock(), private.run_member_clock();
SELECT pg_temp.ok('reminded once per date (9:00 to 21:00)', pg_temp.told(eleni, 'period_ends') = (extract(hour FROM now() AT TIME ZONE 'Europe/Athens') BETWEEN 9 AND 20)::int) FROM me;

-- ── Trying to cheat ──
SELECT pg_temp.as_('eleni.ilektrologos@trustia.test');
SET LOCAL ROLE authenticated;
SELECT pg_temp.ok('a member cannot give a deal', pg_temp.try(format('SELECT public.staff_give_deal(%L, null, null, ''εγώ'', null)', current_setting('t.eleni'))) = 'not_allowed');
SELECT pg_temp.ok('nor decide about a delay', pg_temp.try(format('SELECT public.staff_decide_late(%L, true, ''εγώ'')', current_setting('t.eleni'))) = 'not_allowed');
SELECT pg_temp.ok('nor read what staff see', (SELECT bool_and(pg_temp.try(q) = 'not_allowed') FROM unnest(ARRAY[format('SELECT public.staff_member(%L)', current_setting('t.eleni')), 'SELECT public.staff_deals()', 'SELECT public.staff_find_member(''ελ'')']) q));
SELECT pg_temp.ok('nor touch the tables', (SELECT bool_and(pg_temp.try(q) LIKE 'permission denied%') FROM unnest(ARRAY['SELECT * FROM private.member_deals', 'UPDATE private.member_terms SET paused_at = null', 'INSERT INTO private.member_deals (professional_id, kind, reason) SELECT gen_random_uuid(), ''free'', ''x''', 'DELETE FROM private.member_steps']) q));
SELECT pg_temp.ok('nor call the inner functions', (SELECT bool_and(pg_temp.try(q) LIKE 'permission denied%') FROM unnest(ARRAY[
  format('SELECT private.reprice(%L)', current_setting('t.eleni')), format('SELECT private.end_deal(%L)', current_setting('t.eleni')), 'SELECT private.run_member_clock()',
  format('SELECT private.covered_until(%L)', current_setting('t.eleni')), format('SELECT private.tell_deciders(%L, ''a'', ''b'')', current_setting('t.eleni')),
  format('SELECT public.add_subscription(%L, ''annual'', 1, now(), now(), false)', current_setting('t.eleni')), format('SELECT public.start_free_trial(%L, ''annual'', 84)', current_setting('t.eleni'))]) q));
SELECT pg_temp.ok('nor name their own price', pg_temp.try('SELECT public.choose_subscription_plan(''annual'', 1)') = 'price_changed');
DO $$ BEGIN UPDATE public.subscriptions SET total_amount = 1, payment_status = 'verified'; EXCEPTION WHEN OTHERS THEN NULL; END $$;
RESET ROLE;
SELECT pg_temp.ok('nor write on their subscription', NOT EXISTS (SELECT 1 FROM subscriptions WHERE total_amount = 1));
SET LOCAL ROLE anon;
SELECT pg_temp.ok('a visitor can call none of it', (SELECT bool_and(pg_temp.try(q) LIKE 'permission denied%') FROM unnest(ARRAY['SELECT public.my_membership()', 'SELECT public.ask_to_keep_price()', 'SELECT public.staff_deals()', 'SELECT public.staff_find_member(''ελ'')',
  format('SELECT public.staff_member(%L)', current_setting('t.eleni')), format('SELECT public.staff_give_deal(%L, null, null, ''εγώ'', null)', current_setting('t.eleni'))]) q));
RESET ROLE;
-- A Global admin who is also a professional
INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM auth.users u, roles r WHERE u.email LIKE 'eleni.%' AND r.is_system;
SELECT pg_temp.ok('not even a Global admin for their own profile', pg_temp.try(format('SELECT staff_give_deal(%L, null, null, ''εγώ'', null)', eleni)) = 'own_profile') FROM me;
DELETE FROM user_roles WHERE user_id = (SELECT id FROM auth.users WHERE email LIKE 'eleni.%');
-- A helper: small delays only
INSERT INTO roles (name) VALUES ('Βοηθοί δοκιμής');
INSERT INTO role_permissions (role_id, permission) SELECT id, 'deals.forgive' FROM roles WHERE name = 'Βοηθοί δοκιμής';
INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM auth.users u, roles r WHERE u.email LIKE 'petros.%' AND r.name = 'Βοηθοί δοκιμής';
SELECT pg_temp.ago(nikos, pg_temp.covered(nikos) + 20) FROM me;
SELECT private.pause_if_late(nikos) FROM me;
SELECT pg_temp.as_('petros.pelatis@trustia.test');
SELECT pg_temp.ok('a helper cannot give a deal', pg_temp.try(format('SELECT staff_give_deal(%L, 10, 12, ''test'', null)', nikos)) = 'not_allowed') FROM me;
SAVEPOINT small;
  SELECT coalesce(pg_temp.try(format('SELECT staff_decide_late(%L, true, ''το ξέχασε'')', nikos)) = 'fine', false) AS r7 FROM me \gset
ROLLBACK TO small;
SELECT pg_temp.ok('a helper forgives 20 days', :'r7');
SELECT pg_temp.ago(nikos, 20) FROM me;
SELECT pg_temp.ok('but not 40', pg_temp.try(format('SELECT staff_decide_late(%L, true, ''το ξέχασε'')', nikos)) = 'too_late_for_helper') FROM me;
-- A deleted account (nikos is late here, so the staff was told with the name)
SAVEPOINT gone;
  SELECT pg_temp.as_('admin.kopias@trustia.test');
  SELECT staff_give_deal(nikos, 10, 12, 'Κάτι προσωπικό', NULL) FROM me;
  SELECT coalesce((SELECT count(*) > 0 FROM audit_log, me WHERE target_type = 'deal' AND target_id = nikos AND details::text LIKE '%προσωπικό%')
    AND (SELECT count(*) > 0 FROM notifications, me WHERE kind = 'deal_decision' AND link LIKE '%' || nikos), false) AS g1 \gset
  UPDATE professionals SET deleted_at = now() WHERE id = (SELECT nikos FROM me);
  SELECT coalesce(NOT EXISTS (SELECT 1 FROM audit_log, me WHERE target_type = 'deal' AND target_id = nikos AND (details ? 'label' OR details::text LIKE '%προσωπικό%'))
    AND EXISTS (SELECT 1 FROM audit_log, me WHERE target_type = 'deal' AND target_id = nikos)
    AND NOT EXISTS (SELECT 1 FROM private.member_deals, me WHERE professional_id = nikos)
    AND NOT EXISTS (SELECT 1 FROM notifications, me WHERE kind = 'deal_decision' AND link LIKE '%' || nikos), false) AS g2 \gset
ROLLBACK TO gone;
SELECT pg_temp.ok('a deleted account leaves no name and no reason with the staff', :'g1'::boolean AND :'g2'::boolean);
SELECT pg_temp.as_('petros.pelatis@trustia.test');
-- People brought: only real ones, by their own link
INSERT INTO referrals (referrer_id, referred_id, referral_code) SELECT nikos, anna, 'T1' FROM me UNION ALL SELECT nikos, (SELECT id FROM professionals WHERE user_id IS NULL LIMIT 1), 'T2' FROM me;
SELECT pg_temp.ok('made-up profiles are not "people brought"', (SELECT people = 1 FROM private.brought_by(nikos))) FROM me;
SELECT pg_temp.ok('found without accents and capitals', (SELECT count(*) >= 1 FROM staff_find_member('ΥΔΡΑΥΛΙΚΟΣ νικος'))
  AND (SELECT count(*) = 0 FROM staff_find_member('%')));
\o
SELECT CASE WHEN ok THEN '✓ ' ELSE '✗ ' END || rule FROM results ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' of ' || count(*) FROM results;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM results WHERE NOT ok) THEN RAISE EXCEPTION 'some rules failed'; END IF; END $$;
ROLLBACK;
