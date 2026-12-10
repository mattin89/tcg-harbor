-- Migration: 20261210124500_increase_trade_post_rate_limit.sql
-- Increase the per-user hourly trade post limit in guard_trade_post() from 6 to 20
-- so players can publish up to 20 community posts (including borrow_card requests) per hour.

create or replace function public.guard_trade_post()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  new.notes := public.normalize_user_text(new.notes);
  if not private.is_active_community_member(new.community_id, new.author_id) then
    raise exception 'Active community membership required';
  end if;
  if v_uid is not null then
    if new.author_id <> v_uid then
      raise exception 'Trade author must be the authenticated user';
    end if;
    new.created_at := statement_timestamp();
    if (select count(*) from public.trade_posts p
        where p.author_id = v_uid and p.created_at > now() - interval '1 hour') >= 20 then
      raise exception 'Trade post rate limit exceeded';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_trade_post() from public, anon, authenticated;
