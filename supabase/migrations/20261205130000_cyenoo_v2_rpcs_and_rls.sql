-- Cyenoo V2 Complete PostgreSQL Schema, RPCs & RLS for Supabase Transfer
-- Idempotent / Safe to run after earlier 20260825 / 20260913 / 20260914 / 20261205 migrations.

-- ============================================================================
-- 1. V2 Columns on transactions & disputes + disbursements table
-- ============================================================================
alter table public.transactions
  add column if not exists commande_id text,
  add column if not exists escrow_statut text default 'BLOQUE',
  add column if not exists expedie_at timestamptz,
  add column if not exists auto_release_at timestamptz,
  add column if not exists payout_reference text,
  add column if not exists payout_status text,
  add column if not exists payout_phone text,
  add column if not exists payout_operator text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'transactions_escrow_statut_chk') then
    alter table public.transactions add constraint transactions_escrow_statut_chk
      check (escrow_statut is null or escrow_statut in ('BLOQUE', 'EXPEDIE', 'LIBERE', 'LITIGE', 'REMBOURSE'));
  end if;
end $$;

create unique index if not exists transactions_commande_id_uq
  on public.transactions (commande_id) where commande_id is not null;

alter table public.disputes
  add column if not exists commande_id text,
  add column if not exists category text,
  add column if not exists evidence_url text;

create table if not exists public.disbursements (
  id uuid primary key default gen_random_uuid(),
  commande_id text not null unique,
  transaction_id uuid references public.transactions(id),
  payout_reference text not null unique,
  amount numeric not null check (amount >= 0),
  commission numeric not null default 0 check (commission >= 0),
  phone text not null,
  operator text not null,
  status text not null default 'ENVOYE',
  provider text not null default 'cinetpay',
  created_at timestamptz not null default now()
);

create index if not exists disbursements_tx_idx on public.disbursements (transaction_id);

-- ============================================================================
-- 2. RLS Policies for new V2 tables
-- ============================================================================
alter table public.rechargements enable row level security;
alter table public.transactions_escrow enable row level security;
alter table public.enterprise_account enable row level security;
alter table public.disbursements enable row level security;

drop policy if exists "rechargements_select_own" on public.rechargements;
create policy "rechargements_select_own" on public.rechargements
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "transactions_escrow_select_party" on public.transactions_escrow;
create policy "transactions_escrow_select_party" on public.transactions_escrow
  for select to authenticated
  using (acheteur_id = auth.uid() or vendeur_id = auth.uid() or public.is_admin());

drop policy if exists "disbursements_select_party" on public.disbursements;
create policy "disbursements_select_party" on public.disbursements
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.transactions t
      join public.accounts a on a.id = t.account_id
      where t.id = disbursements.transaction_id
        and (a.user_id = auth.uid() or t.seller_id = auth.uid())
    )
  );

drop policy if exists "enterprise_account_admin_only" on public.enterprise_account;
create policy "enterprise_account_admin_only" on public.enterprise_account
  for select to authenticated
  using (public.is_admin());

-- ============================================================================
-- 3. Operator normalization (Flooz & Mixx by Yas Togo)
-- ============================================================================
create or replace function public.normalize_mm_provider(p_provider text, p_country text default null)
returns text
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  v text := lower(trim(coalesce(p_provider, '')));
  v_country text := upper(trim(coalesce(p_country, '')));
  v_label text;
begin
  if v = '' then return null; end if;
  if v in ('carte bancaire', 'card', 'visa', 'mastercard', 'bank_card') then
    raise exception 'card_payments_disabled';
  end if;
  if v in ('mixx by yas (togocel)', 'mixx by yas', 'mixx', 'yas', 'mixx_tg', 't-money', 'tmoney', 'togocel', 'togocell') then
    return 'Mixx by Yas (Togocel)';
  end if;
  if v in ('flooz (moov)', 'flooz', 'moov money', 'moov', 'moov_tg') then
    return 'Flooz (Moov)';
  end if;
  if v in ('orange money', 'orange') then return 'Orange Money'; end if;
  if v in ('mtn momo', 'mtn', 'momo') then return 'MTN MoMo'; end if;
  if v in ('wave') then return 'Wave'; end if;
  if v in ('free money', 'free') then return 'Free Money'; end if;
  if v in ('airtel money', 'airtel') then return 'Airtel Money'; end if;

  select o.label into v_label
  from public.mm_operators o
  where o.is_active
    and (v_country = '' or o.country_code = v_country)
    and (
      lower(o.label) = v
      or lower(o.code) = v
      or exists (select 1 from unnest(o.provider_aliases) a where lower(a) = v)
    )
  order by o.sort_order
  limit 1;
  return v_label;
end;
$function$;

-- ============================================================================
-- 4. Account bootstrap & seller payout
-- ============================================================================
create or replace function public.bootstrap_user_account(
  p_role text default 'user',
  p_payout_operator text default null,
  p_payout_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_name text;
  v_country text;
  v_account_id uuid;
  v_wallet_id uuid;
  v_payout_op text;
  v_payout_ph text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select u.phone,
         coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), 'Utilisateur Cyenoo'),
         coalesce(nullif(upper(trim(u.raw_user_meta_data->>'country')), ''), 'TG'),
         coalesce(p_payout_operator, u.raw_user_meta_data->>'payout_operator', 'Mixx by Yas (Togocel)'),
         coalesce(nullif(trim(p_payout_phone), ''), nullif(trim(u.raw_user_meta_data->>'payout_phone'), ''), u.phone)
  into v_phone, v_name, v_country, v_payout_op, v_payout_ph
  from auth.users u
  where u.id = v_uid;

  v_payout_op := coalesce(public.normalize_mm_provider(v_payout_op, 'TG'), 'Mixx by Yas (Togocel)');

  insert into public.profiles (id, full_name, phone, country, role, phone_verified, payout_operator, payout_phone)
  values (v_uid, v_name, v_phone, v_country, coalesce(nullif(trim(p_role), ''), 'user'), true, v_payout_op, v_payout_ph)
  on conflict (id) do update set
    full_name = coalesce(nullif(trim(public.profiles.full_name), ''), excluded.full_name),
    phone = coalesce(public.profiles.phone, excluded.phone),
    country = coalesce(public.profiles.country, excluded.country),
    payout_operator = coalesce(excluded.payout_operator, public.profiles.payout_operator),
    payout_phone = coalesce(excluded.payout_phone, public.profiles.payout_phone),
    updated_at = now();

  select id into v_account_id from public.accounts where user_id = v_uid limit 1;
  if v_account_id is null then
    insert into public.accounts (user_id, name, phone, country, account_type, is_active, kyc_status)
    values (v_uid, v_name, v_phone, v_country, 'personal', true, 'verified')
    returning id into v_account_id;
  end if;

  select id into v_wallet_id from public.wallets where account_id = v_account_id limit 1;
  if v_wallet_id is null then
    insert into public.wallets (account_id, balance, locked_balance, currency)
    values (v_account_id, 0, 0, 'XOF')
    returning id into v_wallet_id;
  end if;

  return jsonb_build_object(
    'user_id', v_uid,
    'account_id', v_account_id,
    'wallet_id', v_wallet_id,
    'onboarding_complete', true
  );
end;
$function$;

revoke all on function public.bootstrap_user_account(text, text, text) from public, anon;
grant execute on function public.bootstrap_user_account(text, text, text) to authenticated;

create or replace function public.update_seller_payout(
  p_payout_operator text,
  p_payout_phone text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_op text;
  v_phone text := regexp_replace(coalesce(p_payout_phone, ''), '[^0-9+]', '', 'g');
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if length(v_phone) < 8 then raise exception 'invalid_payout_phone'; end if;
  v_op := coalesce(public.normalize_mm_provider(p_payout_operator, 'TG'), 'Mixx by Yas (Togocel)');
  update public.profiles
  set payout_operator = v_op, payout_phone = v_phone, updated_at = now()
  where id = v_uid;
  return jsonb_build_object('success', true, 'payout_operator', v_op, 'payout_phone', v_phone);
end;
$function$;

revoke all on function public.update_seller_payout(text, text) from public, anon;
grant execute on function public.update_seller_payout(text, text) to authenticated;

-- ============================================================================
-- 5. Prepaid Wallet Recharge Intent & Webhook Verification
-- ============================================================================
create or replace function public.create_recharge_intent(
  p_montant numeric,
  p_operateur text,
  p_telephone text,
  p_reference_operateur text,
  p_aggregateur text default 'cinetpay'
)
returns public.rechargements
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_account_id uuid;
  v_op text;
  v_existing public.rechargements;
  v_row public.rechargements;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_montant is null or p_montant < 100 then raise exception 'invalid_amount'; end if;
  v_op := public.normalize_mm_provider(p_operateur, 'TG');
  if v_op not in ('Flooz (Moov)', 'Mixx by Yas (Togocel)') then
    raise exception 'unsupported_operator';
  end if;

  select * into v_existing from public.rechargements
  where reference_operateur = trim(p_reference_operateur) limit 1;
  if found then return v_existing; end if;

  select id into v_account_id from public.accounts where user_id = v_uid and is_active = true limit 1;

  insert into public.rechargements (
    user_id, account_id, montant, operateur, telephone, statut, reference_operateur, aggregateur
  ) values (
    v_uid, v_account_id, round(p_montant, 2), v_op, trim(p_telephone), 'EN_ATTENTE',
    trim(p_reference_operateur), coalesce(nullif(trim(p_aggregateur), ''), 'cinetpay')
  )
  returning * into v_row;

  return v_row;
end;
$function$;

revoke all on function public.create_recharge_intent(numeric, text, text, text, text) from public, anon;
grant execute on function public.create_recharge_intent(numeric, text, text, text, text) to authenticated;

-- Idempotent status reader after /api/webhooks/payment settles the recharge via service_role.
-- Never credits an EN_ATTENTE recharge directly from the client.
create or replace function public.confirm_recharge_by_webhook(
  p_reference_operateur text,
  p_montant numeric default null,
  p_operateur text default null,
  p_telephone text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_rec public.rechargements;
  v_wallet public.wallets;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_rec from public.rechargements
  where reference_operateur = trim(p_reference_operateur) and user_id = v_uid
  limit 1;
  if not found then raise exception 'recharge_not_found'; end if;
  if v_rec.statut <> 'CONFIRME' then
    raise exception 'webhook_confirmation_required';
  end if;
  select w.* into v_wallet
  from public.wallets w
  join public.accounts a on a.id = w.account_id
  where a.user_id = v_uid
  limit 1;
  return jsonb_build_object(
    'success', true,
    'statut', v_rec.statut,
    'new_balance', coalesce(v_wallet.balance, 0),
    'message', format(
      'Votre portefeuille a été rechargé de %s F. Nouveau solde : %s F.',
      to_char(v_rec.montant, 'FM999G999G999'),
      to_char(coalesce(v_wallet.balance, 0), 'FM999G999G999')
    )
  );
end;
$function$;

revoke all on function public.confirm_recharge_by_webhook(text, numeric, text, text) from public, anon;
grant execute on function public.confirm_recharge_by_webhook(text, numeric, text, text) to authenticated;

-- ============================================================================
-- 6. Strict V2 Order Creation (Wallet Debit + Escrow Lock Immediately)
-- ============================================================================
create or replace function public.create_cyenoo_transaction(
  p_recipient_phone text,
  p_corridor_country text,
  p_recipient_operator text,
  p_payment_source text,
  p_description text,
  p_amount numeric,
  p_delivery_delay text default null,
  p_conditions text default null,
  p_buyer_operator text default null,
  p_provider_id uuid default null,
  p_payment_method_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_account_id uuid;
  v_wallet public.wallets;
  v_buyer_profile public.profiles;
  v_seller_profile public.profiles;
  v_country text;
  v_recipient_op text;
  v_phone text;
  v_amount numeric;
  v_pct numeric := 3;
  v_commission numeric;
  v_seller_net numeric;
  v_transaction_id uuid;
  v_commande_id text;
  v_payout_phone text;
  v_payout_op text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if lower(trim(coalesce(p_payment_source, 'wallet'))) <> 'wallet' then
    raise exception 'direct_mm_disabled_use_prepaid_wallet';
  end if;

  select * into v_buyer_profile from public.profiles where id = v_uid limit 1;
  if v_buyer_profile.id is null or not coalesce(v_buyer_profile.phone_verified, false) then
    raise exception 'otp_verification_required';
  end if;

  v_amount := round(coalesce(p_amount, 0), 2);
  if v_amount <= 0 then raise exception 'invalid_amount'; end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'description_required'; end if;

  v_country := public.assert_same_country_corridor(coalesce(p_corridor_country, 'TG'));
  v_recipient_op := public.normalize_mm_provider(p_recipient_operator, v_country);
  if v_recipient_op is null then raise exception 'unsupported_recipient_operator'; end if;

  v_phone := regexp_replace(trim(coalesce(p_recipient_phone, '')), '[^0-9+]', '', 'g');
  if length(v_phone) < 8 then raise exception 'invalid_recipient_phone'; end if;

  if regexp_replace(coalesce(v_buyer_profile.phone, ''), '[^0-9+]', '', 'g') = v_phone then
    raise exception 'self_transaction_not_allowed';
  end if;

  select id into v_account_id from public.accounts where user_id = v_uid and is_active = true limit 1;
  if v_account_id is null then raise exception 'active_account_not_found'; end if;

  select * into v_wallet from public.wallets where account_id = v_account_id for update;
  if v_wallet.id is null then raise exception 'wallet_not_found'; end if;
  if v_wallet.balance < v_amount then
    raise exception 'Solde insuffisant. Veuillez recharger votre portefeuille.';
  end if;

  select coalesce(commission_percent, 3) into v_pct
  from public.safepay_fee_settings where active = true limit 1;

  v_commission := round((v_amount * v_pct) / 100.0, 2);
  v_seller_net := greatest(0, v_amount - v_commission);

  select * into v_seller_profile from public.profiles
  where regexp_replace(coalesce(phone, ''), '[^0-9+]', '', 'g') = v_phone
  limit 1;

  if v_seller_profile.id = v_uid then
    raise exception 'self_transaction_not_allowed';
  end if;

  v_payout_phone := coalesce(nullif(trim(v_seller_profile.payout_phone), ''), v_phone);
  v_payout_op := coalesce(nullif(trim(v_seller_profile.payout_operator), ''), v_recipient_op);
  v_commande_id := '#CMD-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));

  -- Debit buyer wallet and lock funds in escrow atomically
  update public.wallets
  set balance = balance - v_amount,
      locked_balance = locked_balance + v_amount,
      updated_at = now()
  where id = v_wallet.id;

  insert into public.transactions (
    account_id, seller_id, seller_phone, seller_country, description, amount, commission, currency,
    status, escrow_statut, commande_id, delivery_delay, conditions,
    buyer_total, escrow_amount, seller_net, payment_source, recipient_operator,
    funding_status, corridor_country, payout_phone, payout_operator, payout_status
  ) values (
    v_account_id, v_seller_profile.id, v_phone, v_country, trim(p_description), v_amount, v_commission, 'XOF',
    'funded', 'BLOQUE', v_commande_id, nullif(trim(coalesce(p_delivery_delay, '')), ''),
    nullif(trim(coalesce(p_conditions, '')), ''), v_amount, v_amount, v_seller_net,
    'wallet', v_recipient_op, 'funded', v_country, v_payout_phone, v_payout_op, 'PENDING_VALIDATION'
  ) returning id into v_transaction_id;

  insert into public.transactions_escrow (
    commande_id, transaction_id, acheteur_id, vendeur_id, vendeur_telephone, vendeur_operateur,
    description, montant_total, montant_bloque, commission, montant_vendeur, statut, payout_status
  ) values (
    v_commande_id, v_transaction_id, v_uid, v_seller_profile.id, v_payout_phone, v_payout_op,
    trim(p_description), v_amount, v_amount, v_commission, v_seller_net, 'BLOQUE', 'PENDING_VALIDATION'
  );

  begin
    insert into public.wallet_ledger (
      account_id, wallet_id, entry_type, amount, balance_before, balance_after,
      locked_before, locked_after, description, reference_type, reference_id
    ) values (
      v_account_id, v_wallet.id, 'lock', v_amount, v_wallet.balance, v_wallet.balance - v_amount,
      v_wallet.locked_balance, v_wallet.locked_balance + v_amount,
      'Blocage escrow ' || v_commande_id || ' : ' || trim(p_description), 'transaction', v_transaction_id
    );
  exception when others then null;
  end;

  insert into public.transaction_status_history (transaction_id, from_status, to_status, changed_by, reason)
  values (v_transaction_id, null, 'funded', v_uid, 'Fonds bloqués en escrow (' || v_commande_id || ')');

  return v_transaction_id;
end;
$function$;

revoke all on function public.create_cyenoo_transaction(text, text, text, text, text, numeric, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.create_cyenoo_transaction(text, text, text, text, text, numeric, text, text, text, uuid, uuid) to authenticated;

-- ============================================================================
-- 7. Escrow Lifecycle RPCs: Shipped (72h timer), Release, Auto-Release, Dispute
-- ============================================================================
create or replace function public.mark_escrow_shipped(p_transaction_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_tx public.transactions;
  v_prof public.profiles;
  v_now timestamptz := now();
  v_auto timestamptz := now() + interval '72 hours';
  v_buyer_uid uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_tx from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'transaction_not_found'; end if;
  select * into v_prof from public.profiles where id = v_uid limit 1;
  select user_id into v_buyer_uid from public.accounts where id = v_tx.account_id limit 1;

  if not public.is_admin()
     and v_tx.seller_id is distinct from v_uid
     and regexp_replace(coalesce(v_tx.seller_phone, ''), '[^0-9+]', '', 'g') <> regexp_replace(coalesce(v_prof.phone, ''), '[^0-9+]', '', 'g')
  then
    raise exception 'only_seller_can_mark_shipped';
  end if;

  if coalesce(v_tx.escrow_statut, 'BLOQUE') <> 'BLOQUE' then
    raise exception 'invalid_escrow_state_for_shipping';
  end if;

  update public.transactions
  set status = 'delivered',
      escrow_statut = 'EXPEDIE',
      expedie_at = v_now,
      auto_release_at = v_auto,
      updated_at = v_now
  where id = v_tx.id;

  update public.transactions_escrow
  set statut = 'EXPEDIE',
      expedie_at = v_now,
      auto_release_at = v_auto,
      updated_at = v_now
  where transaction_id = v_tx.id;

  insert into public.transaction_status_history (transaction_id, from_status, to_status, changed_by, reason)
  values (v_tx.id, v_tx.status, 'delivered', v_uid, 'Colis expédié — décompte auto-validation 72h');

  if v_buyer_uid is not null then
    insert into public.notifications (user_id, title, message)
    values (v_buyer_uid, 'Commande expédiée', 'Votre commande ' || coalesce(v_tx.commande_id, '') || ' a été expédiée. Validation automatique dans 72 h.');
  end if;

  return jsonb_build_object('success', true, 'statut', 'EXPEDIE', 'auto_release_at', v_auto);
end;
$function$;

revoke all on function public.mark_escrow_shipped(uuid) from public, anon;
grant execute on function public.mark_escrow_shipped(uuid) to authenticated;

create or replace function public.release_escrow_payment(
  p_transaction_id uuid,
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
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_tx from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'transaction_not_found'; end if;
  select user_id into v_buyer_uid from public.accounts where id = v_tx.account_id limit 1;

  if not public.is_admin() and v_buyer_uid is distinct from v_uid then
    raise exception 'only_buyer_can_release_payment';
  end if;

  if coalesce(v_tx.escrow_statut, '') = 'LIBERE' or v_tx.status = 'completed' then
    return jsonb_build_object('success', true, 'already_released', true);
  end if;
  if coalesce(v_tx.escrow_statut, 'BLOQUE') not in ('BLOQUE', 'EXPEDIE') then
    raise exception 'escrow_cannot_be_released_in_current_state';
  end if;

  v_total := coalesce(v_tx.escrow_amount, v_tx.amount);
  v_comm := coalesce(v_tx.commission, round(v_total * 0.03, 2));
  v_net := greatest(0, v_total - v_comm);
  v_ref := coalesce(nullif(trim(p_payout_reference), ''), 'DISB-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 10)));

  select * into v_wallet from public.wallets where account_id = v_tx.account_id for update;
  if v_wallet.id is not null then
    update public.wallets
    set locked_balance = greatest(0, locked_balance - v_total),
        updated_at = now()
    where id = v_wallet.id;

    begin
      insert into public.wallet_ledger (
        account_id, wallet_id, entry_type, amount, balance_before, balance_after,
        locked_before, locked_after, description, reference_type, reference_id
      ) values (
        v_tx.account_id, v_wallet.id, 'release', v_total, v_wallet.balance, v_wallet.balance,
        v_wallet.locked_balance, greatest(0, v_wallet.locked_balance - v_total),
        'Escrow libéré vers vendeur (' || coalesce(v_tx.commande_id, '') || ')', 'transaction', v_tx.id
      );
    exception when others then null;
    end;
  end if;

  update public.enterprise_account
  set solde = solde + v_comm, updated_at = now()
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
      commission = v_comm,
      montant_vendeur = v_net,
      payout_reference = v_ref,
      payout_status = 'ENVOYE',
      updated_at = now()
  where transaction_id = v_tx.id;

  insert into public.disbursements (
    commande_id, transaction_id, payout_reference, amount, commission, phone, operator, status
  ) values (
    coalesce(v_tx.commande_id, v_tx.id::text), v_tx.id, v_ref, v_net, v_comm,
    coalesce(v_tx.payout_phone, v_tx.seller_phone),
    coalesce(v_tx.payout_operator, v_tx.recipient_operator, 'Mixx by Yas (Togocel)'),
    'ENVOYE'
  ) on conflict (commande_id) do nothing;

  insert into public.transaction_status_history (transaction_id, from_status, to_status, changed_by, reason)
  values (v_tx.id, v_tx.status, 'completed', v_uid, 'Paiement libéré au vendeur (Réf ' || v_ref || ')');

  if v_tx.seller_id is not null then
    insert into public.notifications (user_id, title, message)
    values (v_tx.seller_id, 'Paiement reçu', format('Fonds libérés : %s F envoyés sur votre numéro Mobile Money.', v_net));
  end if;

  return jsonb_build_object('success', true, 'payout_reference', v_ref, 'commission', v_comm, 'montant_vendeur', v_net);
end;
$function$;

revoke all on function public.release_escrow_payment(uuid, text) from public, anon;
grant execute on function public.release_escrow_payment(uuid, text) to authenticated;

create or replace function public.check_auto_release_escrow()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r record;
  v_count int := 0;
  v_wallet public.wallets;
  v_total numeric;
  v_comm numeric;
  v_net numeric;
  v_ref text;
begin
  for r in
    select * from public.transactions
    where escrow_statut = 'EXPEDIE' and auto_release_at is not null and auto_release_at <= now()
    for update
  loop
    v_total := coalesce(r.escrow_amount, r.amount);
    v_comm := coalesce(r.commission, round(v_total * 0.03, 2));
    v_net := greatest(0, v_total - v_comm);
    v_ref := 'AUTO72H-' || upper(substr(md5(r.id::text || clock_timestamp()::text), 1, 8));

    select * into v_wallet from public.wallets where account_id = r.account_id for update;
    if v_wallet.id is not null then
      update public.wallets
      set locked_balance = greatest(0, locked_balance - v_total), updated_at = now()
      where id = v_wallet.id;
    end if;

    update public.enterprise_account set solde = solde + v_comm, updated_at = now() where id = 'cyenoo_main';

    update public.transactions
    set status = 'completed', escrow_statut = 'LIBERE', payout_reference = v_ref,
        payout_status = 'AUTO_72H_RELEASED', updated_at = now()
    where id = r.id;

    update public.transactions_escrow
    set statut = 'LIBERE', montant_bloque = 0, payout_reference = v_ref,
        payout_status = 'AUTO_72H_RELEASED', updated_at = now()
    where transaction_id = r.id;

    insert into public.disbursements (
      commande_id, transaction_id, payout_reference, amount, commission, phone, operator, status
    ) values (
      coalesce(r.commande_id, r.id::text), r.id, v_ref, v_net, v_comm,
      coalesce(r.payout_phone, r.seller_phone),
      coalesce(r.payout_operator, r.recipient_operator, 'Mixx by Yas (Togocel)'),
      'AUTO_72H_RELEASED'
    ) on conflict (commande_id) do nothing;

    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('success', true, 'released_count', v_count);
end;
$function$;

revoke all on function public.check_auto_release_escrow() from public, anon;
grant execute on function public.check_auto_release_escrow() to authenticated, service_role;

create or replace function public.open_escrow_dispute(
  p_transaction_id uuid,
  p_category text,
  p_description text,
  p_evidence_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_tx public.transactions;
  v_buyer_uid uuid;
  v_dispute_id uuid;
  v_safe_img text := null;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_category not in ('Produits non reçus', 'Produits défectueux') then
    raise exception 'invalid_dispute_category';
  end if;
  if coalesce(trim(p_description), '') = '' then
    raise exception 'description_required';
  end if;
  if p_evidence_url is not null and (
    p_evidence_url ~* '^https?://' or p_evidence_url ~* '^data:image/(png|jpeg|jpg|webp);base64,'
  ) then
    v_safe_img := p_evidence_url;
  end if;

  select * into v_tx from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'transaction_not_found'; end if;
  select user_id into v_buyer_uid from public.accounts where id = v_tx.account_id limit 1;
  if v_buyer_uid is distinct from v_uid and v_tx.seller_id is distinct from v_uid and not public.is_admin() then
    raise exception 'not_transaction_party';
  end if;
  if coalesce(v_tx.escrow_statut, 'BLOQUE') not in ('BLOQUE', 'EXPEDIE') then
    raise exception 'dispute_not_allowed_in_current_state';
  end if;

  insert into public.disputes (
    transaction_id, commande_id, opened_by, category, reason, description, evidence_url, status
  ) values (
    v_tx.id, v_tx.commande_id, v_uid, p_category, p_category, trim(p_description), v_safe_img, 'open'
  ) returning id into v_dispute_id;

  update public.transactions set status = 'disputed', escrow_statut = 'LITIGE', updated_at = now() where id = v_tx.id;
  update public.transactions_escrow set statut = 'LITIGE', updated_at = now() where transaction_id = v_tx.id;

  insert into public.transaction_status_history (transaction_id, from_status, to_status, changed_by, reason)
  values (v_tx.id, v_tx.status, 'disputed', v_uid, 'Litige ouvert : ' || p_category);

  return jsonb_build_object('success', true, 'dispute_id', v_dispute_id);
end;
$function$;

revoke all on function public.open_escrow_dispute(uuid, text, text, text) from public, anon;
grant execute on function public.open_escrow_dispute(uuid, text, text, text) to authenticated;

-- ============================================================================
-- 8. Admin RPCs for V2 Monitoring, Enterprise Commissions & Dispute Resolution
-- ============================================================================
create or replace function public.admin_list_rechargements(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  return jsonb_build_object(
    'items',
    coalesce((select jsonb_agg(r) from (
      select * from public.rechargements order by created_at desc limit greatest(1, least(p_limit, 200))
    ) r), '[]'::jsonb)
  );
end;
$function$;

revoke all on function public.admin_list_rechargements(int) from public, anon;
grant execute on function public.admin_list_rechargements(int) to authenticated;

create or replace function public.admin_list_disbursements(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  return jsonb_build_object(
    'items',
    coalesce((select jsonb_agg(d) from (
      select * from public.disbursements order by created_at desc limit greatest(1, least(p_limit, 200))
    ) d), '[]'::jsonb)
  );
end;
$function$;

revoke all on function public.admin_list_disbursements(int) from public, anon;
grant execute on function public.admin_list_disbursements(int) to authenticated;

create or replace function public.admin_enterprise_summary()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_row public.enterprise_account;
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  select * into v_row from public.enterprise_account where id = 'cyenoo_main' limit 1;
  return jsonb_build_object(
    'id', coalesce(v_row.id, 'cyenoo_main'),
    'solde', coalesce(v_row.solde, 0),
    'currency', coalesce(v_row.currency, 'XOF'),
    'updated_at', v_row.updated_at
  );
end;
$function$;

revoke all on function public.admin_enterprise_summary() from public, anon;
grant execute on function public.admin_enterprise_summary() to authenticated;

create or replace function public.admin_resolve_dispute(
  p_dispute_id uuid,
  p_resolution text,
  p_resolution_action text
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
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  select * into v_disp from public.disputes where id = p_dispute_id for update;
  if not found then raise exception 'dispute_not_found'; end if;
  select * into v_tx from public.transactions where id = v_disp.transaction_id for update;
  if not found then raise exception 'transaction_not_found'; end if;
  select user_id into v_buyer_uid from public.accounts where id = v_tx.account_id limit 1;
  select * into v_wallet from public.wallets where account_id = v_tx.account_id for update;
  v_total := coalesce(v_tx.escrow_amount, v_tx.amount);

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
          v_tx.account_id, v_wallet.id, 'dispute_refund', v_total, v_wallet.balance, v_wallet.balance + v_total,
          v_wallet.locked_balance, greatest(0, v_wallet.locked_balance - v_total),
          'Remboursement litige vers portefeuille (' || coalesce(v_tx.commande_id, '') || ')', 'transaction', v_tx.id
        );
      exception when others then null;
      end;
    end if;

    update public.transactions set status = 'cancelled', escrow_statut = 'REMBOURSE', updated_at = now() where id = v_tx.id;
    update public.transactions_escrow set statut = 'REMBOURSE', montant_bloque = 0, updated_at = now() where transaction_id = v_tx.id;
    update public.disputes set status = 'resolved_buyer', resolution = trim(p_resolution), updated_at = now() where id = v_disp.id;

    if v_buyer_uid is not null then
      insert into public.notifications (user_id, title, message)
      values (v_buyer_uid, 'Litige remboursé', format('Votre portefeuille a été remboursé de %s F suite à la décision admin.', v_total));
    end if;

    return jsonb_build_object('success', true, 'status', 'resolved_buyer');
  elsif p_resolution_action = 'release_seller' then
    v_comm := coalesce(v_tx.commission, round(v_total * 0.03, 2));
    v_net := greatest(0, v_total - v_comm);
    v_ref := 'ADMIN-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 8));

    if v_wallet.id is not null then
      update public.wallets set locked_balance = greatest(0, locked_balance - v_total), updated_at = now() where id = v_wallet.id;
    end if;
    update public.enterprise_account set solde = solde + v_comm, updated_at = now() where id = 'cyenoo_main';
    update public.transactions set status = 'completed', escrow_statut = 'LIBERE', payout_reference = v_ref, payout_status = 'ENVOYE', updated_at = now() where id = v_tx.id;
    update public.transactions_escrow set statut = 'LIBERE', montant_bloque = 0, payout_reference = v_ref, payout_status = 'ENVOYE', updated_at = now() where transaction_id = v_tx.id;
    update public.disputes set status = 'resolved_seller', resolution = trim(p_resolution), updated_at = now() where id = v_disp.id;

    insert into public.disbursements (
      commande_id, transaction_id, payout_reference, amount, commission, phone, operator, status
    ) values (
      coalesce(v_tx.commande_id, v_tx.id::text), v_tx.id, v_ref, v_net, v_comm,
      coalesce(v_tx.payout_phone, v_tx.seller_phone),
      coalesce(v_tx.payout_operator, v_tx.recipient_operator, 'Mixx by Yas (Togocel)'),
      'ENVOYE'
    ) on conflict (commande_id) do nothing;

    return jsonb_build_object('success', true, 'status', 'resolved_seller', 'payout_reference', v_ref);
  else
    raise exception 'invalid_resolution_action';
  end if;
end;
$function$;

revoke all on function public.admin_resolve_dispute(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_dispute(uuid, text, text) to authenticated;

create or replace function public.admin_transaction_action(
  p_transaction_id uuid,
  p_action text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_tx public.transactions;
  v_wallet public.wallets;
  v_total numeric;
  v_comm numeric;
  v_net numeric;
  v_ref text;
begin
  if not public.is_admin() then raise exception 'admin_only'; end if;
  select * into v_tx from public.transactions where id = p_transaction_id for update;
  if not found then raise exception 'transaction_not_found'; end if;
  select * into v_wallet from public.wallets where account_id = v_tx.account_id for update;
  v_total := coalesce(v_tx.escrow_amount, v_tx.amount);

  if p_action in ('release_seller', 'complete', 'completed') then
    v_comm := coalesce(v_tx.commission, round(v_total * 0.03, 2));
    v_net := greatest(0, v_total - v_comm);
    v_ref := 'ADM-' || upper(substr(md5(v_tx.id::text || clock_timestamp()::text), 1, 8));
    if v_wallet.id is not null then
      update public.wallets set locked_balance = greatest(0, locked_balance - v_total), updated_at = now() where id = v_wallet.id;
    end if;
    update public.enterprise_account set solde = solde + v_comm, updated_at = now() where id = 'cyenoo_main';
    update public.transactions set status = 'completed', escrow_statut = 'LIBERE', payout_reference = v_ref, payout_status = 'ENVOYE', updated_at = now() where id = v_tx.id;
    update public.transactions_escrow set statut = 'LIBERE', montant_bloque = 0, payout_reference = v_ref, payout_status = 'ENVOYE', updated_at = now() where transaction_id = v_tx.id;
    insert into public.disbursements (commande_id, transaction_id, payout_reference, amount, commission, phone, operator, status)
    values (coalesce(v_tx.commande_id, v_tx.id::text), v_tx.id, v_ref, v_net, v_comm, coalesce(v_tx.payout_phone, v_tx.seller_phone), coalesce(v_tx.payout_operator, v_tx.recipient_operator, 'Mixx by Yas (Togocel)'), 'ENVOYE')
    on conflict (commande_id) do nothing;
    return jsonb_build_object('success', true, 'statut', 'LIBERE');
  elsif p_action in ('refund_buyer', 'cancel', 'cancelled') then
    if v_wallet.id is not null then
      update public.wallets set balance = balance + v_total, locked_balance = greatest(0, locked_balance - v_total), updated_at = now() where id = v_wallet.id;
    end if;
    update public.transactions set status = 'cancelled', escrow_statut = 'REMBOURSE', updated_at = now() where id = v_tx.id;
    update public.transactions_escrow set statut = 'REMBOURSE', montant_bloque = 0, updated_at = now() where transaction_id = v_tx.id;
    return jsonb_build_object('success', true, 'statut', 'REMBOURSE');
  else
    raise exception 'invalid_admin_transaction_action';
  end if;
end;
$function$;

revoke all on function public.admin_transaction_action(uuid, text, text) from public, anon;
grant execute on function public.admin_transaction_action(uuid, text, text) to authenticated;
