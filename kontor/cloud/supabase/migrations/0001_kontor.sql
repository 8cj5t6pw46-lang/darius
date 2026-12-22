-- Kontor (Kaufversion): Konten, Tarife, Daten, Online-Buchung, Kora-Kontingent.
-- Grundsatz: Jeder Kunde sieht und ändert nur seine eigenen Zeilen (Row Level Security).
-- Tarif, Kontingent und Zahlungsdaten schreibt nur der Server (service_role).

create table public.plans (
  id            text primary key,
  name          text not null,
  price_cents   int  not null,
  kora_limit    int  not null,           -- Kora-Fragen pro Monat
  kora_cost_cap int  not null,           -- Sicherheitsgrenze: KI-Kosten pro Monat in US-Cent
  stripe_price  text,                    -- price_… aus Stripe
  sort          int  not null default 0,
  active        boolean not null default true
);
insert into public.plans(id,name,price_cents,kora_limit,kora_cost_cap,sort,active) values
  ('trial','Testphase',0,40,300,0,false),
  ('basis','Basis',1500,20,200,1,true),
  ('pro','Pro',2900,200,1200,2,true);

create table public.accounts (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  plan               text not null default 'trial' references public.plans(id),
  status             text not null default 'trialing' check (status in ('trialing','active','past_due','canceled')),
  access_until       timestamptz not null default now() + interval '14 days',
  cancel_at_end      boolean not null default false,
  stripe_customer_id text unique,
  stripe_sub_id      text unique,
  stripe_event_at    bigint not null default 0,
  created_at         timestamptz not null default now()
);

create table public.docs (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null check (id ~ '^[a-zA-Z0-9_]{1,80}$'),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id,id),
  constraint docs_size check (octet_length(data::text) <= 400000)
);

create table public.pub (
  biz_id     text primary key check (biz_id ~ '^[a-z0-9]{4,40}$'),
  user_id    uuid not null references auth.users(id) on delete cascade,
  data       jsonb not null check (octet_length(data::text) <= 400000),
  updated_at timestamptz not null default now()
);
create index pub_user on public.pub(user_id);

create table public.bookings (
  id         text primary key check (id ~ '^[A-Za-z0-9_-]{4,40}$'),
  biz_id     text not null references public.pub(biz_id) on delete cascade,
  token      text not null,              -- geheimes Kennzeichen im Browser des Endkunden
  data       jsonb not null,
  answer     jsonb,
  created_at timestamptz not null default now()
);
create index bookings_biz on public.bookings(biz_id,created_at desc);
create index bookings_token on public.bookings(token);

create table public.kora_usage (
  user_id     uuid not null references auth.users(id) on delete cascade,
  month       date not null,
  calls       int not null default 0,
  cost_micros bigint not null default 0,  -- Millionstel US-Dollar
  primary key (user_id,month)
);

-- ---------- Neues Konto: Testphase ----------
create function public.on_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.accounts(user_id) values (new.id) on conflict do nothing; return new; end $$;
create trigger kontor_new_user after insert on auth.users for each row execute function public.on_new_user();

-- ---------- Zugriff ----------
create function public.has_access() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.accounts a where a.user_id=(select auth.uid()) and a.access_until>now()) $$;

create function public.docs_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('docs:'||new.user_id::text,0));
  if not exists(select 1 from public.docs d where d.user_id=new.user_id and d.id=new.id)
     and (select count(*) from public.docs d where d.user_id=new.user_id)>=600 then
    raise exception 'quota_exceeded' using errcode='P0001';
  end if;
  return new;
end $$;
create trigger docs_limit before insert on public.docs for each row execute function public.docs_limit();

create function public.pub_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('pub:'||new.user_id::text,0));
  if not exists(select 1 from public.pub p where p.biz_id=new.biz_id)
     and (select count(*) from public.pub p where p.user_id=new.user_id)>=20 then
    raise exception 'quota_exceeded' using errcode='P0001';
  end if;
  return new;
end $$;
create trigger pub_limit before insert on public.pub for each row execute function public.pub_limit();

alter table public.plans      enable row level security;
alter table public.accounts   enable row level security;
alter table public.docs       enable row level security;
alter table public.pub        enable row level security;
alter table public.bookings   enable row level security;
alter table public.kora_usage enable row level security;

revoke all on public.plans,public.accounts,public.docs,public.pub,public.bookings,public.kora_usage from anon,authenticated;
grant select on public.plans to anon,authenticated;
grant select on public.accounts,public.kora_usage to authenticated;
grant select,insert,update,delete on public.docs,public.pub to authenticated;
grant select on public.bookings to authenticated;
grant update(answer) on public.bookings to authenticated;
grant all on public.plans,public.accounts,public.docs,public.pub,public.bookings,public.kora_usage to service_role;

create policy plans_read    on public.plans      for select using (true);
create policy accounts_read on public.accounts   for select to authenticated using (user_id=(select auth.uid()));
create policy usage_read    on public.kora_usage for select to authenticated using (user_id=(select auth.uid()));
-- Lesen und Löschen geht auch ohne aktives Abo: Die Daten gehören dem Kunden.
create policy docs_read   on public.docs for select to authenticated using (user_id=(select auth.uid()));
create policy docs_insert on public.docs for insert to authenticated with check (user_id=(select auth.uid()) and (select public.has_access()));
create policy docs_update on public.docs for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()) and (select public.has_access()));
create policy docs_delete on public.docs for delete to authenticated using (user_id=(select auth.uid()));
create policy pub_read    on public.pub for select to authenticated using (user_id=(select auth.uid()));
create policy pub_insert  on public.pub for insert to authenticated with check (user_id=(select auth.uid()) and (select public.has_access()));
create policy pub_update  on public.pub for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()) and (select public.has_access()));
create policy pub_delete  on public.pub for delete to authenticated using (user_id=(select auth.uid()));
create policy book_read   on public.bookings for select to authenticated using (exists(select 1 from public.pub p where p.biz_id=bookings.biz_id and p.user_id=(select auth.uid())));
create policy book_answer on public.bookings for update to authenticated using (exists(select 1 from public.pub p where p.biz_id=bookings.biz_id and p.user_id=(select auth.uid())))
  with check (exists(select 1 from public.pub p where p.biz_id=bookings.biz_id and p.user_id=(select auth.uid())));

-- ---------- Online-Buchung für Endkunden ohne Konto ----------
-- Endkunden lesen die Tabellen nie direkt, nur über diese Funktionen.
create function public.book_page(p_biz text) returns jsonb language sql stable security definer set search_path='' as $$
  select p.data from public.pub p join public.accounts a on a.user_id=p.user_id
  where p.biz_id=p_biz and a.access_until>now() and coalesce((p.data->>'off')::boolean,false)=false $$;

create function public.book_mine(p_token text) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('item',b.data,'answer',b.answer) order by b.created_at),'[]'::jsonb)
  from (select * from public.bookings where token=p_token and length(p_token)>=32 order by created_at desc limit 30) b $$;

create function public.book_send(p_token text,p_item jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v_id text:=p_item->>'id'; v_biz text:=p_item->>'biz'; v_old public.bookings;
begin
  if p_token is null or length(p_token) not between 32 and 100 or jsonb_typeof(p_item)<>'object' or octet_length(p_item::text)>4000
     or v_id is null or v_biz is null or coalesce(p_item->>'date','') !~ '^\d{4}-\d\d-\d\d$' or coalesce(p_item->>'time','') !~ '^\d\d:\d\d$'
  then raise exception 'invalid_argument' using errcode='P0001'; end if;
  select * into v_old from public.bookings where id=v_id;
  if found then
    -- eigene Anfrage: nur stornieren ist erlaubt
    if v_old.token<>p_token then raise exception 'invalid_argument' using errcode='P0001'; end if;
    if p_item->>'status'='storno' then update public.bookings set data=data||'{"status":"storno"}'::jsonb where id=v_id; end if;
    return;
  end if;
  if p_item->>'status'='storno' then return; end if;
  if public.book_page(v_biz) is null then raise exception 'not_found' using errcode='P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('book:'||v_biz,0));
  if (select count(*) from public.bookings where token=p_token and biz_id=v_biz and answer is null and coalesce(data->>'status','neu')<>'storno')>=3
     or (select count(*) from public.bookings where biz_id=v_biz and created_at>now()-interval '1 day')>=60
  then raise exception 'rate_limited' using errcode='P0001'; end if;
  -- alte Anfragen enthalten Namen und Telefonnummern: nach 120 Tagen weg, wenn der Termin vorbei ist
  delete from public.bookings where biz_id=v_biz and created_at<now()-interval '120 days' and data->>'date'<to_char(now(),'YYYY-MM-DD');
  insert into public.bookings(id,biz_id,token,data) values (v_id,v_biz,p_token,p_item||'{"status":"neu"}'::jsonb);
end $$;

-- ---------- Kora: Kontingent (nur Server) ----------
create function public.kora_take(p_user uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.accounts; p public.plans; u public.kora_usage; m date:=date_trunc('month',now() at time zone 'Europe/Berlin')::date;
begin
  select * into a from public.accounts where user_id=p_user;
  if not found or a.access_until<=now() then return jsonb_build_object('ok',false,'code','plan_required'); end if;
  select * into p from public.plans where id=a.plan;
  insert into public.kora_usage(user_id,month) values (p_user,m) on conflict do nothing;
  update public.kora_usage set calls=calls+1
   where user_id=p_user and month=m and calls<p.kora_limit and cost_micros<p.kora_cost_cap::bigint*10000 returning * into u;
  if not found then return jsonb_build_object('ok',false,'code','limit_reached','limit',p.kora_limit); end if;
  return jsonb_build_object('ok',true,'calls',u.calls,'limit',p.kora_limit,'month',m);
end $$;
create function public.kora_cost(p_user uuid,p_month date,p_micros bigint,p_refund boolean) returns void language sql security definer set search_path='' as $$
  update public.kora_usage set cost_micros=cost_micros+greatest(p_micros,0),calls=greatest(0,calls-(case when p_refund then 1 else 0 end)) where user_id=p_user and month=p_month $$;

-- ---------- Stripe: Abo-Stand übernehmen (nur Server); ältere Ereignisse ändern nichts ----------
create function public.abo_set(p_customer text,p_sub text,p_plan text,p_status text,p_until timestamptz,p_cancel boolean,p_event_at bigint) returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.accounts set stripe_sub_id=p_sub,plan=coalesce(p_plan,plan),status=p_status,access_until=p_until,cancel_at_end=p_cancel,stripe_event_at=p_event_at
   where stripe_customer_id=p_customer and stripe_event_at<=p_event_at;
  return found;
end $$;

revoke execute on all functions in schema public from public,anon,authenticated;
grant execute on function public.has_access() to authenticated;
grant execute on function public.book_page(text),public.book_mine(text),public.book_send(text,jsonb) to anon,authenticated;
grant execute on function public.kora_take(uuid),public.kora_cost(uuid,date,bigint,boolean),public.abo_set(text,text,text,text,timestamptz,boolean,bigint) to service_role;
alter default privileges in schema public revoke execute on functions from public,anon,authenticated;

-- ---------- Belege (Fotos, PDFs): privater Speicher, Ordner = Nutzer ----------
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('belege','belege',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf','application/xml','text/xml']) on conflict (id) do nothing;
create policy belege_read   on storage.objects for select to authenticated using (bucket_id='belege' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy belege_insert on storage.objects for insert to authenticated with check (bucket_id='belege' and (storage.foldername(name))[1]=(select auth.uid())::text and (select public.has_access()));
create policy belege_delete on storage.objects for delete to authenticated using (bucket_id='belege' and (storage.foldername(name))[1]=(select auth.uid())::text);
