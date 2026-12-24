-- =============================================================
-- tests/db/reviews_and_qr.sql
-- =============================================================
-- 69 checks of invitations, reviews and public answers (migration 036, as 140 and 141 changed it).
-- ONLY on a local copy of the database, never on the live one. It needs
-- the schema (all migrations), not the data, and rolls everything back:
--
--   psql -d <local copy> -At -f tests/db/reviews_and_qr.sql
--
-- Prints every check that failed, then "N of N passed".
\set ON_ERROR_STOP on
\set QUIET on
begin;
-- An empty start. A copy with made-up people may be used too: everything comes back at the end.
do $$ begin
  if exists (select 1 from auth.users where email !~ '(\.(test|invalid)|@example\.com)$') then raise exception 'Real accounts here: this is not a copy'; end if;
end $$;
set local client_min_messages = error;
set local session_replication_role = replica;
truncate auth.users, public.professionals, public.customers, public.bookings, public.reviews, public.notifications, public.reports cascade;
set local session_replication_role = origin;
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

insert into categories(id,name_el,name_en,tier) values('plumber','Υδραυλικός','Plumber','free') on conflict do nothing;
create temp table who as select gen_random_uuid() c1, gen_random_uuid() c2, gen_random_uuid() c3, gen_random_uuid() pu, gen_random_uuid() pu2;
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) select x,x||'@example.invalid','{}','{}' from who, unnest(array[c1,c2,c3,pu,pu2]) x;
insert into customers(user_id,display_name) select x,'Μαρία Π.' from who, unnest(array[c1,c2,c3,pu]) x where not exists(select 1 from customers where user_id=x);
insert into professionals(user_id,first_name,last_name,phone,email,category_id,tier,city,status,profile_complete,booking_mode,slug,booking_enabled)
 select u,n,'Δοκιμή','2100000000',n||'@example.invalid','plumber','free','Αθήνα','active',true,'date','r-'||n,true
 from who, lateral (values (pu,'nikos'),(pu2,'anna')) v(u,n);
update professionals set status='active',profile_complete=true where user_id in (select unnest(array[pu,pu2]) from who);

-- an invitation and a review, as a browser would write them
create function pg_temp.invite(nm text, who uuid, pro uuid, code text, note text, want text) returns void language sql as $$
 select pg_temp.try(nm,who,format('insert into review_invitations(professional_id,code,note,max_uses,used_count,expires_at) values(%L,%L,%L,50,-5,''2099-01-01'')',pro,code,note),want) $$;
create function pg_temp.review(nm text, who uuid, pro uuid, code text, want text) returns void language sql as $$
 select pg_temp.try(nm,who,format('insert into reviews(professional_id,customer_id,invitation_id,rating,text,type,weight,status) select %L,c.id,(select id from review_invitations where false),1,''Κακό'',''verified'',9,''active'' from customers c where user_id=%L',pro,who),want) where code is null
 union all
 select pg_temp.try(nm,who,format('insert into reviews(professional_id,customer_id,invitation_id,rating,text,type,weight,status) select %L,c.id,(select id from open_invitation(%L)),5,''Καλό'',''verified'',9,''active'' from customers c where user_id=%L',pro,code,who),want) where code is not null $$;

do $$ declare w record; p uuid; p2 uuid; i uuid; r uuid; r2 uuid; begin
 select * into w from who; select id into p from professionals where user_id=w.pu; select id into p2 from professionals where user_id=w.pu2;

 -- Invitations: the terms come from the database
 perform pg_temp.invite('invite made',w.pu,p,'aaaaaaaaaaaa','Μαρία, βρύση','1');
 select id into i from review_invitations where code='aaaaaaaaaaaa';
 perform pg_temp.eq('one use, 30 days',(select max_uses||' '||used_count||' '||(expires_at-created_at)::text from review_invitations where id=i),'1 0 30 days');
 perform pg_temp.invite('for another professional: no',w.pu2,p,'bbbbbbbbbbbb',null,'ERR 42501');
 perform pg_temp.invite('visitor: no',null,p,'cccccccccccc',null,'ERR 42501');
 perform pg_temp.invite('code that can be guessed: no',w.pu,p,'abc',null,'bad_code');
 perform pg_temp.invite('long note: no',w.pu,p,'dddddddddddd',repeat('α',81),'too_long');
 perform pg_temp.try('cannot reopen',w.pu,format('update review_invitations set max_uses=99 where id=%L',i),'ERR 42501');
 perform pg_temp.try('cannot delete',w.pu,format('delete from review_invitations where id=%L',i),'ERR 42501');
 perform pg_temp.try('stranger does not see the note',w.c1,'select count(*) from review_invitations where note is not null','0');

 -- Reviews by invitation
 perform pg_temp.review('own invitation: no',w.pu,p,'aaaaaaaaaaaa','ERR 42501');
 perform pg_temp.review('a link alone proves nothing',w.c1,p,'aaaaaaaaaaaa','need_contact');
 insert into person_events(user_id,type,professional_id) select x,'phone_revealed',q from unnest(array[w.c1,w.c2]) x, unnest(array[p,p2]) q;
 perform pg_temp.review('first customer',w.c1,p,'aaaaaaaaaaaa','1');
 select rv.id into r from reviews rv join customers c on c.id=rv.customer_id where c.user_id=w.c1;
 perform pg_temp.eq('says that they saw the number, never verified',(select type||' '||weight::numeric(3,1) from reviews where id=r),'phone 1.0');
 perform pg_temp.review('second customer, same link',w.c2,p,'aaaaaaaaaaaa','1');
 perform pg_temp.eq('the second one too',(select type from reviews rv join customers c on c.id=rv.customer_id where c.user_id=w.c2),'phone');
 perform pg_temp.eq('the link only leads to the page',(select used_count::text from review_invitations where id=i),'0');
 perform pg_temp.review('second review of the same customer: no',w.c1,p,null,'review_too_soon');
 perform pg_temp.try('and stays open',null,'select count(*) from open_invitation(''aaaaaaaaaaaa'')','1');
 perform pg_temp.invite('another',w.pu,p,'eeeeeeeeeeee',null,'1');
 perform pg_temp.try('others cannot cancel it',w.pu2,format('select cancel_invitation(id) from review_invitations where code=%L','eeeeeeeeeeee'),null);
 perform pg_temp.try('still open',null,'select count(*) from open_invitation(''eeeeeeeeeeee'')','1');
 perform pg_temp.try('cancelled by its owner',w.pu,format('select cancel_invitation(id) from review_invitations where code=%L','eeeeeeeeeeee'),null);
 perform pg_temp.try('now closed',null,'select count(*) from open_invitation(''eeeeeeeeeeee'')','0');
 for n in 1..28 loop perform pg_temp.invite('up to 30 a month: '||n,w.pu,p,'ffffffffff'||lpad(n::text,2,'0'),null,'1'); end loop;
 perform pg_temp.invite('the 31st: no',w.pu,p,'gggggggggggg',null,'invite_limit');

 -- What the professional cannot do to a review
 perform pg_temp.try('hide',w.pu,format('update reviews set status=''removed'' where id=%L',r),'0');
 perform pg_temp.try('delete',w.pu,format('delete from reviews where id=%L',r),'0');

 -- The public answer
 perform pg_temp.try('answer',w.pu,format('select reply_to_review(%L,%L)',r,E'  Ευχαριστώ!\n '),'');
 perform pg_temp.try('everybody reads it',null,format('select text from review_replies where review_id=%L',r),'Ευχαριστώ!');
 perform pg_temp.try('another professional: no',w.pu2,format('select reply_to_review(%L,''x'')',r),'not_yours');
 perform pg_temp.try('the customer: no',w.c1,format('select reply_to_review(%L,''x'')',r),'not_yours');
 perform pg_temp.try('visitor: no',null,format('select reply_to_review(%L,''x'')',r),'ERR 42501');
 perform pg_temp.try('writing past the function: no',w.pu,format('insert into review_replies(review_id,text) values(%L,''x'')',r),'ERR 42501');
 perform pg_temp.try('too long: no',w.pu,format('select reply_to_review(%L,%L)',r,repeat('α',1001)),'too_long');
 perform pg_temp.try('change it',w.pu,format('select reply_to_review(%L,''Να είσαι καλά'')',r),'');
 perform pg_temp.eq('customer told once',(select count(*)::text from notifications where user_id=w.c1 and kind='review_reply'),'1');
 perform pg_temp.eq('lands on the review',(select link from notifications where user_id=w.c1 and kind='review_reply'),'/professional/'||(select slug from professionals where id=p)||'#review-'||r);
 perform pg_temp.eq('professional told of each review',(select count(*)::text from notifications where user_id=w.pu and kind='new_review'),'2');
 perform pg_temp.try('remove it',w.pu,format('select reply_to_review(%L,''  '')',r),'');
 perform pg_temp.eq('gone',(select count(*)::text from review_replies where review_id=r),'0');
 perform pg_temp.try('answer again',w.pu,format('select reply_to_review(%L,''Γεια'')',r),'');
 update reviews set status='removed' where id=r;
 perform pg_temp.try('hidden with a removed review',null,format('select count(*) from review_replies where review_id=%L',r),'0');
end $$;
select 'FAIL '||name||': got '||coalesce(got,'null')||', want '||coalesce(want,'null') from res where got is distinct from want order by n;
select count(*) filter (where got is not distinct from want)||' of '||count(*)||' passed' from res;
rollback;
