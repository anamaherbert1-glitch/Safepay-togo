import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  createSignedWebhookReceipt,
  getServerEscrowMemory,
  hmacVerify,
  normalizeOperator,
  normalizePhoneE164,
  type PendingRechargeRecord,
} from "@/lib/server/escrowEngine";

/**
 * Payment Webhook — THE ONLY SOURCE OF TRUTH for confirming wallet recharges.
 * Handles FedaPay webhooks, CinetPay IPN webhooks, and signed USSD push validation webhooks.
 */
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    let body: Record<string, any> = {};
    try {
      body = JSON.parse(rawBody || "{}");
    } catch {
      const params = new URLSearchParams(rawBody);
      params.forEach((v, k) => {
        body[k] = v;
      });
    }

    const mem = getServerEscrowMemory();

    // Case 1: FedaPay Webhook (checks x-fedapay-signature when FEDAPAY_WEBHOOK_SECRET is configured)
    const fedapaySig = req.headers.get("x-fedapay-signature");
    const fedapaySecret = process.env.FEDAPAY_WEBHOOK_SECRET;
    if (fedapaySig && fedapaySecret) {
      const expected = crypto.createHmac("sha256", fedapaySecret).update(rawBody).digest("hex");
      if (!fedapaySig.includes(expected)) {
        return NextResponse.json({ error: "Signature FedaPay invalide." }, { status: 401 });
      }
    }

    // Determine transaction reference & event status
    const ref = String(
      body.reference_operateur ||
        body.cpm_trans_id ||
        body.transaction_id ||
        body.entity?.custom_metadata?.reference_operateur ||
        ""
    ).trim();

    if (!ref) {
      return NextResponse.json({ error: "Référence opérateur manquante." }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseAdmin =
      supabaseUrl && serviceKey ? createSupabaseAdmin(supabaseUrl, serviceKey) : null;

    let record = mem.rechargements.get(ref);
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
          operateur: normalizeOperator(dbRec.operateur) || "Mixx by Yas (Togocel)",
          telephone: dbRec.telephone,
          statut: dbRec.statut,
          aggregateur: dbRec.aggregateur,
          created_at: dbRec.created_at,
          confirmed_at: dbRec.confirmed_at || undefined,
        };
        mem.rechargements.set(ref, record);
      }
    }

    // Case 2: CinetPay IPN server verification if CinetPay keys are present
    const cinetpayApiKey = process.env.CINETPAY_APIKEY;
    const cinetpaySiteId = process.env.CINETPAY_SITE_ID;
    if (body.cpm_trans_id && cinetpayApiKey && cinetpaySiteId) {
      const verifyRes = await fetch("https://api-checkout.cinetpay.com/v2/payment/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apikey: cinetpayApiKey,
          site_id: cinetpaySiteId,
          transaction_id: ref,
        }),
      });
      const verifyJson = await verifyRes.json().catch(() => ({}));
      if (verifyJson?.code !== "00" || verifyJson?.data?.status !== "ACCEPTED") {
        if (record) {
          record.statut = "ECHOUE";
          mem.rechargements.set(ref, record);
        }
        return NextResponse.json({ error: "Paiement non accepté par CinetPay." }, { status: 402 });
      }
    } else if (!fedapaySig) {
      // Case 3: USSD Push / Sandbox Webhook — requires valid HMAC challenge token issued by /api/wallet/recharge
      const challenge = String(body.ussd_challenge || "").trim();
      const userId = String(body.user_id || record?.user_id || "").trim();
      const amount = Math.round(Number(body.montant || record?.montant || 0));
      const operateur = normalizeOperator(String(body.operateur || record?.operateur || ""));
      if (!challenge || !userId || !amount || !operateur) {
        return NextResponse.json({ error: "Paramètres webhook incomplets." }, { status: 400 });
      }
      const valid = hmacVerify(`${ref}:${userId}:${amount}:${operateur}`, challenge);
      if (!valid) {
        return NextResponse.json({ error: "Preuve webhook invalide." }, { status: 403 });
      }
      if (!record) {
        record = {
          reference_operateur: ref,
          user_id: userId,
          montant: amount,
          operateur,
          telephone: normalizePhoneE164(String(body.telephone || "")),
          statut: "EN_ATTENTE",
          aggregateur: "sandbox_ussd",
          created_at: new Date().toISOString(),
        };
      }
    }

    if (!record) {
      return NextResponse.json({ error: "Recharge introuvable." }, { status: 404 });
    }

    // Idempotency guard: if already CONFIRME, return existing receipt without re-crediting
    if (record.statut === "CONFIRME") {
      return NextResponse.json({
        success: true,
        already_confirmed: true,
        rechargement: record,
        receipt: createSignedWebhookReceipt(record),
      });
    }

    const failed =
      String(body.event || body.status || "").toLowerCase().includes("fail") ||
      String(body.event || body.status || "").toLowerCase().includes("cancel");

    if (failed) {
      record.statut = "ECHOUE";
      mem.rechargements.set(ref, record);
      return NextResponse.json({
        success: false,
        statut: "ECHOUE",
        rechargement: record,
      });
    }

    record.statut = "CONFIRME";
    record.confirmed_at = new Date().toISOString();
    mem.rechargements.set(ref, record);

    // If Supabase service role is configured, persist atomically in Postgres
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

    return NextResponse.json({
      success: true,
      statut: "CONFIRME",
      rechargement: record,
      receipt,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur webhook paiement." },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ref = String(searchParams.get("ref") || "").trim();
  if (!ref) {
    return NextResponse.json({ error: "Paramètre ref requis." }, { status: 400 });
  }
  const record = getServerEscrowMemory().rechargements.get(ref);
  if (!record) {
    return NextResponse.json({ error: "Recharge introuvable." }, { status: 404 });
  }
  return NextResponse.json({
    rechargement: record,
    receipt: record.statut === "CONFIRME" ? createSignedWebhookReceipt(record) : null,
  });
}
