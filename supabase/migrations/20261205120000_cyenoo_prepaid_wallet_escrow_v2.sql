-- Cyenoo V2: Prepaid Wallet + Strict Escrow Flow + Seller Direct Mobile Money Payout
-- Safe additive migration (IF NOT EXISTS / ON CONFLICT)

-- 1. Profile withdrawal fields for sellers ("Numéro de retrait : Flooz ou Yas")
alter table public.profiles
  add column if not exists payout_operator text,
  add column if not exists payout_phone text;

-- 2. Wallets default balance = 0
alter table public.wallets
  alter column balance set default 0,
  alter column locked_balance set default 0;

-- 3. Rechargements table (exclusively confirmed via webhook)
create table if not exists public.rechargements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  account_id uuid references public.accounts(id),
  montant numeric not null check (montant > 0),
  operateur text not null check (operateur in ('Flooz (Moov)', 'Mixx by Yas (Togocel)')),
  telephone text not null,
  statut text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE', 'CONFIRME', 'ECHOUE')),
  reference_operateur text not null unique,
  aggregateur text not null default 'cinetpay',
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists rechargements_user_idx on public.rechargements (user_id, created_at desc);
create index if not exists rechargements_ref_idx on public.rechargements (reference_operateur);

-- 4. Transactions Escrow table (strict state machine)
create table if not exists public.transactions_escrow (
  id uuid primary key default gen_random_uuid(),
  commande_id text not null unique,
  transaction_id uuid references public.transactions(id),
  acheteur_id uuid not null,
  vendeur_id uuid,
  vendeur_telephone text not null,
  vendeur_operateur text not null,
  description text not null,
  montant_total numeric not null check (montant_total > 0),
  montant_bloque numeric not null check (montant_bloque >= 0),
  commission numeric not null default 0 check (commission >= 0),
  montant_vendeur numeric not null check (montant_vendeur >= 0),
  statut text not null default 'BLOQUE' check (statut in ('BLOQUE', 'EXPEDIE', 'LIBERE', 'LITIGE', 'REMBOURSE')),
  expedie_at timestamptz,
  auto_release_at timestamptz,
  payout_reference text,
  payout_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transactions_escrow_buyer_idx on public.transactions_escrow (acheteur_id, created_at desc);
create index if not exists transactions_escrow_seller_idx on public.transactions_escrow (vendeur_telephone, created_at desc);
create index if not exists transactions_escrow_auto_idx on public.transactions_escrow (statut, auto_release_at);

-- 5. Cyenoo Enterprise Account for Commissions
create table if not exists public.enterprise_account (
  id text primary key default 'cyenoo_main',
  solde numeric not null default 0,
  currency text not null default 'XOF',
  updated_at timestamptz not null default now()
);

insert into public.enterprise_account (id, solde, currency)
values ('cyenoo_main', 0, 'XOF')
on conflict (id) do nothing;

-- 6. Disputes enhancements: category + photo evidence
alter table public.disputes
  add column if not exists category text,
  add column if not exists evidence_url text;

-- 7. Update fee settings default to 3% deducted from escrow on seller payout
update public.safepay_fee_settings
set commission_percent = 3,
    commission_fixed = 0,
    fee_payer = 'seller',
    minimum_fee = 0
where active = true;

-- 8. Restrict direct payment & premature cancellation
update public.app_settings
set value_boolean = false
where key in ('direct_mm_checkout_enabled', 'manual_withdrawals_enabled');
