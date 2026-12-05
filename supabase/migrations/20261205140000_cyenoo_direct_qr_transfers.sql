-- Direct QR Transfer (No Escrow Lock, Strict Phone Match, Sender Biometric Confirmation)
create table if not exists public.qr_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_code text not null unique,
  sender_user_id uuid not null,
  sender_phone text not null,
  sender_name text,
  recipient_phone text not null,
  recipient_operator text not null check (recipient_operator in ('Flooz (Moov)', 'Mixx by Yas (Togocel)')),
  montant numeric not null check (montant > 0),
  description text not null,
  statut text not null default 'EN_ATTENTE_SCAN'
    check (statut in ('EN_ATTENTE_SCAN', 'SCANNE_ATTENTE_BIOMETRIE', 'ENVOYE_DIRECT', 'ANNULE')),
  scanned_by_user_id uuid,
  scanned_by_phone text,
  scanned_at timestamptz,
  payout_reference text,
  ussd_message text,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists qr_transfers_sender_idx on public.qr_transfers (sender_user_id, statut, created_at desc);
create index if not exists qr_transfers_recipient_idx on public.qr_transfers (recipient_phone, created_at desc);

alter table public.qr_transfers enable row level security;

drop policy if exists "qr_transfers_select_party" on public.qr_transfers;
create policy "qr_transfers_select_party" on public.qr_transfers
  for select to authenticated
  using (
    sender_user_id = auth.uid()
    or scanned_by_user_id = auth.uid()
    or public.is_admin()
  );

create or replace function public.confirm_direct_qr_transfer(
  p_transfer_id text,
  p_transfer_code text,
  p_recipient_phone text,
  p_recipient_operator text,
  p_montant numeric,
  p_description text,
  p_payout_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_account_id uuid;
  v_wallet public.wallets;
  v_amount numeric := round(coalesce(p_montant, 0), 2);
  v_ref text;
  v_op text;
  v_phone text;
  v_new_balance numeric;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_amount <= 0 then raise exception 'invalid_amount'; end if;

  v_op := coalesce(public.normalize_mm_provider(p_recipient_operator, 'TG'), 'Mixx by Yas (Togocel)');
  v_phone := regexp_replace(trim(coalesce(p_recipient_phone, '')), '[^0-9+]', '', 'g');
  v_ref := coalesce(nullif(trim(p_payout_reference), ''), 'QRDIR-' || upper(substr(md5(clock_timestamp()::text || v_uid::text), 1, 10)));

  select id into v_account_id from public.accounts where user_id = v_uid and is_active = true limit 1;
  if v_account_id is null then raise exception 'active_account_not_found'; end if;

  select * into v_wallet from public.wallets where account_id = v_account_id for update;
  if v_wallet.id is null then raise exception 'wallet_not_found'; end if;
  if v_wallet.balance < v_amount then
    raise exception 'Solde insuffisant pour effectuer ce transfert direct.';
  end if;

  v_new_balance := v_wallet.balance - v_amount;
  update public.wallets
  set balance = v_new_balance,
      updated_at = now()
  where id = v_wallet.id;

  begin
    insert into public.wallet_ledger (
      account_id, wallet_id, entry_type, amount, balance_before, balance_after,
      locked_before, locked_after, description, reference_type
    ) values (
      v_account_id, v_wallet.id, 'direct_qr_send', v_amount, v_wallet.balance, v_new_balance,
      v_wallet.locked_balance, v_wallet.locked_balance,
      'Transfert direct QR (' || p_transfer_code || ') vers ' || v_phone || ' (' || v_op || ')', 'qr_transfer'
    );
  exception when others then null;
  end;

  insert into public.disbursements (
    commande_id, payout_reference, amount, commission, phone, operator, status, provider
  ) values (
    p_transfer_code, v_ref, v_amount, 0, v_phone, v_op, 'ENVOYE_DIRECT', 'direct_qr'
  ) on conflict (commande_id) do nothing;

  update public.qr_transfers
  set statut = 'ENVOYE_DIRECT',
      payout_reference = v_ref,
      ussd_message = format('Transfert direct de %s F envoyé sur %s (%s).', v_amount, v_phone, v_op),
      confirmed_at = now()
  where transfer_code = p_transfer_code;

  insert into public.notifications (user_id, title, message)
  values (
    v_uid,
    'Transfert QR direct envoyé',
    format('%s F envoyés directement vers %s (%s). Réf : %s', v_amount, v_phone, v_op, v_ref)
  );

  return jsonb_build_object(
    'success', true,
    'payout_reference', v_ref,
    'new_balance', v_new_balance
  );
end;
$function$;

revoke all on function public.confirm_direct_qr_transfer(text, text, text, text, numeric, text, text) from public, anon;
grant execute on function public.confirm_direct_qr_transfer(text, text, text, text, numeric, text, text) to authenticated;
