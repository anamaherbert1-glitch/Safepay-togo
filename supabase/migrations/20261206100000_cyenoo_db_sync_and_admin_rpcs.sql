-- Cyenoo V2.1 Database Sync, Admin RPC Signature Alignment & Realtime Readiness
-- Safe & idempotent: run after 20261205140000_cyenoo_direct_qr_transfers.sql

-- ============================================================================
-- 1. Align wallet_ledger entry_type constraint (if a check constraint exists)
-- ============================================================================
do $$
declare
  v_con record;
begin
  if to_regclass('public.wallet_ledger') is not null then
    for v_con in
      select c.conname
      from pg_constraint c
      where c.conrelid = 'public.wallet_ledger'::regclass
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ilike '%entry_type%'
    loop
      execute format('alter table public.wallet_ledger drop constraint if exists %I', v_con.conname);
    end loop;

    alter table public.wallet_ledger
      add constraint wallet_ledger_entry_type_v2_chk
      check (
        entry_type in (
          'deposit',
          'withdrawal',
          'withdrawal_reserve',
          'lock',
          'release',
          'refund',
          'dispute_refund',
          'credit',
          'debit',
          'admin_credit',
          'admin_debit',
          'direct_qr_send',
          'fee'
        )
      );
  end if;
exception when others then
  null;
end $$;

-- ============================================================================
-- 2. Fix admin_list_disbursements aliases to match AdminOperationsSection UI
-- ============================================================================
create or replace function public.admin_list_disbursements(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  return jsonb_build_object(
    'items',
    coalesce(
      (
        select jsonb_agg(row_to_json(d))
        from (
          select
            disb.id,
            disb.commande_id,
            disb.transaction_id,
            disb.payout_reference,
            disb.amount,
            disb.commission,
            disb.phone,
            disb.operator,
            disb.status,
            disb.provider,
            disb.created_at,
            disb.phone as vendeur_telephone,
            disb.operator as vendeur_operateur,
            (disb.amount + disb.commission) as montant_brut,
            disb.commission as commission_cyenoo,
            disb.amount as montant_vendeur,
            disb.status as statut
          from public.disbursements disb
          order by disb.created_at desc
          limit greatest(1, least(coalesce(p_limit, 50), 200))
        ) d
      ),
      '[]'::jsonb
    )
  );
end;
$function$;

revoke all on function public.admin_list_disbursements(int) from public, anon;
grant execute on function public.admin_list_disbursements(int) to authenticated;

-- ============================================================================
-- 3. Align admin_resolve_dispute with optional p_payout_reference (4 args)
-- ============================================================================
drop function if exists public.admin_resolve_dispute(uuid, text, text);

create or replace function public.admin_resolve_dispute(
  p_dispute_id uuid,
  p_resolution text,
  p_resolution_action text,
  p_payout_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_disp public.disputes;
  v_tx public.transactions;
  v_wallet public.wallets;
  v_buyer_uid uuid;
  v_total numeric;
  v_comm numeric;
  v_net numeric;
  v_ref text;
  v_note text;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_disp from public.disputes where id = p_dispute_id for update;
  if not found then
    raise exception 'dispute_not_found';
  end if;

  select * into v_tx from public.transactions where id = v_disp.transaction_id for update;
  if not found then
    raise exception 'transaction_not_found';
  end if;

  select user_id into v_buyer_uid from public.accounts where id = v_tx.account_id limit 1;
  select * into v_wallet from public.wallets where account_id = v_tx.account_id for update;
  v_total := coalesce(v_tx.escrow_amount, v_tx.amount, 0);
  v_note := nullif(trim(coalesce(p_resolution, '')), '');

  if p_resolution_action = 'refund_buyer' then
    if v_wallet.id is not null then
      update public.wallets
      set balance = balance + v_total,
          locked_balance = greatest(0, locked_balance - v_total),
          updated_at = now()
      where id = v_wallet.id;

      begin
        insert into public.wallet_ledger (
          account_id, wallet_id, entry_type, amount, balance_before, balance_after,
          locked_before, locked_after, description, reference_type, reference_id
        ) values (
          v_tx.account_id,
          v_wallet.id,
          'dispute_refund',
          v_total,
          v_wallet.balance,
          v_wallet.balance + v_total,
          v_wallet.locked_balance,
          greatest(0, v_wallet.locked_balance - v_total),
          'Remboursement litige vers portefeuille (' || coalesce(v_tx.commande_id, '') || ')',
          'transaction',
          v_tx.id
        );
      exception when others then
        null;
      end;
    end if;

    update public.transactions
    set status = 'cancelled',
        escrow_statut = 'REMBOURSE',
        updated_at = now()
    where id = v_tx.id;

    update public.transactions_escrow
    set statut = 'REMBOURSE',
        montant_bloque = 0,
        updated_at = now()
    where transaction_id = v_tx.id;

    update public.disputes
    set status = 'resolved_buyer',
        resolution = coalesce(v_note, 'Montant remboursé vers le portefeuille de l''acheteur.'),
        updated_at = now()
    where id = v_disp.id;

    if v_buyer_uid is not null then
      insert into public.notifications (user_id, title, message)
      values (
        v_buyer_uid,
        'Litige remboursé',
        format('Votre portefeuille a été remboursé de %s F suite à la décision admin.', v_total)
      );
    end if;

    begin
      insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
      values (
        v_uid,
        'resolve_dispute_refund_buyer',
        'dispute',
        v_disp.id::text,
        jsonb_build_object('transaction_id', v_tx.id, 'amount', v_total)
      );
    exception when others then
      null;
    end;

    return jsonb_build_object('success', true, 'status', 'resolved_buyer');

  elsif p_resolution_action = 'release_seller' then
    v_comm := coalesce(v_tx.commission, round(v_total * 0.03, 2));
    v_net := greatest(0, v_total - v_comm);
    v_ref := coalesce(
      nullif(trim(coalesce(p_payout_reference, '')), ''),
      'ADMIN-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 8))
    );

    if v_wallet.id is not null then
      update public.wallets
      set locked_balance = greatest(0, locked_balance - v_total),
          updated_at = now()
      where id = v_wallet.id;
    end if;

    update public.enterprise_account
    set solde = solde + v_comm,
        updated_at = now()
    where id = 'cyenoo_main';

    update public.transactions
    set status = 'completed',
        escrow_statut = 'LIBERE',
        payout_reference = v_ref,
        payout_status = 'ENVOYE',
        updated_at = now()
    where id = v_tx.id;

    update public.transactions_escrow
    set statut = 'LIBERE',
        montant_bloque = 0,
        payout_reference = v_ref,
        payout_status = 'ENVOYE',
        updated_at = now()
    where transaction_id = v_tx.id;

    update public.disputes
    set status = 'resolved_seller',
        resolution = coalesce(v_note, 'Fonds transférés vers le numéro Mobile Money du vendeur.'),
        updated_at = now()
    where id = v_disp.id;

    insert into public.disbursements (
      commande_id, transaction_id, payout_reference, amount, commission, phone, operator, status
    ) values (
      coalesce(v_tx.commande_id, v_tx.id::text),
      v_tx.id,
      v_ref,
      v_net,
      v_comm,
      coalesce(v_tx.payout_phone, v_tx.seller_phone),
      coalesce(v_tx.payout_operator, v_tx.recipient_operator, 'Mixx by Yas (Togocel)'),
      'ENVOYE'
    ) on conflict (commande_id) do update
      set payout_reference = excluded.payout_reference,
          status = 'ENVOYE';

    if v_buyer_uid is not null then
      insert into public.notifications (user_id, title, message)
      values (
        v_buyer_uid,
        'Litige clôturé',
        format('Litige tranché en faveur du vendeur (%s F transférés, réf %s).', v_net, v_ref)
      );
    end if;

    if v_tx.seller_id is not null then
      insert into public.notifications (user_id, title, message)
      values (
        v_tx.seller_id,
        'Fonds libérés',
        format('%s F ont été transférés sur votre Mobile Money suite au litige (%s).', v_net, v_ref)
      );
    end if;

    begin
      insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
      values (
        v_uid,
        'resolve_dispute_release_seller',
        'dispute',
        v_disp.id::text,
        jsonb_build_object('transaction_id', v_tx.id, 'net', v_net, 'payout_reference', v_ref)
      );
    exception when others then
      null;
    end;

    return jsonb_build_object('success', true, 'status', 'resolved_seller', 'payout_reference', v_ref);
  else
    raise exception 'invalid_resolution_action';
  end if;
end;
$function$;

revoke all on function public.admin_resolve_dispute(uuid, text, text, text) from public, anon;
grant execute on function public.admin_resolve_dispute(uuid, text, text, text) to authenticated;

-- ============================================================================
-- 4. Align admin_transaction_action (support 'ship' & p_payout_reference)
-- ============================================================================
drop function if exists public.admin_transaction_action(uuid, text, text);

create or replace function public.admin_transaction_action(
  p_transaction_id uuid,
  p_action text,
  p_reason text default null,
  p_payout_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_tx public.transactions;
  v_wallet public.wallets;
  v_buyer_uid uuid;
  v_total numeric;
  v_comm numeric;
  v_net numeric;
  v_ref text;
  v_now timestamptz := now();
  v_auto timestamptz := now() + interval '72 hours';
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_tx from public.transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'transaction_not_found';
  end if;

  select user_id into v_buyer_uid from public.accounts where id = v_tx.account_id limit 1;
  select * into v_wallet from public.wallets where account_id = v_tx.account_id for update;
  v_total := coalesce(v_tx.escrow_amount, v_tx.amount, 0);

  if p_action in ('ship', 'delivered') then
    update public.transactions
    set status = 'delivered',
        escrow_statut = 'EXPEDIE',
        expedie_at = coalesce(expedie_at, v_now),
        auto_release_at = coalesce(auto_release_at, v_auto),
        updated_at = v_now
    where id = v_tx.id;

    update public.transactions_escrow
    set statut = 'EXPEDIE',
        expedie_at = coalesce(expedie_at, v_now),
        auto_release_at = coalesce(auto_release_at, v_auto),
        updated_at = v_now
    where transaction_id = v_tx.id;

    begin
      insert into public.transaction_status_history (transaction_id, from_status, to_status, changed_by, reason)
      values (v_tx.id, v_tx.status, 'delivered', v_uid, coalesce(nullif(trim(p_reason), ''), 'Expédition validée par admin'));
    exception when others then
      null;
    end;

    if v_buyer_uid is not null then
      insert into public.notifications (user_id, title, message)
      values (
        v_buyer_uid,
        'Colis expédié',
        format('Votre commande %s est expédiée. Validation automatique prévue sous 72h.', coalesce(v_tx.commande_id, ''))
      );
    end if;

    return jsonb_build_object('success', true, 'statut', 'EXPEDIE');

  elsif p_action in ('release_seller', 'complete', 'completed') then
    v_comm := coalesce(v_tx.commission, round(v_total * 0.03, 2));
    v_net := greatest(0, v_total - v_comm);
    v_ref := coalesce(
      nullif(trim(coalesce(p_payout_reference, '')), ''),
      'ADM-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 8))
    );

    if v_wallet.id is not null then
      update public.wallets
      set locked_balance = greatest(0, locked_balance - v_total),
          updated_at = v_now
      where id = v_wallet.id;
    end if;

    update public.enterprise_account
    set solde = solde + v_comm,
        updated_at = v_now
    where id = 'cyenoo_main';

    update public.transactions
    set status = 'completed',
        escrow_statut = 'LIBERE',
        payout_reference = v_ref,
        payout_status = 'ENVOYE',
        updated_at = v_now
    where id = v_tx.id;

    update public.transactions_escrow
    set statut = 'LIBERE',
        montant_bloque = 0,
        payout_reference = v_ref,
        payout_status = 'ENVOYE',
        updated_at = v_now
    where transaction_id = v_tx.id;

    insert into public.disbursements (
      commande_id, transaction_id, payout_reference, amount, commission, phone, operator, status
    ) values (
      coalesce(v_tx.commande_id, v_tx.id::text),
      v_tx.id,
      v_ref,
      v_net,
      v_comm,
      coalesce(v_tx.payout_phone, v_tx.seller_phone),
      coalesce(v_tx.payout_operator, v_tx.recipient_operator, 'Mixx by Yas (Togocel)'),
      'ENVOYE'
    ) on conflict (commande_id) do update
      set payout_reference = excluded.payout_reference,
          status = 'ENVOYE';

    if v_tx.seller_id is not null then
      insert into public.notifications (user_id, title, message)
      values (
        v_tx.seller_id,
        'Paiement libéré',
        format('%s F ont été transférés sur votre Mobile Money (%s).', v_net, v_ref)
      );
    end if;

    return jsonb_build_object('success', true, 'statut', 'LIBERE', 'payout_reference', v_ref);

  elsif p_action in ('refund_buyer', 'cancel', 'cancelled') then
    if v_wallet.id is not null then
      update public.wallets
      set balance = balance + v_total,
          locked_balance = greatest(0, locked_balance - v_total),
          updated_at = v_now
      where id = v_wallet.id;

      begin
        insert into public.wallet_ledger (
          account_id, wallet_id, entry_type, amount, balance_before, balance_after,
          locked_before, locked_after, description, reference_type, reference_id
        ) values (
          v_tx.account_id,
          v_wallet.id,
          'dispute_refund',
          v_total,
          v_wallet.balance,
          v_wallet.balance + v_total,
          v_wallet.locked_balance,
          greatest(0, v_wallet.locked_balance - v_total),
          'Remboursement admin vers portefeuille (' || coalesce(v_tx.commande_id, '') || ')',
          'transaction',
          v_tx.id
        );
      exception when others then
        null;
      end;
    end if;

    update public.transactions
    set status = 'cancelled',
        escrow_statut = 'REMBOURSE',
        updated_at = v_now
    where id = v_tx.id;

    update public.transactions_escrow
    set statut = 'REMBOURSE',
        montant_bloque = 0,
        updated_at = v_now
    where transaction_id = v_tx.id;

    if v_buyer_uid is not null then
      insert into public.notifications (user_id, title, message)
      values (
        v_buyer_uid,
        'Commande remboursée',
        format('Votre portefeuille a été recrédité de %s F (%s).', v_total, coalesce(v_tx.commande_id, ''))
      );
    end if;

    return jsonb_build_object('success', true, 'statut', 'REMBOURSE');
  else
    raise exception 'invalid_admin_transaction_action';
  end if;
end;
$function$;

revoke all on function public.admin_transaction_action(uuid, text, text, text) from public, anon;
grant execute on function public.admin_transaction_action(uuid, text, text, text) to authenticated;

-- ============================================================================
-- 5. Grants & Supabase Realtime publication for V2 tables (safe / guarded)
-- ============================================================================
grant select on table public.rechargements to authenticated;
grant select on table public.transactions_escrow to authenticated;
grant select on table public.disbursements to authenticated;
grant select on table public.qr_transfers to authenticated;
grant select on table public.enterprise_account to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.rechargements;
    exception when others then null;
    end;
    begin
      alter publication supabase_realtime add table public.transactions_escrow;
    exception when others then null;
    end;
    begin
      alter publication supabase_realtime add table public.qr_transfers;
    exception when others then null;
    end;
    begin
      alter publication supabase_realtime add table public.disbursements;
    exception when others then null;
    end;
  end if;
end $$;
