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
  description: string;
  seller_phone: string;
  seller_country: string;
  amount: number;
  commission: number;
  buyer_total: number;
  currency: string;
  status: string;
  recipient_operator: string;
  payment_source: string;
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
  created_at: string;
};

export type AdminDisputeItem = {
  id: string;
  transaction_id: string;
  opened_by_name: string;
  opened_by_phone: string;
  reason: string;
  description: string;
  status: string;
  resolution: string | null;
  created_at: string;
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
