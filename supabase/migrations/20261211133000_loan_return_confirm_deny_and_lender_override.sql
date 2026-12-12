-- Migration: 20261211133000_loan_return_confirm_deny_and_lender_override.sql
-- Supports:
-- 1. Optional return notes saved when confirming or denying a return.
-- 2. Lender denying a borrower's return request (resets borrower_returned_at, saves note, notifies borrower).
-- 3. Lender marking/confirming a loaned card as returned directly without waiting for borrower confirmation,
--    closing the loan from both accounts and notifying both accounts.

alter table public.community_card_loans
  add column if not exists return_note text,
  add column if not exists last_return_decision text,
  add column if not exists last_return_decision_at timestamptz;

alter table public.community_card_loans
  drop constraint if exists community_card_loans_return_note_length;
alter table public.community_card_loans
  add constraint community_card_loans_return_note_length check (
    return_note is null or length(return_note) <= 500
  );

alter table public.community_card_loans
  drop constraint if exists community_card_loans_return_decision_check;
alter table public.community_card_loans
  add constraint community_card_loans_return_decision_check check (
    last_return_decision is null or last_return_decision in ('confirmed', 'denied')
  );

drop function if exists public.confirm_card_return_v1(uuid);

create or replace function public.confirm_card_return_v1(
  p_loan_id uuid,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_loan public.community_card_loans%rowtype;
  v_is_lender boolean;
  v_is_borrower boolean;
  v_borrower_was_confirmed boolean;
  v_actor_label text;
  v_lender_label text;
  v_card_label text;
  v_note text;
  v_note_suffix text;
begin
  if v_uid is null then
    raise exception 'A signed-in account is required';
  end if;

  select * into v_loan
  from public.community_card_loans
  where id = p_loan_id
  for update;

  if not found then
    raise exception 'Loan record not found';
  end if;

  if v_loan.status = 'returned' then
    return 'already_returned';
  end if;

  v_is_lender := (v_loan.lender_id = v_uid);
  v_is_borrower := (v_loan.borrower_id = v_uid);

  if not (v_is_lender or v_is_borrower) then
    raise exception 'Only the lender or borrower can confirm return';
  end if;

  v_note := left(nullif(public.normalize_user_text(p_note), ''), 500);
  v_note_suffix := case when v_note is not null then ' Note: ' || v_note else '' end;

  select coalesce(
    nullif('@' || nullif(btrim(p.username), ''), '@'),
    nullif(btrim(p.display_name), ''),
    'A community member'
  )
  into v_actor_label
  from public.user_profiles p
  where p.user_id = v_uid and p.deleted_at is null
  limit 1;
  v_actor_label := coalesce(v_actor_label, 'A community member');

  select coalesce(
    nullif('@' || nullif(btrim(p.username), ''), '@'),
    nullif(btrim(p.display_name), ''),
    'the lender'
  )
  into v_lender_label
  from public.user_profiles p
  where p.user_id = v_loan.lender_id and p.deleted_at is null
  limit 1;
  v_lender_label := coalesce(v_lender_label, 'the lender');

  select concat_ws(
    ' ',
    nullif(btrim(c.name), ''),
    nullif('(' || nullif(btrim(c.card_number), '') || ')', '()')
  )
  into v_card_label
  from public.card_variants cv
  join public.cards c on c.id = cv.card_id
  where cv.id = v_loan.card_variant_id
  limit 1;
  v_card_label := coalesce(nullif(btrim(v_card_label), ''), 'your loaned card');

  -- Lender confirmation (either confirming a borrower return or marking returned directly)
  -- closes the loan immediately across both accounts.
  if v_is_lender then
    update public.community_card_loans
    set
      lender_returned_at = coalesce(v_loan.lender_returned_at, now()),
      status = 'returned',
      return_note = coalesce(v_note, return_note),
      last_return_decision = 'confirmed',
      last_return_decision_at = now(),
      updated_at = now()
    where id = p_loan_id;

    insert into public.activity_logs (
      user_id, actor_id, community_id, activity_type, entity_type, entity_id, metadata
    ) values (
      v_loan.lender_id,
      v_uid,
      v_loan.community_id,
      'trade_loan_returned',
      'community_card_loan',
      p_loan_id,
      jsonb_strip_nulls(jsonb_build_object(
        'borrower_id', v_loan.borrower_id,
        'confirmed_by', 'lender',
        'had_borrower_confirmation', v_loan.borrower_returned_at is not null,
        'return_note', v_note
      ))
    );

    insert into public.notifications (
      user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
    ) values (
      v_loan.borrower_id,
      'trade_status_changed',
      'Card return confirmed',
      left(v_card_label || ' was marked as returned and confirmed by ' || v_lender_label || '.' || v_note_suffix, 1000),
      '/collection?tab=borrowed',
      v_uid,
      v_loan.community_id,
      v_loan.trade_post_id,
      jsonb_strip_nulls(jsonb_build_object(
        'loan_id', p_loan_id,
        'event', 'lender_confirmed_return',
        'return_note', v_note
      ))
    );

    insert into public.notifications (
      user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
    ) values (
      v_loan.lender_id,
      'trade_status_changed',
      'Card return confirmed',
      left(v_card_label || ' was marked as returned and confirmed by ' || v_lender_label || '.' || v_note_suffix, 1000),
      '/collection?tab=lent',
      v_uid,
      v_loan.community_id,
      v_loan.trade_post_id,
      jsonb_strip_nulls(jsonb_build_object(
        'loan_id', p_loan_id,
        'event', 'lender_confirmed_return',
        'return_note', v_note
      ))
    );

    return 'fully_returned';
  end if;

  -- Borrower marks the borrowed card as returned; awaits lender confirmation or denial.
  v_borrower_was_confirmed := (v_loan.borrower_returned_at is not null);

  update public.community_card_loans
  set
    borrower_returned_at = coalesce(v_loan.borrower_returned_at, now()),
    return_note = null,
    last_return_decision = null,
    last_return_decision_at = null,
    updated_at = now()
  where id = p_loan_id;

  if not v_borrower_was_confirmed then
    insert into public.notifications (
      user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
    ) values (
      v_loan.lender_id,
      'trade_status_changed',
      'Borrowed card marked as returned',
      left(v_actor_label || ' marked ' || v_card_label || ' as returned. Confirm or deny the return in your Lent section.', 1000),
      '/collection?tab=lent',
      v_uid,
      v_loan.community_id,
      v_loan.trade_post_id,
      jsonb_build_object('loan_id', p_loan_id, 'event', 'borrower_marked_returned')
    );
  end if;

  return 'partially_returned';
end;
$$;

create or replace function public.deny_card_return_v1(
  p_loan_id uuid,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_loan public.community_card_loans%rowtype;
  v_lender_label text;
  v_card_label text;
  v_note text;
  v_note_suffix text;
begin
  if v_uid is null then
    raise exception 'A signed-in account is required';
  end if;

  select * into v_loan
  from public.community_card_loans
  where id = p_loan_id
  for update;

  if not found then
    raise exception 'Loan record not found';
  end if;

  if v_loan.status <> 'active' then
    raise exception 'This loan has already been closed';
  end if;

  if v_loan.lender_id <> v_uid then
    raise exception 'Only the lender can deny a return';
  end if;

  if v_loan.borrower_returned_at is null then
    raise exception 'No return claim is pending for this loan';
  end if;

  v_note := left(nullif(public.normalize_user_text(p_note), ''), 500);
  v_note_suffix := case when v_note is not null then ' Note: ' || v_note else '' end;

  select coalesce(
    nullif('@' || nullif(btrim(p.username), ''), '@'),
    nullif(btrim(p.display_name), ''),
    'the lender'
  )
  into v_lender_label
  from public.user_profiles p
  where p.user_id = v_loan.lender_id and p.deleted_at is null
  limit 1;
  v_lender_label := coalesce(v_lender_label, 'the lender');

  select concat_ws(
    ' ',
    nullif(btrim(c.name), ''),
    nullif('(' || nullif(btrim(c.card_number), '') || ')', '()')
  )
  into v_card_label
  from public.card_variants cv
  join public.cards c on c.id = cv.card_id
  where cv.id = v_loan.card_variant_id
  limit 1;
  v_card_label := coalesce(nullif(btrim(v_card_label), ''), 'your borrowed card');

  update public.community_card_loans
  set
    borrower_returned_at = null,
    lender_returned_at = null,
    return_note = v_note,
    last_return_decision = 'denied',
    last_return_decision_at = now(),
    updated_at = now()
  where id = p_loan_id;

  insert into public.activity_logs (
    user_id, actor_id, community_id, activity_type, entity_type, entity_id, metadata
  ) values (
    v_loan.lender_id,
    v_uid,
    v_loan.community_id,
    'trade_loan_return_denied',
    'community_card_loan',
    p_loan_id,
    jsonb_strip_nulls(jsonb_build_object(
      'borrower_id', v_loan.borrower_id,
      'return_note', v_note
    ))
  );

  insert into public.notifications (
    user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
  ) values (
    v_loan.borrower_id,
    'trade_status_changed',
    'Card return denied',
    left(v_lender_label || ' denied the return of ' || v_card_label || '.' || v_note_suffix, 1000),
    '/collection?tab=borrowed',
    v_uid,
    v_loan.community_id,
    v_loan.trade_post_id,
    jsonb_strip_nulls(jsonb_build_object(
      'loan_id', p_loan_id,
      'event', 'lender_denied_return',
      'return_note', v_note
    ))
  );

  return 'denied';
end;
$$;

grant execute on function public.confirm_card_return_v1(uuid, text) to authenticated;
grant execute on function public.deny_card_return_v1(uuid, text) to authenticated;
