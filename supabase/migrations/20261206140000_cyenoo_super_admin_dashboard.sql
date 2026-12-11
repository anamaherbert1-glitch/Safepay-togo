-- Cyenoo Super Admin V1: Webhook Logs, Split Dispute Resolution, Payout Retry/Manual Ref & Audit Trail
-- Additive & idempotent: run after 20261206130000_cyenoo_admin_qr_and_rail_sync.sql

-- ============================================================================
-- 1. Extend disputes for buyer/seller evidence photos, seller response & split resolution
-- ============================================================================
alter table public.disputes
  add column if not exists seller_response text,
  add column if not exists buyer_evidence_urls text[] not null default '{}',
  add column if not exists seller_evidence_urls text[] not null default '{}',
  add column if not exists split_buyer_amount numeric not null default 0,
  add column if not exists split_seller_amount numeric not null default 0;

-- ============================================================================
-- 2. Extend disbursements for failure diagnostics & manual payment reference
-- ============================================================================
alter table public.disbursements
  add column if not exists failure_reason text,
  add column if not exists manual_reference text,
  add column if not exists updated_at timestamptz not null default now();

-- ============================================================================
-- 3. Webhook Logs table (every incoming Flooz / Yas / InTouch / CinetPay / FedaPay webhook)
-- ============================================================================
create table if not exists public.webhook_logs (
  id uuid primary key default gen_random_uuid(),
  operator text not null,
  reference text not null default '',
  processed_status text not null default 'RECUE',
  signature_ok boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  headers_summary jsonb not null default '{}'::jsonb,
  replayed_count int not null default 0,
  last_replayed_at timestamptz,
  last_replayed_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists webhook_logs_created_idx on public.webhook_logs (created_at desc);
create index if not exists webhook_logs_ref_idx on public.webhook_logs (reference);

alter table public.webhook_logs enable row level security;

drop policy if exists webhook_logs_admin_select on public.webhook_logs;
create policy webhook_logs_admin_select on public.webhook_logs
  for select to authenticated
  using (public.is_admin());

-- ============================================================================
-- 4. Guarded Admin RPC: List & Replay Webhook Logs
-- ============================================================================
create or replace function public.admin_list_webhook_logs(p_limit int default 100)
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
        select jsonb_agg(row_to_json(w))
        from (
          select
            id,
            operator,
            reference,
            processed_status,
            signature_ok,
            payload,
            headers_summary,
            replayed_count,
            last_replayed_at,
            created_at
          from public.webhook_logs
          order by created_at desc
          limit greatest(1, least(coalesce(p_limit, 100), 300))
        ) w
      ),
      '[]'::jsonb
    )
  );
end;
$function$;

revoke all on function public.admin_list_webhook_logs(int) from public, anon;
grant execute on function public.admin_list_webhook_logs(int) to authenticated;

-- ============================================================================
-- 5. Hardened admin_resolve_dispute: supports refund_buyer, release_seller, and split
--    Enforces status check, locked balance check & double-payment prevention
-- ============================================================================
drop function if exists public.admin_resolve_dispute(uuid, text, text, text);

create or replace function public.admin_resolve_dispute(
  p_dispute_id uuid,
  p_resolution text,
  p_resolution_action text,
  p_payout_reference text default null,
  p_buyer_amount numeric default null,
  p_seller_amount numeric default null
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
  v_existing_disb public.disbursements;
  v_buyer_uid uuid;
  v_total numeric;
  v_comm numeric;
  v_net numeric;
  v_buyer_amt numeric;
  v_seller_amt numeric;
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

  if v_disp.status not in ('open', 'under_review') then
    raise exception 'dispute_already_resolved';
  end if;

  select * into v_tx from public.transactions where id = v_disp.transaction_id for update;
  if not found then
    raise exception 'transaction_not_found';
  end if;

  if v_tx.escrow_statut in ('LIBERE', 'REMBOURSE') or v_tx.status in ('completed', 'cancelled') then
    raise exception 'order_already_settled';
  end if;

  select * into v_existing_disb
  from public.disbursements
  where transaction_id = v_tx.id
    and status in ('ENVOYE', 'ENVOYE_DIRECT', 'ENVOYE_MANUEL')
  limit 1;
  if found then
    raise exception 'double_payout_blocked';
  end if;

  select user_id into v_buyer_uid from public.accounts where id = v_tx.account_id limit 1;
  select * into v_wallet from public.wallets where account_id = v_tx.account_id for update;
  v_total := coalesce(v_tx.escrow_amount, v_tx.amount, 0);
  v_note := nullif(trim(coalesce(p_resolution, '')), '');

  if v_wallet.id is null or v_wallet.locked_balance < v_total then
    raise exception 'insufficient_locked_escrow_balance';
  end if;

  if p_resolution_action = 'refund_buyer' then
    update public.wallets
    set balance = balance + v_total,
        locked_balance = greatest(0, locked_balance - v_total),
        updated_at = now()
    where id = v_wallet.id;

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
        resolution = coalesce(v_note, 'Remboursement intégral acheteur par Super Admin.'),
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

    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'dispute_refund_buyer',
      'order',
      coalesce(v_tx.commande_id, v_tx.id::text),
      jsonb_build_object('dispute_id', v_disp.id, 'transaction_id', v_tx.id, 'amount', v_total, 'reason', v_note)
    );

    return jsonb_build_object('success', true, 'status', 'resolved_buyer');

  elsif p_resolution_action = 'release_seller' then
    v_comm := coalesce(v_tx.commission, round(v_total * 0.03, 2));
    v_net := greatest(0, v_total - v_comm);
    v_ref := coalesce(
      nullif(trim(coalesce(p_payout_reference, '')), ''),
      'ADMIN-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 8))
    );

    update public.wallets
    set locked_balance = greatest(0, locked_balance - v_total),
        updated_at = now()
    where id = v_wallet.id;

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
        resolution = coalesce(v_note, 'Paiement vendeur exécuté après décision admin.'),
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
          status = 'ENVOYE',
          updated_at = now();

    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'dispute_pay_seller',
      'order',
      coalesce(v_tx.commande_id, v_tx.id::text),
      jsonb_build_object('dispute_id', v_disp.id, 'transaction_id', v_tx.id, 'net', v_net, 'payout_reference', v_ref)
    );

    return jsonb_build_object('success', true, 'status', 'resolved_seller', 'payout_reference', v_ref);

  elsif p_resolution_action = 'split' then
    v_buyer_amt := round(coalesce(p_buyer_amount, 0));
    v_seller_amt := round(coalesce(p_seller_amount, 0));
    if v_buyer_amt < 0 or v_seller_amt < 0 or (v_buyer_amt + v_seller_amt) <= 0 or (v_buyer_amt + v_seller_amt) > v_total then
      raise exception 'invalid_split_amounts';
    end if;

    v_comm := greatest(0, v_total - v_buyer_amt - v_seller_amt);
    v_ref := coalesce(
      nullif(trim(coalesce(p_payout_reference, '')), ''),
      'SPLIT-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 8))
    );

    update public.wallets
    set balance = balance + v_buyer_amt,
        locked_balance = greatest(0, locked_balance - v_total),
        updated_at = now()
    where id = v_wallet.id;

    if v_buyer_amt > 0 then
      insert into public.wallet_ledger (
        account_id, wallet_id, entry_type, amount, balance_before, balance_after,
        locked_before, locked_after, description, reference_type, reference_id
      ) values (
        v_tx.account_id,
        v_wallet.id,
        'dispute_refund',
        v_buyer_amt,
        v_wallet.balance,
        v_wallet.balance + v_buyer_amt,
        v_wallet.locked_balance,
        greatest(0, v_wallet.locked_balance - v_total),
        'Partage litige (part acheteur) — ' || coalesce(v_tx.commande_id, ''),
        'transaction',
        v_tx.id
      );
    end if;

    if v_comm > 0 then
      update public.enterprise_account
      set solde = solde + v_comm,
          updated_at = now()
      where id = 'cyenoo_main';
    end if;

    update public.transactions
    set status = 'completed',
        escrow_statut = 'LIBERE',
        payout_reference = case when v_seller_amt > 0 then v_ref else null end,
        payout_status = case when v_seller_amt > 0 then 'ENVOYE' else 'REMBOURSE' end,
        updated_at = now()
    where id = v_tx.id;

    update public.transactions_escrow
    set statut = 'LIBERE',
        montant_bloque = 0,
        payout_reference = case when v_seller_amt > 0 then v_ref else null end,
        payout_status = case when v_seller_amt > 0 then 'ENVOYE' else 'REMBOURSE' end,
        updated_at = now()
    where transaction_id = v_tx.id;

    update public.disputes
    set status = 'resolved_split',
        split_buyer_amount = v_buyer_amt,
        split_seller_amount = v_seller_amt,
        resolution = coalesce(v_note, format('Partage : %s F acheteur / %s F vendeur.', v_buyer_amt, v_seller_amt)),
        updated_at = now()
    where id = v_disp.id;

    if v_seller_amt > 0 then
      insert into public.disbursements (
        commande_id, transaction_id, payout_reference, amount, commission, phone, operator, status
      ) values (
        coalesce(v_tx.commande_id, v_tx.id::text),
        v_tx.id,
        v_ref,
        v_seller_amt,
        v_comm,
        coalesce(v_tx.payout_phone, v_tx.seller_phone),
        coalesce(v_tx.payout_operator, v_tx.recipient_operator, 'Mixx by Yas (Togocel)'),
        'ENVOYE'
      ) on conflict (commande_id) do update
        set payout_reference = excluded.payout_reference,
            amount = excluded.amount,
            status = 'ENVOYE',
            updated_at = now();
    end if;

    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'dispute_split_settlement',
      'order',
      coalesce(v_tx.commande_id, v_tx.id::text),
      jsonb_build_object(
        'dispute_id', v_disp.id,
        'transaction_id', v_tx.id,
        'buyer_amount', v_buyer_amt,
        'seller_amount', v_seller_amt,
        'reason', v_note,
        'payout_reference', v_ref
      )
    );

    return jsonb_build_object(
      'success', true,
      'status', 'resolved_split',
      'buyer_amount', v_buyer_amt,
      'seller_amount', v_seller_amt,
      'payout_reference', v_ref
    );
  else
    raise exception 'invalid_resolution_action';
  end if;
end;
$function$;

revoke all on function public.admin_resolve_dispute(uuid, text, text, text, numeric, numeric) from public, anon;
grant execute on function public.admin_resolve_dispute(uuid, text, text, text, numeric, numeric) to authenticated;

-- ============================================================================
-- 6. Hardened admin_transaction_action: adds 'open_dispute', checks status,
--    checks locked balance, prevents double payout/refund, logs audit entry
-- ============================================================================
drop function if exists public.admin_transaction_action(uuid, text, text, text);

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
  v_existing_disb public.disbursements;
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

  if p_action in ('open_dispute', 'dispute') then
    if v_tx.escrow_statut in ('LIBERE', 'REMBOURSE') or v_tx.status in ('completed', 'cancelled') then
      raise exception 'cannot_dispute_settled_order';
    end if;

    update public.transactions
    set status = 'disputed',
        escrow_statut = 'LITIGE',
        updated_at = v_now
    where id = v_tx.id;

    update public.transactions_escrow
    set statut = 'LITIGE',
        updated_at = v_now
    where transaction_id = v_tx.id;

    insert into public.disputes (
      transaction_id, opened_by, reason, category, description, status
    ) values (
      v_tx.id,
      v_uid,
      coalesce(nullif(trim(p_reason), ''), 'Litige ouvert par Super Admin'),
      coalesce(nullif(trim(p_reason), ''), 'Litige Super Admin'),
      coalesce(nullif(trim(p_reason), ''), 'Litige ouvert depuis la fiche commande Super Admin.'),
      'open'
    );

    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'admin_open_dispute',
      'order',
      coalesce(v_tx.commande_id, v_tx.id::text),
      jsonb_build_object('transaction_id', v_tx.id, 'reason', p_reason)
    );

    return jsonb_build_object('success', true, 'statut', 'LITIGE');

  elsif p_action in ('ship', 'delivered') then
    if v_tx.escrow_statut in ('LIBERE', 'REMBOURSE', 'LITIGE') then
      raise exception 'invalid_order_status_for_ship';
    end if;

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

    return jsonb_build_object('success', true, 'statut', 'EXPEDIE');

  elsif p_action in ('release_seller', 'complete', 'completed') then
    if v_tx.escrow_statut in ('LIBERE', 'REMBOURSE') or v_tx.status in ('completed', 'cancelled') then
      raise exception 'order_already_settled';
    end if;
    if v_wallet.id is null or v_wallet.locked_balance < v_total then
      raise exception 'insufficient_locked_escrow_balance';
    end if;
    select * into v_existing_disb
    from public.disbursements
    where transaction_id = v_tx.id
      and status in ('ENVOYE', 'ENVOYE_DIRECT', 'ENVOYE_MANUEL')
    limit 1;
    if found then
      raise exception 'double_payout_blocked';
    end if;

    v_comm := coalesce(v_tx.commission, round(v_total * 0.03, 2));
    v_net := greatest(0, v_total - v_comm);
    v_ref := coalesce(
      nullif(trim(coalesce(p_payout_reference, '')), ''),
      'ADM-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 8))
    );

    update public.wallets
    set locked_balance = greatest(0, locked_balance - v_total),
        updated_at = v_now
    where id = v_wallet.id;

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
          status = 'ENVOYE',
          updated_at = v_now;

    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'admin_release_seller',
      'order',
      coalesce(v_tx.commande_id, v_tx.id::text),
      jsonb_build_object('transaction_id', v_tx.id, 'net', v_net, 'payout_reference', v_ref)
    );

    return jsonb_build_object('success', true, 'statut', 'LIBERE', 'payout_reference', v_ref);

  elsif p_action in ('refund_buyer', 'cancel', 'cancelled') then
    if v_tx.escrow_statut in ('LIBERE', 'REMBOURSE') or v_tx.status in ('completed', 'cancelled') then
      raise exception 'order_already_settled';
    end if;
    if v_wallet.id is null or v_wallet.locked_balance < v_total then
      raise exception 'insufficient_locked_escrow_balance';
    end if;

    update public.wallets
    set balance = balance + v_total,
        locked_balance = greatest(0, locked_balance - v_total),
        updated_at = v_now
    where id = v_wallet.id;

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

    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'admin_refund_buyer',
      'order',
      coalesce(v_tx.commande_id, v_tx.id::text),
      jsonb_build_object('transaction_id', v_tx.id, 'amount', v_total, 'reason', p_reason)
    );

    return jsonb_build_object('success', true, 'statut', 'REMBOURSE');
  else
    raise exception 'invalid_admin_transaction_action';
  end if;
end;
$function$;

revoke all on function public.admin_transaction_action(uuid, text, text, text) from public, anon;
grant execute on function public.admin_transaction_action(uuid, text, text, text) to authenticated;
