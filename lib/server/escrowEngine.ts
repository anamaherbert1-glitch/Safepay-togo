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

export type PendingRechargeRecord = {
  reference_operateur: string;
  user_id: string;
  montant: number;
  operateur: "Flooz (Moov)" | "Mixx by Yas (Togocel)";
  telephone: string;
  statut: "EN_ATTENTE" | "CONFIRME" | "ECHOUE";
  aggregateur: "fedapay" | "cinetpay" | "sandbox_ussd";
  created_at: string;
  confirmed_at?: string;
};

type GlobalEscrowState = {
  rechargements: Map<string, PendingRechargeRecord>;
  disbursements: Map<string, { payout_reference: string; amount: number; phone: string; operator: string; created_at: string }>;
};

const g = globalThis as typeof globalThis & { __cyenooEscrowServer?: GlobalEscrowState };
if (!g.__cyenooEscrowServer) {
  g.__cyenooEscrowServer = {
    rechargements: new Map(),
    disbursements: new Map(),
  };
}

export function getServerEscrowMemory(): GlobalEscrowState {
  return g.__cyenooEscrowServer!;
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
  if (clean.startsWith("+")) return clean;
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
