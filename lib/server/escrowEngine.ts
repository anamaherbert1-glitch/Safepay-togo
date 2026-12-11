import crypto from "crypto";

// Ephemeral fallback secret for local preview if CYENOO_WEBHOOK_SECRET is unset
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");

function getServerSigningSecret(): string {
  return (
    process.env.CYENOO_WEBHOOK_SECRET ||
    process.env.CINETPAY_WEBHOOK_SECRET ||
    process.env.FEDAPAY_WEBHOOK_SECRET ||
    EPHEMERAL_FALLBACK_SECRET
  );
}

export function hmacSign(payload: string): string {
  return crypto.createHmac("sha256", getServerSigningSecret()).update(payload).digest("hex");
}

export function hmacVerify(payload: string, sig: string): boolean {
  if (!sig || !/^[a-f0-9]{64}$/i.test(sig)) return false;
  const expected = hmacSign(payload);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(sig, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export type RailLayer =
  | "1_direct_operator"
  | "2_licensed_aggregator"
  | "3_partner_bank";

export type ProviderRailCode =
  | "moov_flooz_direct"
  | "yas_mixx_direct"
  | "intouch_togo"
  | "intouch_waemu"
  | "fedapay"
  | "cinetpay"
  | "sandbox_ussd";

export type PendingRechargeRecord = {
  reference_operateur: string;
  user_id: string;
  montant: number;
  operateur: string;
  country?: string;
  telephone: string;
  statut: "EN_ATTENTE" | "CONFIRME" | "ECHOUE";
  aggregateur: ProviderRailCode;
  rail_layer?: RailLayer;
  failover_used?: boolean;
  failover_reason?: string | null;
  bank_custody_ref?: string | null;
  created_at: string;
  confirmed_at?: string;
};

export type DirectQrTransferStatus =
  | "EN_ATTENTE_SCAN"
  | "SCANNE_ATTENTE_BIOMETRIE"
  | "ENVOYE_DIRECT"
  | "ANNULE";

export type DirectQrTransferRecord = {
  id: string;
  transfer_code: string;
  sender_user_id: string;
  sender_phone: string;
  sender_name: string;
  recipient_phone: string;
  recipient_operator: "Flooz (Moov)" | "Mixx by Yas (Togocel)";
  montant: number;
  description: string;
  statut: DirectQrTransferStatus;
  scanned_by_user_id?: string | null;
  scanned_by_phone?: string | null;
  scanned_at?: string | null;
  payout_reference?: string | null;
  ussd_message?: string | null;
  confirmed_at?: string | null;
  created_at: string;
};

export type WebhookLogRecord = {
  id: string;
  created_at: string;
  operator: string;
  reference: string;
  processed_status: string;
  signature_ok: boolean;
  payload: Record<string, unknown>;
  headers_summary: Record<string, string>;
  replayed_count: number;
  last_replayed_at?: string | null;
};

export type ServerAuditRecord = {
  id: string;
  admin_id: string;
  admin_label: string;
  action: string;
  target_id: string;
  details: string;
  created_at: string;
};

export type ServerDisbursementRecord = {
  payout_reference: string;
  commande_id?: string;
  transaction_id?: string | null;
  amount: number;
  commission?: number;
  phone: string;
  operator: string;
  status?: "EN_ATTENTE" | "ENVOYE" | "ECHOUE" | "ENVOYE_MANUEL" | "ENVOYE_DIRECT";
  failure_reason?: string | null;
  manual_reference?: string | null;
  rail_layer?: RailLayer;
  provider_rail?: ProviderRailCode;
  failover_used?: boolean;
  failover_reason?: string | null;
  bank_custody_ref?: string | null;
  created_at: string;
  updated_at?: string;
};

type GlobalEscrowState = {
  rechargements: Map<string, PendingRechargeRecord>;
  disbursements: Map<string, ServerDisbursementRecord>;
  qrTransfers: Map<string, DirectQrTransferRecord>;
  webhookLogs: WebhookLogRecord[];
  adminAuditLogs: ServerAuditRecord[];
};

const g = globalThis as typeof globalThis & { __cyenooEscrowServer?: GlobalEscrowState };
if (!g.__cyenooEscrowServer) {
  g.__cyenooEscrowServer = {
    rechargements: new Map(),
    disbursements: new Map(),
    qrTransfers: new Map(),
    webhookLogs: [],
    adminAuditLogs: [],
  };
}

export function getServerEscrowMemory(): GlobalEscrowState {
  if (!g.__cyenooEscrowServer!.qrTransfers) g.__cyenooEscrowServer!.qrTransfers = new Map();
  if (!g.__cyenooEscrowServer!.webhookLogs) g.__cyenooEscrowServer!.webhookLogs = [];
  if (!g.__cyenooEscrowServer!.adminAuditLogs) g.__cyenooEscrowServer!.adminAuditLogs = [];
  return g.__cyenooEscrowServer!;
}

export function recordServerWebhookLog(log: WebhookLogRecord): void {
  const mem = getServerEscrowMemory();
  mem.webhookLogs.unshift(log);
  if (mem.webhookLogs.length > 500) {
    mem.webhookLogs.length = 500;
  }
}

export function pushServerAuditLog(entry: Omit<ServerAuditRecord, "id" | "created_at">): ServerAuditRecord {
  const mem = getServerEscrowMemory();
  const full: ServerAuditRecord = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    ...entry,
  };
  mem.adminAuditLogs.unshift(full);
  if (mem.adminAuditLogs.length > 500) {
    mem.adminAuditLogs.length = 500;
  }
  return full;
}

export function normalizeOperator(raw: string): "Flooz (Moov)" | "Mixx by Yas (Togocel)" | null {
  const s = raw.trim().toLowerCase();
  if (s.includes("flooz") || s.includes("moov")) return "Flooz (Moov)";
  if (s.includes("mixx") || s.includes("yas") || s.includes("tmoney") || s.includes("t-money") || s.includes("togocel")) {
    return "Mixx by Yas (Togocel)";
  }
  return null;
}

export function normalizePhoneE164(raw: string): string {
  const clean = raw.replace(/[^\d+]/g, "");
  if (!clean) return "";
  if (clean.startsWith("+")) return clean;
  if (clean.startsWith("00") && clean.length > 4) return `+${clean.slice(2)}`;
  if (clean.startsWith("228") && clean.length >= 11) return `+${clean}`;
  if (clean.length === 8) return `+228${clean}`;
  return `+${clean}`;
}

export function createSignedWebhookReceipt(record: PendingRechargeRecord) {
  const canonical = JSON.stringify({
    reference_operateur: record.reference_operateur,
    user_id: record.user_id,
    montant: record.montant,
    operateur: record.operateur,
    telephone: record.telephone,
    statut: record.statut,
    confirmed_at: record.confirmed_at || new Date().toISOString(),
  });
  return {
    payload: canonical,
    signature: hmacSign(canonical),
  };
}
