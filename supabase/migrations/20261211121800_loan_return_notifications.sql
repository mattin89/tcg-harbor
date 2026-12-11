-- Migration: 20261211121800_loan_return_notifications.sql
-- Notify the lender (or borrower) when the other party marks a loaned card as returned,
-- linking directly to the Lent / Borrowed collection tab for confirmation.

create or replace function public.confirm_card_return_v1(
  p_loan_id uuid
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
  v_lender_confirmed boolean;
  v_borrower_confirmed boolean;
  v_lender_was_confirmed boolean;
  v_borrower_was_confirmed boolean;
  v_actor_label text;
  v_card_label text;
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

  v_lender_was_confirmed := (v_loan.lender_returned_at is not null);
  v_borrower_was_confirmed := (v_loan.borrower_returned_at is not null);

  if v_is_lender then
    v_loan.lender_returned_at := coalesce(v_loan.lender_returned_at, now());
  end if;

  if v_is_borrower then
    v_loan.borrower_returned_at := coalesce(v_loan.borrower_returned_at, now());
  end if;

  v_lender_confirmed := (v_loan.lender_returned_at is not null);
  v_borrower_confirmed := (v_loan.borrower_returned_at is not null);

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

  if v_lender_confirmed and v_borrower_confirmed then
    update public.community_card_loans
    set
      lender_returned_at = v_loan.lender_returned_at,
      borrower_returned_at = v_loan.borrower_returned_at,
      status = 'returned',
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
      jsonb_build_object('borrower_id', v_loan.borrower_id)
    );

    if v_is_borrower and not v_borrower_was_confirmed then
      insert into public.notifications (
        user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
      ) values (
        v_loan.lender_id,
        'trade_status_changed',
        'Card return completed',
        left(v_actor_label || ' confirmed returning ' || v_card_label || '. Both parties have now confirmed.', 1000),
        '/collection?tab=lent',
        v_uid,
        v_loan.community_id,
        v_loan.trade_post_id,
        jsonb_build_object('loan_id', p_loan_id, 'event', 'borrower_confirmed_return')
      );
    elsif v_is_lender and not v_lender_was_confirmed then
      insert into public.notifications (
        user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
      ) values (
        v_loan.borrower_id,
        'trade_status_changed',
        'Card return completed',
        left(v_actor_label || ' confirmed receipt of ' || v_card_label || '. The loan is now closed.', 1000),
        '/collection?tab=borrowed',
        v_uid,
        v_loan.community_id,
        v_loan.trade_post_id,
        jsonb_build_object('loan_id', p_loan_id, 'event', 'lender_confirmed_return')
      );
    end if;

    return 'fully_returned';
  else
    update public.community_card_loans
    set
      lender_returned_at = v_loan.lender_returned_at,
      borrower_returned_at = v_loan.borrower_returned_at,
      updated_at = now()
    where id = p_loan_id;

    if v_is_borrower and not v_borrower_was_confirmed then
      insert into public.notifications (
        user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
      ) values (
        v_loan.lender_id,
        'trade_status_changed',
        'Borrowed card marked as returned',
        left(v_actor_label || ' marked ' || v_card_label || ' as returned. Confirm the return in your Lent section.', 1000),
        '/collection?tab=lent',
        v_uid,
        v_loan.community_id,
        v_loan.trade_post_id,
        jsonb_build_object('loan_id', p_loan_id, 'event', 'borrower_marked_returned')
      );
    elsif v_is_lender and not v_lender_was_confirmed then
      insert into public.notifications (
        user_id, kind, title, body, action_url, actor_id, community_id, trade_post_id, metadata
      ) values (
        v_loan.borrower_id,
        'trade_status_changed',
        'Lender confirmed card return',
        left(v_actor_label || ' confirmed return of ' || v_card_label || '. Click Returned in your Borrowed section to complete it.', 1000),
        '/collection?tab=borrowed',
        v_uid,
        v_loan.community_id,
        v_loan.trade_post_id,
        jsonb_build_object('loan_id', p_loan_id, 'event', 'lender_marked_returned')
      );
    end if;

    return 'partially_returned';
  end if;
end;
$$;

grant execute on function public.confirm_card_return_v1(uuid) to authenticated;
