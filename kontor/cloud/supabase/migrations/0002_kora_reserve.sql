-- Kora: Jede laufende Frage reserviert vorab 15 Cent (US). So können viele gleichzeitige Fragen
-- die Kostengrenze des Monats nicht mehr weit überholen. kora_cost gibt die Reserve zurück und bucht die echten Kosten.
create or replace function public.kora_take(p_user uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.accounts; p public.plans; u public.kora_usage; m date:=date_trunc('month',now() at time zone 'Europe/Berlin')::date;
begin
  select * into a from public.accounts where user_id=p_user;
  if not found or a.access_until<=now() then return jsonb_build_object('ok',false,'code','plan_required'); end if;
  select * into p from public.plans where id=a.plan;
  insert into public.kora_usage(user_id,month) values (p_user,m) on conflict do nothing;
  update public.kora_usage set calls=calls+1,cost_micros=cost_micros+150000
   where user_id=p_user and month=m and calls<p.kora_limit and cost_micros<p.kora_cost_cap::bigint*10000 returning * into u;
  if not found then return jsonb_build_object('ok',false,'code','limit_reached','limit',p.kora_limit); end if;
  return jsonb_build_object('ok',true,'calls',u.calls,'limit',p.kora_limit,'month',m);
end $$;
create or replace function public.kora_cost(p_user uuid,p_month date,p_micros bigint,p_refund boolean) returns void language sql security definer set search_path='' as $$
  update public.kora_usage set cost_micros=greatest(0,cost_micros-150000+greatest(p_micros,0)),calls=greatest(0,calls-(case when p_refund then 1 else 0 end)) where user_id=p_user and month=p_month $$;
revoke execute on function public.kora_take(uuid),public.kora_cost(uuid,date,bigint,boolean) from public,anon,authenticated;
grant execute on function public.kora_take(uuid),public.kora_cost(uuid,date,bigint,boolean) to service_role;
