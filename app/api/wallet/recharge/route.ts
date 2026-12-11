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
import { routeOperatorCollect, WAEMU_EXPANSION_CORRIDORS } from "@/lib/server/paymentRouter";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const userId = String(body.user_id || "").trim();
    const amount = Math.round(Number(body.montant || 0));
    const country = String(body.country || "TG").trim().toUpperCase();
    const rawOperateur = String(body.operateur || "").trim();
    const corridor = WAEMU_EXPANSION_CORRIDORS.find((c) => c.country === country);
    const operateur =
      country === "TG"
        ? normalizeOperator(rawOperateur)
        : corridor?.operators.find((op) => op.toLowerCase() === rawOperateur.toLowerCase()) ||
          normalizeOperator(rawOperateur) ||
          null;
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
        { error: "Opérateur Mobile Money non supporté pour ce corridor." },
        { status: 400 }
      );
    }
    const telephone = normalizePhoneE164(rawPhone);
    if (!/^\+\d{8,15}$/.test(telephone)) {
      return NextResponse.json({ error: "Numéro de téléphone invalide." }, { status: 400 });
    }

    const reference = `RCH-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const origin = new URL(req.url).origin;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseAdmin =
      supabaseUrl && serviceKey ? createSupabaseAdmin(supabaseUrl, serviceKey) : null;

    // 3-Layer Routing: Layer 1 Direct Operator -> Layer 2 InTouch Togo Failover / WAEMU -> Layer 3 Partner Bank Custody
    const route = await routeOperatorCollect({
      reference,
      userId,
      amount,
      operateur,
      telephone,
      country,
      origin,
      supabaseAdmin,
    });

    const record: PendingRechargeRecord = {
      reference_operateur: reference,
      user_id: userId,
      montant: amount,
      operateur,
      country,
      telephone,
      statut: "EN_ATTENTE",
      aggregateur: route.provider_rail,
      rail_layer: route.rail_layer,
      failover_used: route.failover_used,
      failover_reason: route.failover_reason,
      bank_custody_ref: route.bank_custody_ref,
      created_at: new Date().toISOString(),
    };

    getServerEscrowMemory().rechargements.set(reference, record);

    if (supabaseAdmin) {
      const { data: acc } = await supabaseAdmin
        .from("accounts")
        .select("id")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle();
      const { error: upsertErr } = await supabaseAdmin.from("rechargements").upsert(
        {
          user_id: userId,
          account_id: acc?.id ?? null,
          montant: amount,
          operateur,
          telephone,
          statut: "EN_ATTENTE",
          reference_operateur: reference,
          aggregateur: route.provider_rail,
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          failover_used: route.failover_used,
          failover_reason: route.failover_reason,
          bank_custody_ref: route.bank_custody_ref,
        },
        { onConflict: "reference_operateur" }
      );

      if (upsertErr) {
        // Fallback if V3 rail columns are not yet migrated on remote DB
        await supabaseAdmin.from("rechargements").upsert(
          {
            user_id: userId,
            account_id: acc?.id ?? null,
            montant: amount,
            operateur,
            telephone,
            statut: "EN_ATTENTE",
            reference_operateur: reference,
            aggregateur: route.provider_rail,
          },
          { onConflict: "reference_operateur" }
        );
      }
    }

    // Signed USSD webhook validation token (server-verifiable only by /api/webhooks/payment)
    const ussdAuthToken = hmacSign(`${reference}:${userId}:${amount}:${operateur}`);
    const railNote = route.failover_used
      ? `Bascule automatique vers InTouch Togo activée.`
      : route.rail_layer === "1_direct_operator"
        ? `Connexion directe opérateur (${operateur}).`
        : `Routage agréé InTouch (${country}).`;

    return NextResponse.json({
      success: true,
      statut: "EN_ATTENTE",
      reference_operateur: reference,
      montant: amount,
      operateur,
      country,
      telephone,
      aggregateur: route.provider_rail,
      rail_layer: route.rail_layer,
      provider_rail: route.provider_rail,
      failover_used: route.failover_used,
      failover_reason: route.failover_reason,
      bank_custody_ref: route.bank_custody_ref,
      payment_url: route.payment_url,
      ussd_challenge: ussdAuthToken,
      message: `Push USSD envoyé au ${telephone} via ${operateur}. ${railNote} En attente de confirmation par webhook.`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur lors de l'initiation de la recharge." },
      { status: 500 }
    );
  }
}
