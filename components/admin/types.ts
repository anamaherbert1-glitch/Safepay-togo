export type AdminSection = "overview" | "operations" | "mediation" | "growth" | "system";

export type AdminOverviewStats = {
  users_count: number;
  transactions_count: number;
  open_disputes: number;
  open_tickets: number;
  pending_withdrawals: number;
  volume_total: number;
  commissions_total: number;
  escrow_locked: number;
  wallet_balance: number;
  rechargements_count?: number;
  disbursements_count?: number;
};

export type TimeseriesPoint = {
  date: string;
  transaction_volume: number;
  safepay_revenue: number;
  transactions: number;
};

export type AdminUserItem = {
  id: string;
  full_name: string | null;
  phone: string;
  payout_operator?: string;
  payout_phone?: string;
  country: string;
  role: string;
  kyc_status: string;
  is_active: boolean;
  is_primary_session?: boolean;
  wallet_balance?: number;
  locked_balance?: number;
  created_at: string;
};

export type AdminTxItem = {
  id: string;
  commande_id?: string;
  description: string;
  buyer_user_id?: string | null;
  buyer_name?: string;
  buyer_phone?: string;
  seller_name?: string;
  seller_phone: string;
  seller_country: string;
  amount: number;
  commission: number;
  buyer_total: number;
  seller_net?: number;
  montant_bloque?: number;
  currency: string;
  status: string;
  escrow_statut?: string;
  recipient_operator: string;
  payout_operator?: string;
  payout_phone?: string;
  payout_reference?: string;
  payout_status?: string;
  provider_reference?: string | null;
  payment_source: string;
  expedie_at?: string | null;
  auto_release_at?: string | null;
  bank_custody_ref?: string | null;
  created_at: string;
  updated_at?: string | null;
};

export type AdminRechargeItem = {
  id: string;
  montant: number;
  operateur: string;
  telephone: string;
  statut: string;
  reference_operateur: string;
  provider_tx_id?: string | null;
  aggregateur?: string;
  rail_layer?: string;
  provider_rail?: string;
  failover_used?: boolean;
  failover_reason?: string | null;
  bank_custody_ref?: string | null;
  created_at: string;
  confirmed_at?: string | null;
};

export type AdminDisbursementItem = {
  id: string;
  commande_id: string;
  transaction_id: string;
  vendeur_telephone: string;
  vendeur_operateur: string;
  montant_brut: number;
  commission_cyenoo: number;
  montant_vendeur: number;
  payout_reference: string;
  statut: string;
  status?: string;
  reason?: string | null;
  failure_reason?: string | null;
  manual_reference?: string | null;
  rail_layer?: string;
  provider_rail?: string;
  failover_used?: boolean;
  failover_reason?: string | null;
  bank_custody_ref?: string | null;
  created_at: string;
  updated_at?: string | null;
};

export type AdminQrTransferItem = {
  id: string;
  transfer_code: string;
  sender_user_id: string;
  sender_phone: string;
  sender_name?: string | null;
  recipient_phone: string;
  recipient_operator: string;
  montant: number;
  description: string;
  statut: "EN_ATTENTE_SCAN" | "SCANNE_ATTENTE_BIOMETRIE" | "ENVOYE_DIRECT" | "ANNULE" | string;
  scanned_by_phone?: string | null;
  scanned_at?: string | null;
  payout_reference?: string | null;
  ussd_message?: string | null;
  confirmed_at?: string | null;
  created_at: string;
};

export type AdminWithdrawalItem = {
  id: string;
  user_name: string;
  phone: string;
  provider: string;
  amount: number;
  currency: string;
  status: string;
  created_at: string;
};

export type AdminLedgerItem = {
  id: string;
  entry_type: string;
  amount: number;
  balance_after: number;
  description: string;
  reference_id?: string | null;
  created_at: string;
};

export type AdminDisputeItem = {
  id: string;
  transaction_id: string;
  commande_id?: string;
  opened_by_name: string;
  opened_by_phone: string;
  category?: string;
  reason: string;
  description: string;
  evidence_url?: string | null;
  buyer_evidence_urls?: string[];
  seller_response?: string | null;
  seller_evidence_urls?: string[];
  evidence_rows?: Array<{ file_url?: string; url?: string; side?: string }>;
  montant_bloque?: number;
  split_buyer_amount?: number | null;
  split_seller_amount?: number | null;
  status: string;
  resolution: string | null;
  created_at: string;
};

export type AdminWebhookLogItem = {
  id: string;
  created_at: string;
  operator: string;
  reference: string;
  processed_status: string;
  signature_ok: boolean;
  payload: Record<string, unknown>;
  replayed_count?: number;
  last_replayed_at?: string | null;
};

export type AdminSupportTicket = {
  id: string;
  name: string;
  phone: string;
  message: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type AdminSupportMessage = {
  id: string;
  ticket_id: string;
  sender_type: string;
  message: string;
  created_at: string;
};

export type AdminNotificationItem = {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};

export type AdminFeatureFlag = {
  key: string;
  enabled: boolean;
};

export type AdminFeeSettings = {
  commission_percent: number;
  commission_fixed: number;
  fee_payer: "buyer" | "seller" | "split";
  minimum_fee: number;
  maximum_fee: number | null;
  version: number;
};

export type AdminAuditLog = {
  id: string;
  action: string;
  actor: string;
  details?: string;
  created_at: string;
};

export type AdminPaymentRail = {
  code: string;
  label: string;
  layer: "1_direct_operator" | "2_licensed_aggregator" | "3_partner_bank";
  status: "active" | "degraded" | "down" | "standby";
  countries: string[];
  operators: string[];
  failover_target?: string | null;
  last_error?: string | null;
  updated_at?: string;
};

export type AdminBankCustody = {
  id: string;
  bank_name: string;
  account_reference: string;
  bceao_zone: string;
  cantonment_balance: number;
  locked_escrow_total: number;
  available_wallet_float: number;
  settlement_status: string;
  last_reconciled_at: string;
};

export type AdminBankMovement = {
  id: string;
  movement_type: string;
  amount: number;
  commission_amount: number;
  reference: string;
  commande_id?: string | null;
  rail_layer?: string | null;
  provider_rail?: string | null;
  notes?: string | null;
  created_at: string;
};

export type AdminInfrastructureSummary = {
  rails: AdminPaymentRail[];
  bank_custody: AdminBankCustody;
  enterprise_balance: number;
  recent_movements: AdminBankMovement[];
};

export type AdminFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export function formatFcfa(amount: number | string | null | undefined): string {
  const n = Math.round(Number(amount || 0));
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n)} FCFA`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatSince(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diffMin = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (diffMin < 60) return `${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} h`;
  return `${Math.floor(diffH / 24)} j`;
}

export function isTodayIso(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function toOperatorCode(raw: string | null | undefined): "FLOOZ" | "YAS" {
  const s = String(raw || "").toLowerCase();
  if (s.includes("flooz") || s.includes("moov")) return "FLOOZ";
  return "YAS";
}

export function sanitizeCsvCell(raw: string | number): string {
  let str = String(raw ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
