import crypto from "crypto";
import { createClient as createSupabaseAdmin, type SupabaseClient } from "@supabase/supabase-js";
import {
  createSignedWebhookReceipt,
  getServerEscrowMemory,
  hmacVerify,
  normalizeOperator,
  normalizePhoneE164,
  recordServerWebhookLog,
  type PendingRechargeRecord,
  type WebhookLogRecord,
} from "@/lib/server/escrowEngine";
import { generateBankCustodyRef } from "@/lib/server/paymentRouter";

function verifyHmacHeader(rawBody: string, signatureHeader: string | null, secret: string | undefined): boolean {
  if (!signatureHeader || !secret) return false;
  const cleanSig = signatureHeader.replace(/^sha256=/i, "").trim();
  if (!/^[a-f0-9]{64}$/i.test(cleanSig)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(cleanSig, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function detectWebhookOperator(body: Record<string, any>, headers: Headers, record?: PendingRechargeRecord): string {
  if (headers.get("x-moov-signature")) return "FLOOZ";
  if (headers.get("x-yas-signature")) return "YAS";
  if (headers.get("x-intouch-signature")) return "INTOUCH";
  if (headers.get("x-fedapay-signature")) return "FEDAPAY";
  if (body.cpm_trans_id) return "CINETPAY";
  const raw = String(body.operateur || body.operator || record?.operateur || "").toLowerCase();
  if (raw.includes("flooz") || raw.includes("moov")) return "FLOOZ";
  if (raw.includes("yas") || raw.includes("mixx") || raw.includes("tmoney")) return "YAS";
  return "USSD";
}

async function persistWebhookLog(
  supabaseAdmin: SupabaseClient | null,
  log: WebhookLogRecord
) {
  recordServerWebhookLog(log);
  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from("webhook_logs").insert({
        id: log.id,
        operator: log.operator,
        reference: log.reference,
        processed_status: log.processed_status,
        signature_ok: log.signature_ok,
        payload: log.payload,
        headers_summary: log.headers_summary,
        replayed_count: log.replayed_count,
        created_at: log.created_at,
      } as never);
    } catch {
      // Non-blocking if migration #12 not yet applied
    }
  }
}

export async function processPaymentWebhook(input: {
  rawBody: string;
  headers: Headers;
  skipLogInsert?: boolean;
}): Promise<{ statusCode: number; body: Record<string, any>; log: WebhookLogRecord }> {
  const { rawBody, headers, skipLogInsert } = input;
  let body: Record<string, any> = {};
  try {
    body = JSON.parse(rawBody || "{}");
  } catch {
    const params = new URLSearchParams(rawBody);
    params.forEach((v, k) => {
      body[k] = v;
    });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseAdmin =
    supabaseUrl && serviceKey ? createSupabaseAdmin(supabaseUrl, serviceKey) : null;

  const mem = getServerEscrowMemory();

  const ref = String(
    body.reference_operateur ||
      body.idFromClient ||
      body.partner_transaction_id ||
      body.cpm_trans_id ||
      body.transaction_id ||
      body.entity?.custom_metadata?.reference_operateur ||
      ""
  ).trim();

  const moovSig = headers.get("x-moov-signature");
  const yasSig = headers.get("x-yas-signature");
  const intouchSig = headers.get("x-intouch-signature");
  const fedapaySig = headers.get("x-fedapay-signature");

  const headersSummary: Record<string, string> = {
    "content-type": headers.get("content-type") || "application/json",
    "x-moov-signature": moovSig ? "present" : "absent",
    "x-yas-signature": yasSig ? "present" : "absent",
    "x-intouch-signature": intouchSig ? "present" : "absent",
    "x-fedapay-signature": fedapaySig ? "present" : "absent",
  };

  let record = ref ? mem.rechargements.get(ref) : undefined;
  const detectedOperator = detectWebhookOperator(body, headers, record);

  const makeLog = (processedStatus: string, signatureOk: boolean): WebhookLogRecord => ({
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    operator: detectedOperator,
    reference: ref || "—",
    processed_status: processedStatus,
    signature_ok: signatureOk,
    payload: body,
    headers_summary: headersSummary,
    replayed_count: 0,
    last_replayed_at: null,
  });

  // Verify Direct Operator & Aggregator signatures
  let signatureOk = false;
  if (moovSig) {
    signatureOk = verifyHmacHeader(rawBody, moovSig, process.env.MOOV_FLOOZ_WEBHOOK_SECRET);
    if (!signatureOk) {
      const log = makeLog("REJETE_SIGNATURE", false);
      if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
      return { statusCode: 401, body: { error: "Signature Moov Flooz invalide." }, log };
    }
  } else if (yasSig) {
    signatureOk = verifyHmacHeader(rawBody, yasSig, process.env.YAS_MIXX_WEBHOOK_SECRET);
    if (!signatureOk) {
      const log = makeLog("REJETE_SIGNATURE", false);
      if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
      return { statusCode: 401, body: { error: "Signature Yas Mixx invalide." }, log };
    }
  } else if (intouchSig) {
    signatureOk = verifyHmacHeader(rawBody, intouchSig, process.env.INTOUCH_WEBHOOK_SECRET);
    if (!signatureOk) {
      const log = makeLog("REJETE_SIGNATURE", false);
      if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
      return { statusCode: 401, body: { error: "Signature InTouch invalide." }, log };
    }
  } else if (fedapaySig && process.env.FEDAPAY_WEBHOOK_SECRET) {
    signatureOk = verifyHmacHeader(rawBody, fedapaySig, process.env.FEDAPAY_WEBHOOK_SECRET);
    if (!signatureOk) {
      const log = makeLog("REJETE_SIGNATURE", false);
      if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
      return { statusCode: 401, body: { error: "Signature FedaPay invalide." }, log };
    }
  }

  if (!ref) {
    const log = makeLog("REF_MANQUANTE", signatureOk);
    if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
    return { statusCode: 400, body: { error: "Référence opérateur manquante." }, log };
  }

  if (!record && supabaseAdmin) {
    const { data: dbRec } = await supabaseAdmin
      .from("rechargements")
      .select("*")
      .eq("reference_operateur", ref)
      .maybeSingle();
    if (dbRec) {
      record = {
        reference_operateur: dbRec.reference_operateur,
        user_id: dbRec.user_id,
        montant: Number(dbRec.montant),
        operateur: normalizeOperator(dbRec.operateur) || dbRec.operateur || "Mixx by Yas (Togocel)",
        telephone: dbRec.telephone,
        statut: dbRec.statut,
        aggregateur: dbRec.provider_rail || dbRec.aggregateur || "intouch_togo",
        rail_layer: dbRec.rail_layer || "1_direct_operator",
        failover_used: Boolean(dbRec.failover_used),
        failover_reason: dbRec.failover_reason || null,
        bank_custody_ref: dbRec.bank_custody_ref || null,
        created_at: dbRec.created_at,
        confirmed_at: dbRec.confirmed_at || undefined,
      };
      mem.rechargements.set(ref, record);
    }
  }

  const cinetpayApiKey = process.env.CINETPAY_APIKEY;
  const cinetpaySiteId = process.env.CINETPAY_SITE_ID;
  const hasVerifiedProviderSig = Boolean(moovSig || yasSig || intouchSig || fedapaySig);

  if (body.cpm_trans_id && cinetpayApiKey && cinetpaySiteId) {
    const verifyRes = await fetch("https://api-checkout.cinetpay.com/v2/payment/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey: cinetpayApiKey,
        site_id: cinetpaySiteId,
        transaction_id: ref,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const verifyJson = await verifyRes.json().catch(() => ({}));
    if (verifyJson?.code !== "00" || verifyJson?.data?.status !== "ACCEPTED") {
      if (record) {
        record.statut = "ECHOUE";
        mem.rechargements.set(ref, record);
      }
      const log = makeLog("ECHOUE", false);
      if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
      return { statusCode: 402, body: { error: "Paiement non accepté par CinetPay." }, log };
    }
    signatureOk = true;
  } else if (!hasVerifiedProviderSig) {
    const challenge = String(body.ussd_challenge || "").trim();
    const userId = String(body.user_id || record?.user_id || "").trim();
    const amount = Math.round(Number(body.montant || record?.montant || 0));
    const operateur =
      normalizeOperator(String(body.operateur || record?.operateur || "")) ||
      String(body.operateur || record?.operateur || "");
    if (!challenge || !userId || !amount || !operateur) {
      const log = makeLog("PARAMETRES_INCOMPLETS", false);
      if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
      return { statusCode: 400, body: { error: "Paramètres webhook incomplets." }, log };
    }
    const valid = hmacVerify(`${ref}:${userId}:${amount}:${operateur}`, challenge);
    if (!valid) {
      const log = makeLog("REJETE_SIGNATURE", false);
      if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
      return { statusCode: 403, body: { error: "Preuve webhook invalide." }, log };
    }
    signatureOk = true;
    if (!record) {
      record = {
        reference_operateur: ref,
        user_id: userId,
        montant: amount,
        operateur,
        telephone: normalizePhoneE164(String(body.telephone || "")),
        statut: "EN_ATTENTE",
        aggregateur: "sandbox_ussd",
        rail_layer: "1_direct_operator",
        bank_custody_ref: generateBankCustodyRef("BNK-IN"),
        created_at: new Date().toISOString(),
      };
    }
  } else {
    signatureOk = true;
  }

  if (!record) {
    const log = makeLog("RECHARGE_INTROUVABLE", signatureOk);
    if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
    return { statusCode: 404, body: { error: "Recharge introuvable." }, log };
  }

  if (record.statut === "CONFIRME") {
    const log = makeLog("DEJA_CONFIRME", signatureOk);
    if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
    return {
      statusCode: 200,
      body: {
        success: true,
        already_confirmed: true,
        rechargement: record,
        receipt: createSignedWebhookReceipt(record),
      },
      log,
    };
  }

  const statusStr = String(body.event || body.status || "").toLowerCase();
  const failed = statusStr.includes("fail") || statusStr.includes("cancel") || statusStr.includes("reject");

  if (failed) {
    record.statut = "ECHOUE";
    mem.rechargements.set(ref, record);
    if (supabaseAdmin) {
      await supabaseAdmin
        .from("rechargements")
        .update({ statut: "ECHOUE" })
        .eq("reference_operateur", ref)
        .neq("statut", "CONFIRME");
    }
    const log = makeLog("ECHOUE", signatureOk);
    if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);
    return {
      statusCode: 200,
      body: {
        success: false,
        statut: "ECHOUE",
        rechargement: record,
      },
      log,
    };
  }

  record.statut = "CONFIRME";
  record.confirmed_at = new Date().toISOString();
  record.bank_custody_ref = record.bank_custody_ref || generateBankCustodyRef("BNK-IN");
  mem.rechargements.set(ref, record);

  if (supabaseAdmin) {
    const { data: existing } = await supabaseAdmin
      .from("rechargements")
      .select("*")
      .eq("reference_operateur", ref)
      .maybeSingle();

    if (existing && existing.statut !== "CONFIRME") {
      await supabaseAdmin
        .from("rechargements")
        .update({ statut: "CONFIRME", confirmed_at: record.confirmed_at })
        .eq("id", existing.id);

      const { data: account } = await supabaseAdmin
        .from("accounts")
        .select("id")
        .eq("user_id", record.user_id)
        .maybeSingle();

      if (account) {
        const { data: wallet } = await supabaseAdmin
          .from("wallets")
          .select("*")
          .eq("account_id", account.id)
          .maybeSingle();

        if (wallet) {
          const oldBalance = Number(wallet.balance || 0);
          const newBalance = oldBalance + record.montant;
          await supabaseAdmin
            .from("wallets")
            .update({ balance: newBalance, updated_at: record.confirmed_at })
            .eq("id", wallet.id);

          await supabaseAdmin.from("wallet_ledger").insert({
            account_id: account.id,
            wallet_id: wallet.id,
            entry_type: "deposit",
            amount: record.montant,
            balance_before: oldBalance,
            balance_after: newBalance,
            locked_before: Number(wallet.locked_balance || 0),
            locked_after: Number(wallet.locked_balance || 0),
            description: `Rechargement ${record.operateur} (${ref})`,
            reference_type: "rechargement",
            reference_id: existing.id,
          });

          try {
            await supabaseAdmin.from("bank_escrow_movements").insert({
              movement_type: "DEPOSIT_CANTONMENT",
              amount: record.montant,
              commission_amount: 0,
              reference: record.bank_custody_ref,
              rechargement_id: existing.id,
              rail_layer: record.rail_layer || "1_direct_operator",
              provider_rail: record.aggregateur || "moov_flooz_direct",
              notes: `Cantonnement bancaire suite recharge ${record.operateur} (${ref})`,
            });
          } catch {
            // Non-blocking
          }

          await supabaseAdmin.from("notifications").insert({
            user_id: record.user_id,
            title: "Portefeuille rechargé",
            message: `Votre portefeuille a été rechargé de ${record.montant.toLocaleString("fr-FR")} F. Nouveau solde : ${newBalance.toLocaleString("fr-FR")} F.`,
          });
        }
      }
    }
  }

  const receipt = createSignedWebhookReceipt(record);
  const log = makeLog("CONFIRME", signatureOk);
  if (!skipLogInsert) await persistWebhookLog(supabaseAdmin, log);

  return {
    statusCode: 200,
    body: {
      success: true,
      statut: "CONFIRME",
      rechargement: record,
      receipt,
    },
    log,
  };
}
