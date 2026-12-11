-- Cyenoo V3: 3-Layer Payment & Legal Escrow Custody Architecture
-- Layer 1: Direct Operators (Moov Flooz + Yas Mixx) -> Collection & Payout
-- Layer 2: Licensed Aggregator (InTouch Togo Failover + BJ/CI/SN WAEMU Expansion)
-- Layer 3: Partner Bank (Legal Escrow Cantonment / Trust Account)

-- ============================================================================
-- 1. Payment Rails Status & Failover Registry
-- ============================================================================
create table if not exists public.payment_rails (
  code text primary key,
  label text not null,
  layer text not null check (layer in ('1_direct_operator', '2_licensed_aggregator', '3_partner_bank')),
  status text not null default 'active' check (status in ('active', 'degraded', 'down', 'standby')),
  countries text[] not null default array['TG'],
  operators text[] not null default '{}',
  failover_target text,
  last_error text,
  updated_at timestamptz not null default now()
);

insert into public.payment_rails (code, label, layer, status, countries, operators, failover_target)
values
  (
    'moov_flooz_direct',
    'Moov Flooz Direct (Togo)',
    '1_direct_operator',
    'active',
    array['TG'],
    array['Flooz (Moov)'],
    'intouch_togo'
  ),
  (
    'yas_mixx_direct',
    'Yas Mixx / T-Money Direct (Togo)',
    '1_direct_operator',
    'active',
    array['TG'],
    array['Mixx by Yas (Togocel)'],
    'intouch_togo'
  ),
  (
    'intouch_togo',
    'InTouch Togo & UEMOA (Secours + Expansion)',
    '2_licensed_aggregator',
    'active',
    array['TG', 'BJ', 'CI', 'SN', 'BF', 'ML', 'NE'],
    array['Flooz (Moov)', 'Mixx by Yas (Togocel)', 'MTN MoMo', 'Moov Money', 'Orange Money', 'Wave', 'Free Money'],
    null
  ),
  (
    'partner_bank_escrow',
    'Banque Partenaire (Cantonnement Séquestre)',
    '3_partner_bank',
    'active',
    array['TG', 'BJ', 'CI', 'SN'],
    array['XOF Cantonment Trust'],
    null
  )
on conflict (code) do update
  set label = excluded.label,
      layer = excluded.layer,
      countries = excluded.countries,
      operators = excluded.operators,
      failover_target = excluded.failover_target;

alter table public.payment_rails enable row level security;
drop policy if exists "payment_rails_admin_only" on public.payment_rails;
create policy "payment_rails_admin_only" on public.payment_rails
  for select to authenticated
  using (public.is_admin());

-- ============================================================================
-- 2. Layer 3: Partner Bank Legal Escrow Custody Account & Movements
-- ============================================================================
create table if not exists public.partner_bank_custody_accounts (
  id text primary key default 'cyenoo_cantonment_main',
  bank_name text not null default 'Banque Partenaire UEMOA (Séquestre BCEAO)',
  account_reference text not null default 'TG00-XXXX-ESCROW-001',
  bceao_zone text not null default 'UEMOA / XOF',
  cantonment_balance numeric not null default 0,
  locked_escrow_total numeric not null default 0,
  available_wallet_float numeric not null default 0,
  settlement_status text not null default 'RECONCILED' check (settlement_status in ('RECONCILED', 'PENDING_SWEEP')),
  last_reconciled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.partner_bank_custody_accounts (
  id, bank_name, account_reference, bceao_zone, cantonment_balance, locked_escrow_total, available_wallet_float
)
values (
  'cyenoo_cantonment_main',
  'Banque Partenaire UEMOA (Séquestre BCEAO)',
  'TG00-XXXX-ESCROW-001',
  'UEMOA / XOF',
  0,
  0,
  0
)
on conflict (id) do nothing;

alter table public.partner_bank_custody_accounts enable row level security;
drop policy if exists "partner_bank_custody_admin_only" on public.partner_bank_custody_accounts;
create policy "partner_bank_custody_admin_only" on public.partner_bank_custody_accounts
  for select to authenticated
  using (public.is_admin());

create table if not exists public.bank_escrow_movements (
  id uuid primary key default gen_random_uuid(),
  movement_type text not null check (
    movement_type in (
      'DEPOSIT_CANTONMENT',
      'ESCROW_SEGREGATION',
      'SELLER_PAYOUT_SETTLEMENT',
      'COMMISSION_SWEEP',
      'DISPUTE_RETURN'
    )
  ),
  amount numeric not null check (amount >= 0),
  commission_amount numeric not null default 0 check (commission_amount >= 0),
  reference text not null,
  rechargement_id uuid references public.rechargements(id),
  commande_id text,
  rail_layer text,
  provider_rail text,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists bank_escrow_movements_created_idx on public.bank_escrow_movements (created_at desc);

alter table public.bank_escrow_movements enable row level security;
drop policy if exists "bank_escrow_movements_admin_only" on public.bank_escrow_movements;
create policy "bank_escrow_movements_admin_only" on public.bank_escrow_movements
  for select to authenticated
  using (public.is_admin());

-- ============================================================================
-- 3. Additive Rail & Custody Metadata on Rechargements, Disbursements & Escrow
-- ============================================================================
alter table public.rechargements
  add column if not exists rail_layer text default '1_direct_operator',
  add column if not exists provider_rail text default 'moov_flooz_direct',
  add column if not exists failover_used boolean not null default false,
  add column if not exists failover_reason text,
  add column if not exists bank_custody_ref text;

-- Allow Togo + UEMOA expansion operators on rechargements cleanly
do $$
declare
  v_con record;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.rechargements'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%operateur%'
  loop
    execute format('alter table public.rechargements drop constraint if exists %I', v_con.conname);
  end loop;

  alter table public.rechargements
    add constraint rechargements_operateur_waemu_chk
    check (
      operateur in (
        'Flooz (Moov)',
        'Mixx by Yas (Togocel)',
        'MTN MoMo',
        'Moov Money',
        'Orange Money',
        'Wave',
        'Free Money',
        'Airtel Money'
      )
    );
exception when others then
  null;
end $$;

alter table public.disbursements
  add column if not exists rail_layer text default '1_direct_operator',
  add column if not exists provider_rail text default 'moov_flooz_direct',
  add column if not exists failover_used boolean not null default false,
  add column if not exists failover_reason text,
  add column if not exists bank_custody_ref text;

alter table public.transactions_escrow
  add column if not exists bank_custody_ref text;

-- ============================================================================
-- 4. Admin RPCs for 3-Layer Architecture Monitoring & Failover Controls
-- ============================================================================
create or replace function public.admin_infrastructure_summary()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_locked numeric := 0;
  v_avail numeric := 0;
  v_cantonment numeric := 0;
  v_bank public.partner_bank_custody_accounts;
  v_ent public.enterprise_account;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  select
    coalesce(sum(locked_balance), 0),
    coalesce(sum(balance), 0)
  into v_locked, v_avail
  from public.wallets;

  v_cantonment := v_locked + v_avail;

  update public.partner_bank_custody_accounts
  set cantonment_balance = v_cantonment,
      locked_escrow_total = v_locked,
      available_wallet_float = v_avail,
      last_reconciled_at = now(),
      updated_at = now()
  where id = 'cyenoo_cantonment_main';

  select * into v_bank from public.partner_bank_custody_accounts where id = 'cyenoo_cantonment_main' limit 1;
  select * into v_ent from public.enterprise_account where id = 'cyenoo_main' limit 1;

  return jsonb_build_object(
    'rails', coalesce((select jsonb_agg(r order by r.layer, r.code) from public.payment_rails r), '[]'::jsonb),
    'bank_custody', jsonb_build_object(
      'id', coalesce(v_bank.id, 'cyenoo_cantonment_main'),
      'bank_name', coalesce(v_bank.bank_name, 'Banque Partenaire UEMOA (Séquestre BCEAO)'),
      'account_reference', coalesce(v_bank.account_reference, 'TG00-XXXX-ESCROW-001'),
      'bceao_zone', coalesce(v_bank.bceao_zone, 'UEMOA / XOF'),
      'cantonment_balance', v_cantonment,
      'locked_escrow_total', v_locked,
      'available_wallet_float', v_avail,
      'settlement_status', coalesce(v_bank.settlement_status, 'RECONCILED'),
      'last_reconciled_at', coalesce(v_bank.last_reconciled_at, now())
    ),
    'enterprise_balance', coalesce(v_ent.solde, 0),
    'recent_movements', coalesce(
      (
        select jsonb_agg(m)
        from (
          select * from public.bank_escrow_movements order by created_at desc limit 20
        ) m
      ),
      '[]'::jsonb
    )
  );
end;
$function$;

revoke all on function public.admin_infrastructure_summary() from public, anon;
grant execute on function public.admin_infrastructure_summary() to authenticated;

create or replace function public.admin_set_payment_rail_status(
  p_code text,
  p_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_row public.payment_rails;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  if p_status not in ('active', 'degraded', 'down', 'standby') then
    raise exception 'invalid_rail_status';
  end if;

  update public.payment_rails
  set status = p_status,
      last_error = case when p_status = 'active' then null else nullif(trim(coalesce(p_reason, '')), '') end,
      updated_at = now()
  where code = trim(p_code)
  returning * into v_row;

  if not found then
    raise exception 'payment_rail_not_found';
  end if;

  begin
    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'payment_rail_status_updated',
      'payment_rail',
      v_row.code,
      jsonb_build_object('status', p_status, 'reason', p_reason)
    );
  exception when others then
    null;
  end;

  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.admin_set_payment_rail_status(text, text, text) from public, anon;
grant execute on function public.admin_set_payment_rail_status(text, text, text) to authenticated;

create or replace function public.admin_update_partner_bank(
  p_bank_name text,
  p_account_reference text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_row public.partner_bank_custody_accounts;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  if length(trim(coalesce(p_bank_name, ''))) < 3 or length(trim(coalesce(p_account_reference, ''))) < 4 then
    raise exception 'invalid_partner_bank_details';
  end if;

  update public.partner_bank_custody_accounts
  set bank_name = trim(p_bank_name),
      account_reference = trim(p_account_reference),
      last_reconciled_at = now(),
      updated_at = now()
  where id = 'cyenoo_cantonment_main'
  returning * into v_row;

  begin
    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    values (
      v_uid,
      'partner_bank_updated',
      'partner_bank_custody',
      'cyenoo_cantonment_main',
      jsonb_build_object('bank_name', v_row.bank_name, 'account_reference', v_row.account_reference)
    );
  exception when others then
    null;
  end;

  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.admin_update_partner_bank(text, text) from public, anon;
grant execute on function public.admin_update_partner_bank(text, text) to authenticated;

grant select on table public.payment_rails to authenticated;
grant select on table public.partner_bank_custody_accounts to authenticated;
grant select on table public.bank_escrow_movements to authenticated;
