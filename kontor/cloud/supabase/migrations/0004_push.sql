-- Mitteilungen aufs Handy. Die App legt fest, was wann kommt (Plan für 14 Tage), der Server verschickt nur.
-- Niemand liest oder schreibt die Tabellen direkt, nur über die Funktionen hier.
create table public.push_subs (
  endpoint   text primary key check (length(endpoint) <= 1000),
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  rq         text[] not null default '{}',   -- Betriebe, deren Online-Anfragen gemeldet werden
  created_at timestamptz not null default now()
);
create index push_subs_user on public.push_subs(user_id);

create table public.push_plan (
  user_id uuid not null references auth.users(id) on delete cascade,
  id      text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  at      timestamptz not null,
  t       text not null check (length(t) between 1 and 200),
  d       text not null default '' check (length(d) <= 200),
  sent_at timestamptz,
  primary key (user_id,id)
);
create index push_plan_due on public.push_plan(at) where sent_at is null;

alter table public.push_subs enable row level security;
alter table public.push_plan enable row level security;
revoke all on public.push_subs,public.push_plan from anon,authenticated;
grant all on public.push_subs,public.push_plan to service_role;

-- Gerät anmelden. Nur echte Push-Dienste von Google, Apple, Mozilla und Microsoft.
create function public.push_on(p_endpoint text,p_key text,p_auth text) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
  if u is null or not public.has_access() then raise exception 'not_granted' using errcode='42501'; end if;
  if p_endpoint !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/' then
    raise exception 'invalid_argument' using errcode='P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('push:'||u::text,0));
  insert into public.push_subs(endpoint,user_id,p256dh,auth) values (p_endpoint,u,p_key,p_auth)
    on conflict (endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,
      rq=case when push_subs.user_id=excluded.user_id then push_subs.rq else '{}' end;
  delete from public.push_subs where user_id=u and endpoint not in (select s.endpoint from public.push_subs s where s.user_id=u order by (s.endpoint=p_endpoint) desc,s.created_at desc limit 10);
end $$;

create function public.push_off(p_endpoint text) returns void language sql security definer set search_path='' as $$
  delete from public.push_subs where endpoint=p_endpoint and user_id=auth.uid() $$;

-- Ganzer Plan auf einmal. Was in den nächsten Sekunden dran ist, lässt die App weg und darf hier nicht verschwinden. Schon Verschicktes kommt nur wieder, wenn sich die Zeit geändert hat.
create function public.push_set(p_items jsonb,p_rq jsonb) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
  if u is null or not public.has_access() then raise exception 'not_granted' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>300 or octet_length(p_items::text)>200000 or jsonb_typeof(p_rq) is distinct from 'array' or jsonb_array_length(p_rq)>50 then
    raise exception 'invalid_argument' using errcode='P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('push:'||u::text,0));
  update public.push_subs set rq=array(select jsonb_array_elements_text(p_rq)) where user_id=u;
  if not found then delete from public.push_plan where user_id=u; return; end if;
  delete from public.push_plan where user_id=u and id not like 'rq\_%' and sent_at is null and at>now()+interval '30 seconds'
    and id not in (select x->>'id' from jsonb_array_elements(p_items) x where x->>'id' is not null);
  insert into public.push_plan(user_id,id,at,t,d)
    select distinct on (x->>'id') u,x->>'id',(x->>'at')::timestamptz,x->>'t',coalesce(x->>'d','') from jsonb_array_elements(p_items) x
     where x->>'id' not like 'rq\_%' and (x->>'at')::timestamptz between now()-interval '5 minutes' and now()+interval '30 days'
    on conflict (user_id,id) do update set at=excluded.at,t=excluded.t,d=excluded.d,
      sent_at=case when push_plan.at=excluded.at then push_plan.sent_at end;
end $$;

-- Neue Online-Anfrage: sofort melden
create function public.push_booking() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.push_plan(user_id,id,at,t,d)
    select p.user_id,'rq_'||new.id,now(),'Neue Online-Anfrage',to_char((new.data->>'date')::date,'DD.MM.')||', '||(new.data->>'time')||' Uhr'
      from public.pub p where p.biz_id=new.biz_id and exists(select 1 from public.push_subs s where s.user_id=p.user_id and new.biz_id=any(s.rq))
    on conflict do nothing;
  return new;
exception when others then return new; -- eine Mitteilung darf nie eine Buchung verhindern
end $$;
create trigger push_booking after insert on public.bookings for each row execute function public.push_booking();

-- Was jetzt dran ist, genau einmal. Mehr als eine Stunde Verspätung: nicht mehr schicken.
create function public.push_take() returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
  delete from public.push_plan p where p.at<now()-interval '3 days';
    with f as (select p.user_id,p.id from public.push_plan p join public.accounts a on a.user_id=p.user_id and a.access_until>now()
                where p.sent_at is null and p.at<=now() and p.at>now()-interval '1 hour' order by p.at limit 500 for update of p skip locked),
         g as (update public.push_plan p set sent_at=now() from f where p.user_id=f.user_id and p.id=f.id returning p.user_id,p.id,p.t,p.d)
    select coalesce(jsonb_agg(jsonb_build_object('u',s.user_id,'endpoint',s.endpoint,'p256dh',s.p256dh,'auth',s.auth,'id',g.id,'t',g.t,'d',g.d)),'[]'::jsonb) into r
      from g join public.push_subs s on s.user_id=g.user_id;
  return r;
end $$;

revoke execute on function public.push_on(text,text,text),public.push_off(text),public.push_set(jsonb,jsonb),public.push_booking(),public.push_take() from public,anon,authenticated;
grant execute on function public.push_on(text,text,text),public.push_off(text),public.push_set(jsonb,jsonb) to authenticated;
grant execute on function public.push_take() to service_role;
