-- Cyenoo V3.1 Admin Sync: QR Transfers RPCs & 3-Layer Rail Columns on Admin Lists
-- Idempotent migration: run after 20261206120000_cyenoo_3layer_architecture.sql

-- ============================================================================
-- 1. Enrich admin_list_rechargements with 3-layer rail & custody fields
-- ============================================================================
create or replace function public.admin_list_rechargements(p_limit int default 50)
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
        select jsonb_agg(row_to_json(r))
        from (
          select
            rec.id,
            rec.user_id,
            rec.account_id,
            rec.montant,
            rec.operateur,
            rec.telephone,
            rec.statut,
            rec.reference_operateur,
            rec.aggregateur,
            coalesce(rec.rail_layer, '1_direct_operator') as rail_layer,
            coalesce(rec.provider_rail, rec.aggregateur, 'moov_flooz_direct') as provider_rail,
            coalesce(rec.failover_used, false) as failover_used,
            rec.failover_reason,
            rec.bank_custody_ref,
            rec.created_at,
            rec.confirmed_at
          from public.rechargements rec
          order by rec.created_at desc
          limit greatest(1, least(coalesce(p_limit, 50), 200))
        ) r
      ),
      '[]'::jsonb
    )
  );
end;
$function$;

revoke all on function public.admin_list_rechargements(int) from public, anon;
grant execute on function public.admin_list_rechargements(int) to authenticated;

-- ============================================================================
-- 2. Enrich admin_list_disbursements with 3-layer rail & custody fields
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
            disb.status as statut,
            coalesce(disb.rail_layer, '1_direct_operator') as rail_layer,
            coalesce(disb.provider_rail, disb.provider, 'moov_flooz_direct') as provider_rail,
            coalesce(disb.failover_used, false) as failover_used,
            disb.failover_reason,
            disb.bank_custody_ref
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
-- 3. Admin RPCs for Direct QR Transfers visibility & moderation
-- ============================================================================
create or replace function public.admin_list_qr_transfers(p_limit int default 50)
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
        select jsonb_agg(row_to_json(q))
        from (
          select
            qt.id,
            qt.transfer_code,
            qt.sender_user_id,
            qt.sender_phone,
            qt.sender_name,
            qt.recipient_phone,
            qt.recipient_operator,
            qt.montant,
            qt.description,
            qt.statut,
            qt.scanned_by_user_id,
            qt.scanned_by_phone,
            qt.scanned_at,
            qt.payout_reference,
            qt.ussd_message,
            qt.confirmed_at,
            qt.created_at
          from public.qr_transfers qt
          order by qt.created_at desc
          limit greatest(1, least(coalesce(p_limit, 50), 200))
        ) q
      ),
      '[]'::jsonb
    )
  );
end;
$function$;

revoke all on function public.admin_list_qr_transfers(int) from public, anon;
grant execute on function public.admin_list_qr_transfers(int) to authenticated;

create or replace function public.admin_cancel_qr_transfer(
  p_transfer_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_row public.qr_transfers;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select * into v_row from public.qr_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'qr_transfer_not_found';
  end if;

  if v_row.statut = 'ENVOYE_DIRECT' then
    raise exception 'qr_transfer_already_sent';
  end if;

  update public.qr_transfers
  set statut = 'ANNULE',
      ussd_message = coalesce(nullif(trim(p_reason), ''), 'Annulé par administration Cyenoo')
  where id = p_transfer_id
  returning * into v_row;

  begin
    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'admin_cancel_qr_transfer',
      'qr_transfer',
      p_transfer_id::text,
      jsonb_build_object('transfer_code', v_row.transfer_code, 'reason', p_reason)
    );
  exception when others then
    null;
  end;

  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.admin_cancel_qr_transfer(uuid, text) from public, anon;
grant execute on function public.admin_cancel_qr_transfer(uuid, text) to authenticated;
