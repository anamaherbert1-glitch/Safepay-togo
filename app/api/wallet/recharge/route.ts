import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  hmacSign,
  normalizeOperator,
  normalizePhoneE164,
  type PendingRechargeRecord,
} from "@/lib/server/escrowEngine";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const userId = String(body.user_id || "").trim();
    const amount = Math.round(Number(body.montant || 0));
    const operateur = normalizeOperator(String(body.operateur || ""));
    const rawPhone = String(body.telephone || "").trim();
    const phoneVerified = Boolean(body.phone_verified);

    if (!userId) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }
    if (!phoneVerified) {
      return NextResponse.json(
        { error: "Votre numéro doit être vérifié par OTP avant d'utiliser le portefeuille." },
        { status: 403 }
      );
    }
    if (!Number.isFinite(amount) || amount < 100 || amount % 5 !== 0) {
      return NextResponse.json(
        { error: "Le montant de recharge doit être d'au moins 100 FCFA et multiple de 5." },
        { status: 400 }
      );
    }
    if (!operateur) {
      return NextResponse.json(
        { error: "Choisissez Flooz (Moov) ou Mixx by Yas (Togocel)." },
        { status: 400 }
      );
    }
    const telephone = normalizePhoneE164(rawPhone);
    if (!/^\+\d{8,15}$/.test(telephone)) {
      return NextResponse.json({ error: "Numéro de téléphone invalide." }, { status: 400 });
    }

    const reference = `RCH-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const cinetpayApiKey = process.env.CINETPAY_APIKEY;
    const cinetpaySiteId = process.env.CINETPAY_SITE_ID;
    const fedapaySecret = process.env.FEDAPAY_SECRET_KEY;

    let aggregateur: PendingRechargeRecord["aggregateur"] = "sandbox_ussd";
    let paymentUrl: string | null = null;

    const origin = new URL(req.url).origin;
    const notifyUrl = `${origin}/api/webhooks/payment`;

    if (fedapaySecret) {
      aggregateur = "fedapay";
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
          description: `Recharge portefeuille Cyenoo ${reference}`,
          amount,
          currency: { iso: "XOF" },
          callback_url: `${origin}/wallet`,
          custom_metadata: {
            reference_operateur: reference,
            user_id: userId,
            operateur,
            telephone,
          },
        }),
      }).catch(() => null);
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
    } else if (cinetpayApiKey && cinetpaySiteId) {
      aggregateur = "cinetpay";
      const channels = operateur === "Flooz (Moov)" ? "MOOVTG" : "TMONEYTG";
      const cpRes = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apikey: cinetpayApiKey,
          site_id: cinetpaySiteId,
          transaction_id: reference,
          amount,
          currency: "XOF",
          description: `Recharge portefeuille Cyenoo (${operateur})`,
          customer_phone_number: telephone,
          notify_url: notifyUrl,
          return_url: `${origin}/wallet`,
          channels,
          lang: "fr",
          metadata: JSON.stringify({
            reference_operateur: reference,
            user_id: userId,
            operateur,
          }),
        }),
      }).catch(() => null);
      if (cpRes?.ok) {
        const cpJson = await cpRes.json().catch(() => ({}));
        if (cpJson?.data?.payment_url) {
          paymentUrl = cpJson.data.payment_url;
        }
      }
    }

    const record: PendingRechargeRecord = {
      reference_operateur: reference,
      user_id: userId,
      montant: amount,
      operateur,
      telephone,
      statut: "EN_ATTENTE",
      aggregateur,
      created_at: new Date().toISOString(),
    };

    getServerEscrowMemory().rechargements.set(reference, record);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (supabaseUrl && serviceKey) {
      const admin = createSupabaseAdmin(supabaseUrl, serviceKey);
      const { data: acc } = await admin
        .from("accounts")
        .select("id")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle();
      await admin.from("rechargements").upsert(
        {
          user_id: userId,
          account_id: acc?.id ?? null,
          montant: amount,
          operateur,
          telephone,
          statut: "EN_ATTENTE",
          reference_operateur: reference,
          aggregateur,
        },
        { onConflict: "reference_operateur" }
      );
    }

    // Signed USSD webhook validation token (server-verifiable only by /api/webhooks/payment)
    const ussdAuthToken = hmacSign(`${reference}:${userId}:${amount}:${operateur}`);

    return NextResponse.json({
      success: true,
      statut: "EN_ATTENTE",
      reference_operateur: reference,
      montant: amount,
      operateur,
      telephone,
      aggregateur,
      payment_url: paymentUrl,
      ussd_challenge: ussdAuthToken,
      message: `Push USSD envoyé au ${telephone} via ${operateur}. En attente de confirmation par webhook.`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur lors de l'initiation de la recharge." },
      { status: 500 }
    );
  }
}
