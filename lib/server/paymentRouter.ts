import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProviderRailCode, RailLayer } from "./escrowEngine";

export type RailStatus = "active" | "degraded" | "down" | "standby";

export type PaymentRailState = {
  code:
    | "moov_flooz_direct"
    | "yas_mixx_direct"
    | "intouch_togo"
    | "partner_bank_escrow";
  label: string;
  layer: RailLayer;
  status: RailStatus;
  countries: string[];
  operators: string[];
  failover_target?: string | null;
  last_error?: string | null;
  updated_at: string;
};

export type PartnerBankCustodyState = {
  id: string;
  bank_name: string;
  account_reference: string;
  bceao_zone: string;
  cantonment_balance: number;
  locked_escrow_total: number;
  available_wallet_float: number;
  settlement_status: "RECONCILED" | "PENDING_SWEEP";
  last_reconciled_at: string;
};

export type CorridorChannelSpec = {
  country: "TG" | "BJ" | "CI" | "SN" | "BF" | "ML" | "NE";
  country_label: string;
  dial_code: string;
  primary_layer: RailLayer;
  intouch_service_codes: Record<string, string>;
  operators: string[];
};

export const WAEMU_EXPANSION_CORRIDORS: CorridorChannelSpec[] = [
  {
    country: "TG",
    country_label: "Togo",
    dial_code: "+228",
    primary_layer: "1_direct_operator",
    operators: ["Flooz (Moov)", "Mixx by Yas (Togocel)"],
    intouch_service_codes: {
      "Flooz (Moov)": "MOOVTG",
      "Mixx by Yas (Togocel)": "TMONEYTG",
    },
  },
  {
    country: "BJ",
    country_label: "Bénin",
    dial_code: "+229",
    primary_layer: "2_licensed_aggregator",
    operators: ["MTN MoMo", "Moov Money"],
    intouch_service_codes: {
      "MTN MoMo": "MTNBJ",
      "Moov Money": "MOOVBJ",
    },
  },
  {
    country: "CI",
    country_label: "Côte d'Ivoire",
    dial_code: "+225",
    primary_layer: "2_licensed_aggregator",
    operators: ["Orange Money", "MTN MoMo", "Moov Money", "Wave"],
    intouch_service_codes: {
      "Orange Money": "OMCI",
      "MTN MoMo": "MTNCI",
      "Moov Money": "MOOVCI",
      Wave: "WAVECI",
    },
  },
  {
    country: "SN",
    country_label: "Sénégal",
    dial_code: "+221",
    primary_layer: "2_licensed_aggregator",
    operators: ["Orange Money", "Wave", "Free Money"],
    intouch_service_codes: {
      "Orange Money": "OMSN",
      Wave: "WAVESN",
      "Free Money": "FREESN",
    },
  },
];

type GlobalInfraState = {
  rails: Map<string, PaymentRailState>;
  bankCustody: PartnerBankCustodyState;
};

const g = globalThis as typeof globalThis & { __cyenooInfra?: GlobalInfraState };

function initInfra(): GlobalInfraState {
  if (!g.__cyenooInfra) {
    const now = new Date().toISOString();
    const rails = new Map<string, PaymentRailState>([
      [
        "moov_flooz_direct",
        {
          code: "moov_flooz_direct",
          label: "Moov Flooz Direct (Togo)",
          layer: "1_direct_operator",
          status: "active",
          countries: ["TG"],
          operators: ["Flooz (Moov)"],
          failover_target: "intouch_togo",
          last_error: null,
          updated_at: now,
        },
      ],
      [
        "yas_mixx_direct",
        {
          code: "yas_mixx_direct",
          label: "Yas Mixx / T-Money Direct (Togo)",
          layer: "1_direct_operator",
          status: "active",
          countries: ["TG"],
          operators: ["Mixx by Yas (Togocel)"],
          failover_target: "intouch_togo",
          last_error: null,
          updated_at: now,
        },
      ],
      [
        "intouch_togo",
        {
          code: "intouch_togo",
          label: "InTouch Togo & UEMOA (Secours + Expansion)",
          layer: "2_licensed_aggregator",
          status: "active",
          countries: ["TG", "BJ", "CI", "SN", "BF", "ML", "NE"],
          operators: [
            "Flooz (Moov)",
            "Mixx by Yas (Togocel)",
            "MTN MoMo",
            "Moov Money",
            "Orange Money",
            "Wave",
            "Free Money",
          ],
          failover_target: null,
          last_error: null,
          updated_at: now,
        },
      ],
      [
        "partner_bank_escrow",
        {
          code: "partner_bank_escrow",
          label: "Banque Partenaire (Cantonnement Séquestre)",
          layer: "3_partner_bank",
          status: "active",
          countries: ["TG", "BJ", "CI", "SN"],
          operators: ["XOF Cantonment Trust"],
          failover_target: null,
          last_error: null,
          updated_at: now,
        },
      ],
    ]);

    g.__cyenooInfra = {
      rails,
      bankCustody: {
        id: "cyenoo_cantonment_main",
        bank_name: process.env.PARTNER_BANK_NAME || "Banque Partenaire UEMOA (Séquestre)",
        account_reference: process.env.PARTNER_BANK_IBAN_MASKED || "TG00-XXXX-ESCROW-001",
        bceao_zone: "UEMOA / XOF",
        cantonment_balance: 0,
        locked_escrow_total: 0,
        available_wallet_float: 0,
        settlement_status: "RECONCILED",
        last_reconciled_at: now,
      },
    };
  }
  return g.__cyenooInfra;
}

export function getInfraState(): GlobalInfraState {
  return initInfra();
}

export function setMemoryRailStatus(
  code: PaymentRailState["code"],
  status: RailStatus,
  reason?: string | null
): PaymentRailState | null {
  const infra = initInfra();
  const existing = infra.rails.get(code);
  if (!existing) return null;
  const updated: PaymentRailState = {
    ...existing,
    status,
    last_error: reason ?? (status === "active" ? null : existing.last_error),
    updated_at: new Date().toISOString(),
  };
  infra.rails.set(code, updated);
  return updated;
}

export async function syncRailsFromDb(supabaseAdmin: SupabaseClient | null) {
  if (!supabaseAdmin) return;
  try {
    const { data } = await supabaseAdmin
      .from("payment_rails")
      .select("code,status,last_error,updated_at");
    if (Array.isArray(data)) {
      const infra = initInfra();
      for (const row of data) {
        const cur = infra.rails.get(row.code);
        if (cur && row.status) {
          infra.rails.set(row.code, {
            ...cur,
            status: row.status as RailStatus,
            last_error: row.last_error ?? null,
            updated_at: row.updated_at || cur.updated_at,
          });
        }
      }
    }
    const { data: bankRow } = await supabaseAdmin
      .from("partner_bank_custody_accounts")
      .select("*")
      .eq("id", "cyenoo_cantonment_main")
      .maybeSingle();
    if (bankRow) {
      const infra = initInfra();
      infra.bankCustody = {
        id: bankRow.id,
        bank_name: bankRow.bank_name,
        account_reference: bankRow.account_reference,
        bceao_zone: bankRow.bceao_zone || "UEMOA / XOF",
        cantonment_balance: Number(bankRow.cantonment_balance || 0),
        locked_escrow_total: Number(bankRow.locked_escrow_total || 0),
        available_wallet_float: Number(bankRow.available_wallet_float || 0),
        settlement_status:
          bankRow.settlement_status === "PENDING_SWEEP" ? "PENDING_SWEEP" : "RECONCILED",
        last_reconciled_at: bankRow.last_reconciled_at || new Date().toISOString(),
      };
    }
  } catch {
    // Non-blocking if migration not yet applied on remote DB
  }
}

export function generateBankCustodyRef(prefix = "BNK"): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

function getAllowedExternalBaseUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.")
    ) {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export type CollectRouteInput = {
  reference: string;
  userId: string;
  amount: number;
  operateur: string;
  telephone: string;
  country?: string;
  origin: string;
  supabaseAdmin: SupabaseClient | null;
};

export type CollectRouteResult = {
  rail_layer: RailLayer;
  provider_rail: ProviderRailCode;
  failover_used: boolean;
  failover_reason: string | null;
  payment_url: string | null;
  bank_custody_ref: string;
};

export async function routeOperatorCollect(input: CollectRouteInput): Promise<CollectRouteResult> {
  await syncRailsFromDb(input.supabaseAdmin);
  const infra = initInfra();
  const country = (input.country || "TG").toUpperCase();
  const notifyUrl = `${input.origin}/api/webhooks/payment`;
  const bankCustodyRef = generateBankCustodyRef("BNK-IN");

  // Expansion countries (BJ, CI, SN, BF, ML, NE) route directly through Layer 2 InTouch WAEMU
  if (country !== "TG") {
    const corridor = WAEMU_EXPANSION_CORRIDORS.find((c) => c.country === country);
    const serviceCode = corridor?.intouch_service_codes[input.operateur] || "INTOUCH_WAEMU";
    await tryInTouchCollect({
      reference: input.reference,
      amount: input.amount,
      telephone: input.telephone,
      serviceCode,
      country,
      notifyUrl,
    });
    return {
      rail_layer: "2_licensed_aggregator",
      provider_rail: "intouch_waemu",
      failover_used: false,
      failover_reason: null,
      payment_url: null,
      bank_custody_ref: bankCustodyRef,
    };
  }

  // Layer 1 (Togo Direct Operators): Moov Flooz Direct or Yas Mixx Direct
  const isMoov = input.operateur.toLowerCase().includes("flooz") || input.operateur.toLowerCase().includes("moov");
  const primaryRailCode: "moov_flooz_direct" | "yas_mixx_direct" = isMoov
    ? "moov_flooz_direct"
    : "yas_mixx_direct";
  const primaryRail = infra.rails.get(primaryRailCode);
  const intouchRail = infra.rails.get("intouch_togo");

  const primaryHealthy = primaryRail?.status === "active";
  let failoverReason: string | null = primaryHealthy
    ? null
    : `${primaryRail?.label || primaryRailCode} indisponible (${primaryRail?.status || "down"}) -> bascule automatique sur InTouch Togo.`;

  // Try Layer 1 Direct Operator if healthy and direct credentials are configured
  if (primaryHealthy) {
    const directUrl = getAllowedExternalBaseUrl(
      isMoov ? process.env.MOOV_FLOOZ_API_URL : process.env.YAS_MIXX_API_URL
    );
    const directKey = isMoov ? process.env.MOOV_FLOOZ_API_KEY : process.env.YAS_MIXX_API_KEY;
    const merchantId = isMoov
      ? process.env.MOOV_FLOOZ_MERCHANT_ID
      : process.env.YAS_MIXX_MERCHANT_ID;

    if (directUrl && directKey) {
      const directRes = await fetch(`${directUrl}/collect`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${directKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          merchant_id: merchantId || undefined,
          reference: input.reference,
          amount: input.amount,
          currency: "XOF",
          phone: input.telephone,
          callback_url: notifyUrl,
          custody_account_ref: infra.bankCustody.account_reference,
        }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);

      if (directRes?.ok) {
        const directJson = await directRes.json().catch(() => ({}));
        return {
          rail_layer: "1_direct_operator",
          provider_rail: primaryRailCode,
          failover_used: false,
          failover_reason: null,
          payment_url: directJson?.payment_url || null,
          bank_custody_ref: bankCustodyRef,
        };
      }

      // Direct operator API failed or timed out -> automatic failover to Layer 2 InTouch Togo
      failoverReason = `Échec API directe ${primaryRail?.label || primaryRailCode} -> secours automatique InTouch Togo activé.`;
      setMemoryRailStatus(primaryRailCode, "degraded", failoverReason);
    } else if (!process.env.FEDAPAY_SECRET_KEY && !process.env.CINETPAY_APIKEY && !process.env.INTOUCH_API_URL) {
      // Preview / Sandbox without external keys: still reflect Layer 1 Direct when healthy
      return {
        rail_layer: "1_direct_operator",
        provider_rail: primaryRailCode,
        failover_used: false,
        failover_reason: null,
        payment_url: null,
        bank_custody_ref: bankCustodyRef,
      };
    }
  }

  // Layer 2 Automatic Failover: InTouch Togo
  if (intouchRail?.status !== "down") {
    const intouchService = isMoov ? "MOOVTG" : "TMONEYTG";
    const intouchAttempt = await tryInTouchCollect({
      reference: input.reference,
      amount: input.amount,
      telephone: input.telephone,
      serviceCode: intouchService,
      country: "TG",
      notifyUrl,
    });
    if (intouchAttempt.attempted && intouchAttempt.ok) {
      return {
        rail_layer: "2_licensed_aggregator",
        provider_rail: "intouch_togo",
        failover_used: Boolean(failoverReason),
        failover_reason: failoverReason,
        payment_url: intouchAttempt.paymentUrl,
        bank_custody_ref: bankCustodyRef,
      };
    }
    if (!process.env.FEDAPAY_SECRET_KEY && !process.env.CINETPAY_APIKEY) {
      return {
        rail_layer: "2_licensed_aggregator",
        provider_rail: "intouch_togo",
        failover_used: Boolean(failoverReason),
        failover_reason: failoverReason,
        payment_url: null,
        bank_custody_ref: bankCustodyRef,
      };
    }
  }

  // Legacy Aggregator Fallback (FedaPay / CinetPay if keys configured)
  const fedapaySecret = process.env.FEDAPAY_SECRET_KEY;
  if (fedapaySecret) {
    const base =
      process.env.FEDAPAY_ENV === "live"
        ? "https://api.fedapay.com/v1"
        : "https://sandbox-api.fedapay.com/v1";
    const fpRes = await fetch(`${base}/transactions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${fedapaySecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        description: `Recharge portefeuille Cyenoo ${input.reference}`,
        amount: input.amount,
        currency: { iso: "XOF" },
        callback_url: `${input.origin}/wallet`,
        custom_metadata: {
          reference_operateur: input.reference,
          user_id: input.userId,
          operateur: input.operateur,
          telephone: input.telephone,
        },
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    let paymentUrl: string | null = null;
    if (fpRes?.ok) {
      const fpJson = await fpRes.json().catch(() => ({}));
      const txToken = fpJson?.v1?.transaction?.payment_token || fpJson?.transaction?.payment_token;
      if (txToken) {
        paymentUrl =
          process.env.FEDAPAY_ENV === "live"
            ? `https://process.fedapay.com/${txToken}`
            : `https://sandbox-process.fedapay.com/${txToken}`;
      }
    }
    return {
      rail_layer: "2_licensed_aggregator",
      provider_rail: "fedapay",
      failover_used: Boolean(failoverReason),
      failover_reason: failoverReason,
      payment_url: paymentUrl,
      bank_custody_ref: bankCustodyRef,
    };
  }

  const cinetpayApiKey = process.env.CINETPAY_APIKEY;
  const cinetpaySiteId = process.env.CINETPAY_SITE_ID;
  if (cinetpayApiKey && cinetpaySiteId) {
    const channels = isMoov ? "MOOVTG" : "TMONEYTG";
    const cpRes = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey: cinetpayApiKey,
        site_id: cinetpaySiteId,
        transaction_id: input.reference,
        amount: input.amount,
        currency: "XOF",
        description: `Recharge portefeuille Cyenoo (${input.operateur})`,
        customer_phone_number: input.telephone,
        notify_url: notifyUrl,
        return_url: `${input.origin}/wallet`,
        channels,
        lang: "fr",
        metadata: JSON.stringify({
          reference_operateur: input.reference,
          user_id: input.userId,
          operateur: input.operateur,
        }),
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    let paymentUrl: string | null = null;
    if (cpRes?.ok) {
      const cpJson = await cpRes.json().catch(() => ({}));
      if (cpJson?.data?.payment_url) paymentUrl = cpJson.data.payment_url;
    }
    return {
      rail_layer: "2_licensed_aggregator",
      provider_rail: "cinetpay",
      failover_used: Boolean(failoverReason),
      failover_reason: failoverReason,
      payment_url: paymentUrl,
      bank_custody_ref: bankCustodyRef,
    };
  }

  return {
    rail_layer: failoverReason ? "2_licensed_aggregator" : "1_direct_operator",
    provider_rail: failoverReason ? "intouch_togo" : primaryRailCode,
    failover_used: Boolean(failoverReason),
    failover_reason: failoverReason,
    payment_url: null,
    bank_custody_ref: bankCustodyRef,
  };
}

export type PayoutRouteInput = {
  commandeId: string;
  payoutReference: string;
  amount: number;
  operateur: string;
  telephone: string;
  country?: string;
  supabaseAdmin: SupabaseClient | null;
};

export type PayoutRouteResult = {
  ok: boolean;
  error?: string;
  rail_layer: RailLayer;
  provider_rail: ProviderRailCode;
  failover_used: boolean;
  failover_reason: string | null;
  bank_custody_ref: string;
};

export async function routeOperatorPayout(input: PayoutRouteInput): Promise<PayoutRouteResult> {
  await syncRailsFromDb(input.supabaseAdmin);
  const infra = initInfra();
  const country = (input.country || "TG").toUpperCase();
  const bankCustodyRef = generateBankCustodyRef("BNK-OUT");

  // Regional expansion countries (BJ, CI, SN, BF, ML, NE) -> Layer 2 InTouch WAEMU
  if (country !== "TG") {
    const corridor = WAEMU_EXPANSION_CORRIDORS.find((c) => c.country === country);
    const serviceCode = corridor?.intouch_service_codes[input.operateur] || "INTOUCH_WAEMU";
    const res = await tryInTouchPayout({
      payoutReference: input.payoutReference,
      amount: input.amount,
      telephone: input.telephone,
      serviceCode,
      country,
    });
    if (res.attempted && !res.ok) {
      return {
        ok: false,
        error: "Échec du payout InTouch UEMOA.",
        rail_layer: "2_licensed_aggregator",
        provider_rail: "intouch_waemu",
        failover_used: false,
        failover_reason: null,
        bank_custody_ref: bankCustodyRef,
      };
    }
    return {
      ok: true,
      rail_layer: "2_licensed_aggregator",
      provider_rail: "intouch_waemu",
      failover_used: false,
      failover_reason: null,
      bank_custody_ref: bankCustodyRef,
    };
  }

  const isMoov = input.operateur.toLowerCase().includes("flooz") || input.operateur.toLowerCase().includes("moov");
  const primaryRailCode: "moov_flooz_direct" | "yas_mixx_direct" = isMoov
    ? "moov_flooz_direct"
    : "yas_mixx_direct";
  const primaryRail = infra.rails.get(primaryRailCode);
  const intouchRail = infra.rails.get("intouch_togo");

  const primaryHealthy = primaryRail?.status === "active";
  let failoverReason: string | null = primaryHealthy
    ? null
    : `${primaryRail?.label || primaryRailCode} indisponible (${primaryRail?.status || "down"}) -> payout basculé sur InTouch Togo.`;

  // Try Layer 1 Direct Operator Payout if healthy & configured
  if (primaryHealthy) {
    const directUrl = getAllowedExternalBaseUrl(
      isMoov ? process.env.MOOV_FLOOZ_API_URL : process.env.YAS_MIXX_API_URL
    );
    const directKey = isMoov ? process.env.MOOV_FLOOZ_API_KEY : process.env.YAS_MIXX_API_KEY;
    const merchantId = isMoov
      ? process.env.MOOV_FLOOZ_MERCHANT_ID
      : process.env.YAS_MIXX_MERCHANT_ID;

    if (directUrl && directKey) {
      const directRes = await fetch(`${directUrl}/payout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${directKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          merchant_id: merchantId || undefined,
          reference: input.payoutReference,
          commande_id: input.commandeId,
          amount: input.amount,
          currency: "XOF",
          phone: input.telephone,
          custody_account_ref: infra.bankCustody.account_reference,
        }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);

      if (directRes?.ok) {
        return {
          ok: true,
          rail_layer: "1_direct_operator",
          provider_rail: primaryRailCode,
          failover_used: false,
          failover_reason: null,
          bank_custody_ref: bankCustodyRef,
        };
      }
      failoverReason = `Échec payout direct ${primaryRail?.label || primaryRailCode} -> bascule automatique sur InTouch Togo.`;
      setMemoryRailStatus(primaryRailCode, "degraded", failoverReason);
    } else if (!process.env.FEDAPAY_SECRET_KEY && !process.env.CINETPAY_APIKEY && !process.env.INTOUCH_API_URL) {
      return {
        ok: true,
        rail_layer: "1_direct_operator",
        provider_rail: primaryRailCode,
        failover_used: false,
        failover_reason: null,
        bank_custody_ref: bankCustodyRef,
      };
    }
  }

  // Layer 2 InTouch Togo Failover
  if (intouchRail?.status !== "down") {
    const intouchAttempt = await tryInTouchPayout({
      payoutReference: input.payoutReference,
      amount: input.amount,
      telephone: input.telephone,
      serviceCode: isMoov ? "MOOVTG" : "TMONEYTG",
      country: "TG",
    });
    if (intouchAttempt.attempted) {
      if (intouchAttempt.ok) {
        return {
          ok: true,
          rail_layer: "2_licensed_aggregator",
          provider_rail: "intouch_togo",
          failover_used: Boolean(failoverReason),
          failover_reason: failoverReason,
          bank_custody_ref: bankCustodyRef,
        };
      }
    } else if (!process.env.FEDAPAY_SECRET_KEY && !process.env.CINETPAY_APIKEY) {
      return {
        ok: true,
        rail_layer: "2_licensed_aggregator",
        provider_rail: "intouch_togo",
        failover_used: Boolean(failoverReason),
        failover_reason: failoverReason,
        bank_custody_ref: bankCustodyRef,
      };
    }
  }

  // Secondary FedaPay / CinetPay fallback when keys are configured
  const fedapaySecret = process.env.FEDAPAY_SECRET_KEY;
  if (fedapaySecret) {
    const base =
      process.env.FEDAPAY_ENV === "live"
        ? "https://api.fedapay.com/v1"
        : "https://sandbox-api.fedapay.com/v1";
    const payoutRes = await fetch(`${base}/payouts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${fedapaySecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amount,
        currency: { iso: "XOF" },
        mode: isMoov ? "moov_tg" : "togocel",
        customer: {
          phone_number: {
            number: input.telephone,
            country: "TG",
          },
        },
        custom_metadata: {
          commande_id: input.commandeId,
          payout_reference: input.payoutReference,
        },
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (payoutRes && !payoutRes.ok) {
      return {
        ok: false,
        error: "Échec du transfert FedaPay vers le Mobile Money du bénéficiaire.",
        rail_layer: "2_licensed_aggregator",
        provider_rail: "fedapay",
        failover_used: Boolean(failoverReason),
        failover_reason: failoverReason,
        bank_custody_ref: bankCustodyRef,
      };
    }
    return {
      ok: true,
      rail_layer: "2_licensed_aggregator",
      provider_rail: "fedapay",
      failover_used: Boolean(failoverReason),
      failover_reason: failoverReason,
      bank_custody_ref: bankCustodyRef,
    };
  }

  const cinetpayApiKey = process.env.CINETPAY_APIKEY;
  const cinetpayPassword = process.env.CINETPAY_API_PASSWORD;
  if (cinetpayApiKey && cinetpayPassword) {
    const loginRes = await fetch("https://client.cinetpay.com/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        apikey: cinetpayApiKey,
        password: cinetpayPassword,
        lang: "fr",
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const loginJson = await loginRes?.json().catch(() => ({}));
    const token = loginJson?.data?.token;
    if (!token) {
      return {
        ok: false,
        error: "Authentification CinetPay Transfer échouée.",
        rail_layer: "2_licensed_aggregator",
        provider_rail: "cinetpay",
        failover_used: Boolean(failoverReason),
        failover_reason: failoverReason,
        bank_custody_ref: bankCustodyRef,
      };
    }
    const digits = input.telephone.replace(/^\+/, "");
    const prefix = digits.slice(0, 3);
    const local = digits.slice(3);
    const paymentMethod = isMoov ? "MOOVTG" : "TMONEYTG";
    const transferRes = await fetch(
      "https://client.cinetpay.com/v1/transfer/money/send/contact?lang=fr",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          token,
          data: JSON.stringify([
            {
              prefix,
              phone: local,
              amount: input.amount,
              client_transaction_id: input.payoutReference,
              payment_method: paymentMethod,
            },
          ]),
        }),
        signal: AbortSignal.timeout(8000),
      }
    ).catch(() => null);
    const transferJson = await transferRes?.json().catch(() => ({}));
    if (transferJson?.code !== 0) {
      return {
        ok: false,
        error: "Échec du transfert CinetPay vers le numéro Mobile Money.",
        rail_layer: "2_licensed_aggregator",
        provider_rail: "cinetpay",
        failover_used: Boolean(failoverReason),
        failover_reason: failoverReason,
        bank_custody_ref: bankCustodyRef,
      };
    }
    return {
      ok: true,
      rail_layer: "2_licensed_aggregator",
      provider_rail: "cinetpay",
      failover_used: Boolean(failoverReason),
      failover_reason: failoverReason,
      bank_custody_ref: bankCustodyRef,
    };
  }

  return {
    ok: true,
    rail_layer: failoverReason ? "2_licensed_aggregator" : "1_direct_operator",
    provider_rail: failoverReason ? "intouch_togo" : primaryRailCode,
    failover_used: Boolean(failoverReason),
    failover_reason: failoverReason,
    bank_custody_ref: bankCustodyRef,
  };
}

async function tryInTouchCollect(params: {
  reference: string;
  amount: number;
  telephone: string;
  serviceCode: string;
  country: string;
  notifyUrl: string;
}): Promise<{ attempted: boolean; ok: boolean; paymentUrl: string | null }> {
  const baseUrl = getAllowedExternalBaseUrl(process.env.INTOUCH_API_URL);
  const agencyCode = process.env.INTOUCH_AGENCY_CODE;
  const loginAgent = process.env.INTOUCH_LOGIN_AGENT;
  const passwordAgent = process.env.INTOUCH_PASSWORD_AGENT;

  if (!baseUrl || !agencyCode || !loginAgent || !passwordAgent) {
    return { attempted: false, ok: false, paymentUrl: null };
  }

  const res = await fetch(`${baseUrl}/apidist/sec/touchpayapi/${encodeURIComponent(agencyCode)}/transaction`, {
    method: "PUT",
    headers: {
      Authorization: `Basic ${Buffer.from(`${loginAgent}:${passwordAgent}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      idFromClient: params.reference,
      additionnalInfos: {
        recipientEmail: "wallet@cyenoo.app",
        recipientFirstName: "Client",
        recipientLastName: "Cyenoo",
        destinataire: params.telephone,
        country: params.country,
      },
      amount: params.amount,
      callback: params.notifyUrl,
      recipientNumber: params.telephone.replace(/^\+/, ""),
      serviceCode: params.serviceCode,
    }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);

  if (!res?.ok) return { attempted: true, ok: false, paymentUrl: null };
  const json = await res.json().catch(() => ({}));
  return { attempted: true, ok: true, paymentUrl: json?.payment_url || null };
}

async function tryInTouchPayout(params: {
  payoutReference: string;
  amount: number;
  telephone: string;
  serviceCode: string;
  country: string;
}): Promise<{ attempted: boolean; ok: boolean }> {
  const baseUrl = getAllowedExternalBaseUrl(process.env.INTOUCH_API_URL);
  const agencyCode = process.env.INTOUCH_AGENCY_CODE;
  const loginAgent = process.env.INTOUCH_LOGIN_AGENT;
  const passwordAgent = process.env.INTOUCH_PASSWORD_AGENT;

  if (!baseUrl || !agencyCode || !loginAgent || !passwordAgent) {
    return { attempted: false, ok: false };
  }

  const res = await fetch(`${baseUrl}/apidist/sec/touchpayapi/${encodeURIComponent(agencyCode)}/cashin`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${loginAgent}:${passwordAgent}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      idFromClient: params.payoutReference,
      amount: params.amount,
      recipientNumber: params.telephone.replace(/^\+/, ""),
      serviceCode: `PAIEMENT_${params.serviceCode}`,
      country: params.country,
      partner_id: process.env.INTOUCH_PARTNER_ID || undefined,
    }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);

  return { attempted: true, ok: Boolean(res?.ok) };
}
