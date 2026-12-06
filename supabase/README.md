# Cyenoo / SafePay Togo — Supabase Integration & Transfer Guide

## 1. Migrations SQL à exécuter sur Supabase (dans l'ordre chronologique)
Exécutez `supabase db push` (ou exécutez dans le SQL Editor Supabase après le socle initial `profiles`, `accounts`, `wallets`, `transactions`, `disputes`, `notifications`) tous les fichiers de `supabase/migrations/` :
1. `20260825112000_security_hardening_idempotency_and_webhook.sql`
2. `20260825112500_lockdown_anon_security_definer_rpc_surface.sql`
3. `20260913190000_cyenoo_mm_escrow_architecture.sql`
4. `20260913192000_cyenoo_deposit_funds_transaction.sql`
5. `20260914120000_cyenoo_mm_multi_country_operators.sql`
6. `20261205120000_cyenoo_prepaid_wallet_escrow_v2.sql`
7. `20261205130000_cyenoo_v2_rpcs_and_rls.sql`
8. `20261205140000_cyenoo_direct_qr_transfers.sql`
9. `20261206100000_cyenoo_db_sync_and_admin_rpcs.sql`

> Note : la migration #9 synchronise les signatures RPC admin (`admin_resolve_dispute`, `admin_transaction_action`, `admin_list_disbursements`), élargit la contrainte `wallet_ledger.entry_type` et active la réplication Realtime sur les tables V2 (`rechargements`, `transactions_escrow`, `qr_transfers`, `disbursements`).

## 2. Variables d'environnement requises (Vercel / .env.local)
- `NEXT_PUBLIC_SITE_URL` : URL publique du site (ex. `https://safepay-togo.vercel.app`)
- `NEXT_PUBLIC_SUPABASE_URL` : URL du projet Supabase
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` : Clé publique `anon` Supabase
- `SUPABASE_SERVICE_ROLE_KEY` : Clé `service_role` (côté serveur uniquement, pour `/api/wallet/recharge`, `/api/webhooks/payment`, `/api/escrow/auto-release`, `/api/escrow/disburse`, `/api/qr-transfer/*`)
- `FEDAPAY_SECRET_KEY`, `FEDAPAY_WEBHOOK_SECRET`, `FEDAPAY_ENV` (`sandbox` ou `live`)
- `CINETPAY_SITE_ID`, `CINETPAY_APIKEY`, `CINETPAY_API_PASSWORD`, `CINETPAY_WEBHOOK_SECRET`
- `CYENOO_WEBHOOK_SECRET` : Secret HMAC-SHA256 serveur pour validation des webhooks USSD

## 3. Configuration Webhook Mobile Money
Configurez l'URL de notification webhook sur FedaPay et/ou CinetPay :
- `https://<votre-domaine>/api/webhooks/payment`

C'est **l'unique point d'entrée** qui confirme un rechargement (`EN_ATTENTE` -> `CONFIRME`), crédite le portefeuille dans Postgres et déclenche la notification utilisateur.
