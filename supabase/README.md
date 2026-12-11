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
10. `20261206120000_cyenoo_3layer_architecture.sql`
11. `20261206130000_cyenoo_admin_qr_and_rail_sync.sql`
12. `20261206140000_cyenoo_super_admin_dashboard.sql`

> Note : la migration #10 déploie l'architecture à 3 couches :
> - **Couche 1 (Opérateurs directs)** : Moov Flooz Direct + Yas Mixx Direct (collecte + payout)
> - **Couche 2 (Agrégateur licencié)** : InTouch Togo (bascule automatique de secours si Moov ou Yas tombe en panne) + expansion UEMOA (`BJ`, `CI`, `SN`)
> - **Couche 3 (Banque partenaire)** : Compte de cantonnement séquestre (`partner_bank_custody_accounts` & `bank_escrow_movements`) séparé des commissions Cyenoo.

## 2. Variables d'environnement requises (Vercel / .env.local)
- `NEXT_PUBLIC_SITE_URL` : URL publique du site (ex. `https://safepay-togo.vercel.app`)
- `NEXT_PUBLIC_SUPABASE_URL` : URL du projet Supabase
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` : Clé publique `anon` Supabase
- `SUPABASE_SERVICE_ROLE_KEY` : Clé `service_role` (côté serveur uniquement, pour `/api/wallet/recharge`, `/api/webhooks/payment`, `/api/escrow/auto-release`, `/api/escrow/disburse`, `/api/qr-transfer/*`, `/api/admin/infrastructure`)
- **Couche 1 (Direct)** : `MOOV_FLOOZ_API_URL`, `MOOV_FLOOZ_API_KEY`, `MOOV_FLOOZ_MERCHANT_ID`, `MOOV_FLOOZ_WEBHOOK_SECRET`, `YAS_MIXX_API_URL`, `YAS_MIXX_API_KEY`, `YAS_MIXX_MERCHANT_ID`, `YAS_MIXX_WEBHOOK_SECRET`
- **Couche 2 (InTouch Secours & UEMOA)** : `INTOUCH_API_URL`, `INTOUCH_AGENCY_CODE`, `INTOUCH_LOGIN_AGENT`, `INTOUCH_PASSWORD_AGENT`, `INTOUCH_PARTNER_ID`, `INTOUCH_WEBHOOK_SECRET`
- **Couche 3 (Banque Partenaire)** : `PARTNER_BANK_NAME`, `PARTNER_BANK_IBAN_MASKED`, `PARTNER_BANK_API_URL`, `PARTNER_BANK_API_KEY`
- **Agrégateurs complémentaires & HMAC** : `FEDAPAY_SECRET_KEY`, `FEDAPAY_WEBHOOK_SECRET`, `FEDAPAY_ENV`, `CINETPAY_SITE_ID`, `CINETPAY_APIKEY`, `CINETPAY_API_PASSWORD`, `CINETPAY_WEBHOOK_SECRET`, `CYENOO_WEBHOOK_SECRET`

## 3. Configuration Webhook Mobile Money
Configurez l'URL de notification webhook sur Moov Flooz, Yas Mixx, InTouch, FedaPay et/ou CinetPay :
- `https://<votre-domaine>/api/webhooks/payment`

C'est **l'unique point d'entrée** qui confirme un rechargement (`EN_ATTENTE` -> `CONFIRME`), crédite le portefeuille dans Postgres, enregistre le cantonnement bancaire et déclenche la notification utilisateur.
