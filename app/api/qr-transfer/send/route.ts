import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  normalizeOperator,
  normalizePhoneE164,
  type DirectQrTransferRecord,
} from "@/lib/server/escrowEngine";
import { routeOperatorPayout } from "@/lib/server/paymentRouter";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const recipientPhone = normalizePhoneE164(String(body.recipient_phone || ""));
    const recipientName = String(body.recipient_name || "Destinataire Cyenoo").trim().slice(0, 80);
    const recipientOperator =
      normalizeOperator(String(body.recipient_operator || "")) || "Mixx by Yas (Togocel)";
    const montant = Math.round(Number(body.montant || 0));
    const description = String(body.description || "Envoi direct QR").trim().slice(0, 140);

    if (!/^\+\d{8,15}$/.test(recipientPhone)) {
      return NextResponse.json({ error: "Numéro du destinataire invalide." }, { status: 400 });
    }
    if (!Number.isFinite(montant) || montant <= 0 || montant > 50_000_000) {
      return NextResponse.json({ error: "Montant invalide." }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const isSupabase = Boolean(supabaseUrl && anonKey);

    let senderUserId = String(body.sender_user_id || "").trim();
    let senderPhone = normalizePhoneE164(String(body.sender_phone || ""));
    let senderName = String(body.sender_name || "Expéditeur Cyenoo").trim().slice(0, 80);
    let userClient: SupabaseClient | null = null;
    const supabaseAdmin: SupabaseClient | null =
      supabaseUrl && serviceKey ? createSupabaseClient(supabaseUrl, serviceKey) : null;

    if (isSupabase && supabaseUrl && anonKey) {
      const authHeader = req.headers.get("authorization") || "";
      const bearer = authHeader.toLowerCase().startsWith("bearer ")
        ? authHeader.slice(7).trim()
        : "";
      if (!bearer) {
        return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
      }
      userClient = createSupabaseClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${bearer}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: userRes, error: authErr } = await userClient.auth.getUser();
      if (authErr || !userRes?.user) {
        return NextResponse.json({ error: "Session expirée. Veuillez vous reconnecter." }, { status: 401 });
      }
      senderUserId = userRes.user.id;
      const dbReader = supabaseAdmin || userClient;
      const { data: prof } = await dbReader
        .from("profiles")
        .select("phone,full_name")
        .eq("id", senderUserId)
        .maybeSingle();
      senderPhone = normalizePhoneE164(String(prof?.phone || userRes.user.phone || ""));
      senderName = String(
        prof?.full_name || userRes.user.user_metadata?.full_name || "Expéditeur Cyenoo"
      ).trim();

      const { data: acc } = await dbReader
        .from("accounts")
        .select("id")
        .eq("user_id", senderUserId)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (!acc?.id) {
        return NextResponse.json({ error: "Compte Cyenoo actif introuvable." }, { status: 403 });
      }
      const { data: wal } = await dbReader
        .from("wallets")
        .select("balance")
        .eq("account_id", acc.id)
        .maybeSingle();
      const authoritativeBalance = Number(wal?.balance ?? 0);
      if (authoritativeBalance < montant) {
        return NextResponse.json(
          {
            error: `Solde insuffisant (${authoritativeBalance.toLocaleString("fr-FR")} FCFA disponibles).`,
          },
          { status: 402 }
        );
      }
    } else if (!senderUserId) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    if (senderPhone && senderPhone === recipientPhone) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas envoyer de l'argent vers votre propre QR code." },
        { status: 400 }
      );
    }

    const id = crypto.randomUUID();
    const transferCode = `QRS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const payoutReference = `QRDIR-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const route = await routeOperatorPayout({
      commandeId: transferCode,
      payoutReference,
      amount: montant,
      operateur: recipientOperator,
      telephone: recipientPhone,
      country: "TG",
      supabaseAdmin,
    });

    if (!route.ok) {
      return NextResponse.json(
        { error: route.error || "Échec de l'envoi direct par QR." },
        { status: 502 }
      );
    }

    const opShort =
      recipientOperator === "Flooz (Moov)" ? "Flooz (Moov)" : "T-Money / Mixx by Yas";
    const ussdMsg = `Envoi direct sans escrow : ${montant.toLocaleString("fr-FR")} FCFA envoyés à ${recipientName} (${recipientPhone} · ${opShort}). Réf : ${payoutReference}`;
    const now = new Date().toISOString();

    const record: DirectQrTransferRecord = {
      id,
      transfer_code: transferCode,
      sender_user_id: senderUserId,
      sender_phone: senderPhone,
      sender_name: senderName,
      recipient_phone: recipientPhone,
      recipient_operator: recipientOperator,
      montant,
      description,
      statut: "ENVOYE_DIRECT",
      scanned_by_user_id: null,
      scanned_by_phone: recipientPhone,
      scanned_at: now,
      payout_reference: payoutReference,
      ussd_message: ussdMsg,
      confirmed_at: now,
      created_at: now,
    };
    getServerEscrowMemory().qrTransfers.set(id, record);

    if (isSupabase && userClient) {
      if (supabaseAdmin) {
        await supabaseAdmin.from("qr_transfers").insert({
          id,
          transfer_code: transferCode,
          sender_user_id: senderUserId,
          sender_phone: senderPhone,
          sender_name: senderName,
          recipient_phone: recipientPhone,
          recipient_operator: recipientOperator,
          montant,
          description,
          statut: "ENVOYE_DIRECT",
          scanned_by_phone: recipientPhone,
          scanned_at: now,
          payout_reference: payoutReference,
          ussd_message: ussdMsg,
          confirmed_at: now,
        });
      }

      const { error: rpcErr } = await userClient.rpc("confirm_direct_qr_transfer", {
        p_transfer_id: id,
        p_transfer_code: transferCode,
        p_recipient_phone: recipientPhone,
        p_recipient_operator: recipientOperator,
        p_montant: montant,
        p_description: description,
        p_payout_reference: payoutReference,
      });
      if (rpcErr) {
        return NextResponse.json(
          { error: rpcErr.message || "Erreur lors de la mise à jour du portefeuille." },
          { status: 400 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      statut: "ENVOYE_DIRECT",
      transfer_id: id,
      transfer_code: transferCode,
      payout_reference: payoutReference,
      rail_layer: route.rail_layer,
      provider_rail: route.provider_rail,
      ussd_message: ussdMsg,
      transfer: record,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur lors de l'envoi direct QR." },
      { status: 500 }
    );
  }
}
