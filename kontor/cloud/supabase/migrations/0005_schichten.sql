-- Betrieb und Mitarbeiter verbinden: Der Betrieb erzeugt einen Code, der Mitarbeiter löst ihn in seinem eigenen Konto ein.
-- Übertragen werden nur geplante Schichten (Tag, Zeit, Pause, Notiz). Der Betrieb erfährt nichts aus dem Konto des Mitarbeiters.
-- Niemand liest oder schreibt die Tabellen direkt, nur über die Funktionen hier.
create table public.shift_links (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  biz        text not null check (biz ~ '^[A-Za-z0-9_-]{1,40}$'),
  who        text not null check (who ~ '^[A-Za-z0-9_-]{1,40}$'),
  firma      text not null default '' check (length(firma) <= 80),
  code       text unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  code_exp   timestamptz,
  worker_id  uuid references auth.users(id) on delete cascade,
  data       jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  unique (owner_id,biz,who),
  check ((worker_id is null) = (code is not null))
);
create index shift_links_worker on public.shift_links(worker_id);
create table public.shift_tries (user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
create index shift_tries_user on public.shift_tries(user_id,at);
alter table public.shift_links enable row level security;
alter table public.shift_tries enable row level security;
revoke all on public.shift_links,public.shift_tries from anon,authenticated;
grant all on public.shift_links,public.shift_tries to service_role;

-- Neuer Code für eine Person, 7 Tage gültig. Eine bestehende Verbindung bleibt, bis jemand sie trennt.
create function public.shift_new(p_biz text,p_who text,p_firma text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; b bytea; r public.shift_links;
begin
  if u is null or not public.has_access() then raise exception 'not_granted' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shift:'||u::text,0));
  select * into r from public.shift_links l where l.owner_id=u and l.biz=p_biz and l.who=p_who;
  if r.worker_id is not null then raise exception 'invalid_argument' using errcode='P0001'; end if;
  if r.id is null and (select count(*) from public.shift_links l where l.owner_id=u)>=100 then raise exception 'quota_exceeded' using errcode='P0001'; end if;
  -- 8 Zeichen aus 32: gen_random_uuid liefert echten Zufall, genommen werden nur ganz zufällige Bytes
  b:=decode(substr(replace(gen_random_uuid()::text,'-',''),1,12)||substr(replace(gen_random_uuid()::text,'-',''),1,4),'hex'); c:='';
  for i in 0..7 loop c:=c||substr(a,get_byte(b,i)%32+1,1); end loop;
  insert into public.shift_links(owner_id,biz,who,firma,code,code_exp) values (u,p_biz,p_who,left(coalesce(p_firma,''),80),c,now()+interval '7 days')
    on conflict (owner_id,biz,who) do update set code=excluded.code,code_exp=excluded.code_exp,firma=excluded.firma;
  return jsonb_build_object('code',c,'exp',now()+interval '7 days');
end $$;

-- Was im Betrieb verbunden ist oder noch auf den Code wartet. Kein Name und keine Adresse des Mitarbeiters.
create function public.shift_state(p_biz text) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(case when l.worker_id is not null then jsonb_build_object('who',l.who,'ok',true)
    when l.code_exp>now() then jsonb_build_object('who',l.who,'ok',false,'code',l.code,'exp',l.code_exp) else jsonb_build_object('who',l.who,'ok',false) end),'[]'::jsonb)
  from public.shift_links l where l.owner_id=auth.uid() and l.biz=p_biz $$;

-- Code einlösen. Höchstens 10 Versuche pro Stunde, falsch und abgelaufen sehen gleich aus.
create function public.shift_join(p_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.shift_links;
begin
  if u is null then raise exception 'not_granted' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shiftjoin:'||u::text,0));
  delete from public.shift_tries t where t.user_id=u and t.at<now()-interval '1 hour';
  if (select count(*) from public.shift_tries t where t.user_id=u)>=10 then return jsonb_build_object('error','rate_limited'); end if;
  insert into public.shift_tries(user_id) values (u);
  if (select count(*) from public.shift_links l where l.worker_id=u)>=20 then return jsonb_build_object('error','quota_exceeded'); end if;
  update public.shift_links l set worker_id=u,code=null,code_exp=null where l.code=upper(p_code) and l.code_exp>now() returning * into r;
  -- kein raise: sonst würde der gezählte Versuch wieder zurückgenommen
  if r.id is null then return jsonb_build_object('error','not_found'); end if;
  return jsonb_build_object('id',r.id,'firma',r.firma);
end $$;

-- Plan einer Person schicken. false = es gibt keine Verbindung mehr.
create function public.shift_put(p_biz text,p_who text,p_firma text,p_data jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.shift_links; d jsonb; t text:=to_char(now() at time zone 'Europe/Berlin','YYYY-MM-DD'); b text:=to_char((now() at time zone 'Europe/Berlin')+interval '90 days','YYYY-MM-DD'); neu boolean;
begin
  if u is null or not public.has_access() then raise exception 'not_granted' using errcode='42501'; end if;
  if jsonb_typeof(p_data) is distinct from 'array' or jsonb_array_length(p_data)>200 or octet_length(p_data::text)>60000 then raise exception 'invalid_argument' using errcode='P0001'; end if;
  if exists(select 1 from jsonb_array_elements(p_data) x where not coalesce(x->>'id' ~ '^[A-Za-z0-9_-]{1,60}$' and x->>'date' ~ '^\d{4}-\d\d-\d\d$' and x->>'from' ~ '^\d\d:\d\d$' and x->>'to' ~ '^\d\d:\d\d$' and coalesce(x->>'pause','0') ~ '^\d{1,3}$',false)) then
    raise exception 'invalid_argument' using errcode='P0001'; end if;
  -- nur diese Felder, alles andere bleibt draußen
  select coalesce(jsonb_agg(jsonb_build_object('id',x->>'id','date',x->>'date','from',x->>'from','to',x->>'to','pause',coalesce(x->>'pause','0')::int,'n',left(coalesce(x->>'n',''),80)) order by x->>'date',x->>'from',x->>'id'),'[]'::jsonb) into d from jsonb_array_elements(p_data) x;
  select * into r from public.shift_links l where l.owner_id=u and l.biz=p_biz and l.who=p_who for update;
  if r.id is null then return false; end if;
  if r.data=d and r.firma=left(coalesce(p_firma,''),80) then return true; end if;
  update public.shift_links set data=d,firma=left(coalesce(p_firma,''),80),updated_at=now() where id=r.id;
  -- Nur heute bis in 90 Tagen vergleichen: Jeden Tag fällt hinten ein vergangener Tag heraus, das ist keine Änderung
  neu:=(select jsonb_agg(x) from jsonb_array_elements(r.data) x where x->>'date' between t and b) is distinct from (select jsonb_agg(x) from jsonb_array_elements(d) x where x->>'date' between t and b);
  -- Zwei Minuten warten: Wer den Plan für eine ganze Woche einträgt, löst nur eine Mitteilung aus
  if r.worker_id is not null and neu and exists(select 1 from public.push_subs s where s.user_id=r.worker_id and r.id::text=any(s.rq)) then
    begin
      insert into public.push_plan(user_id,id,at,t,d) values (r.worker_id,'rq_sch_'||replace(r.id::text,'-',''),now()+interval '2 minutes','Dein Schichtplan hat sich geändert','Tippen zum Ansehen')
        on conflict (user_id,id) do update set at=excluded.at,sent_at=null;
    exception when others then null; -- eine Mitteilung darf nie den Plan verhindern
    end;
  end if;
  return true;
end $$;

create function public.shift_mine() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'firma',l.firma,'data',l.data)),'[]'::jsonb) from public.shift_links l where l.worker_id=auth.uid() $$;

-- Trennen geht von beiden Seiten und immer, auch ohne Abo
create function public.shift_off(p_biz text,p_who text) returns void language sql security definer set search_path='' as $$
  delete from public.shift_links l where l.owner_id=auth.uid() and l.biz=p_biz and l.who=p_who $$;
create function public.shift_leave(p_id uuid) returns void language sql security definer set search_path='' as $$
  delete from public.shift_links l where l.id=p_id and l.worker_id=auth.uid() $$;

revoke execute on function public.shift_new(text,text,text),public.shift_state(text),public.shift_join(text),public.shift_put(text,text,text,jsonb),public.shift_mine(),public.shift_off(text,text),public.shift_leave(uuid) from public,anon,authenticated;
grant execute on function public.shift_new(text,text,text),public.shift_state(text),public.shift_join(text),public.shift_put(text,text,text,jsonb),public.shift_mine(),public.shift_off(text,text),public.shift_leave(uuid) to authenticated;
