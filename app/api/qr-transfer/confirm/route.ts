import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  normalizeOperator,
  normalizePhoneE164,
} from "@/lib/server/escrowEngine";
import { routeOperatorPayout } from "@/lib/server/paymentRouter";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const transferId = String(body.transfer_id || "").trim();
    const senderUserId = String(body.sender_user_id || "").trim();
    const action = String(body.action || "confirm").trim();
    const biometricVerified = Boolean(body.biometric_verified);

    if (!transferId || !senderUserId) {
      return NextResponse.json({ error: "Paramètres manquants." }, { status: 400 });
    }

    const mem = getServerEscrowMemory();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseAdmin =
      supabaseUrl && serviceKey ? createSupabaseAdmin(supabaseUrl, serviceKey) : null;

    let record = mem.qrTransfers.get(transferId);
    if (!record && supabaseAdmin) {
      const { data: dbRow } = await supabaseAdmin
        .from("qr_transfers")
        .select("*")
        .eq("id", transferId)
        .maybeSingle();
      if (dbRow) {
        record = {
          id: dbRow.id,
          transfer_code: dbRow.transfer_code,
          sender_user_id: dbRow.sender_user_id,
          sender_phone: dbRow.sender_phone,
          sender_name: dbRow.sender_name || "Expéditeur Cyenoo",
          recipient_phone: normalizePhoneE164(dbRow.recipient_phone),
          recipient_operator:
            normalizeOperator(dbRow.recipient_operator) || "Mixx by Yas (Togocel)",
          montant: Number(dbRow.montant),
          description: dbRow.description,
          statut: dbRow.statut,
          scanned_by_user_id: dbRow.scanned_by_user_id,
          scanned_by_phone: dbRow.scanned_by_phone,
          scanned_at: dbRow.scanned_at,
          payout_reference: dbRow.payout_reference,
          ussd_message: dbRow.ussd_message,
          confirmed_at: dbRow.confirmed_at,
          created_at: dbRow.created_at,
        };
        mem.qrTransfers.set(transferId, record);
      }
    }

    if (!record) {
      return NextResponse.json({ error: "Transfert introuvable." }, { status: 404 });
    }
    if (record.sender_user_id !== senderUserId) {
      return NextResponse.json(
        { error: "Seul l'expéditeur peut confirmer ce transfert." },
        { status: 403 }
      );
    }

    if (action === "cancel") {
      record.statut = "ANNULE";
      mem.qrTransfers.set(transferId, record);
      if (supabaseAdmin) {
        await supabaseAdmin
          .from("qr_transfers")
          .update({ statut: "ANNULE" })
          .eq("id", transferId);
      }
      return NextResponse.json({ success: true, statut: "ANNULE" });
    }

    if (!biometricVerified) {
      return NextResponse.json(
        { error: "Confirmation biométrique requise chez l'expéditeur." },
        { status: 403 }
      );
    }

    if (record.statut === "ENVOYE_DIRECT") {
      return NextResponse.json({
        success: true,
        already_sent: true,
        statut: "ENVOYE_DIRECT",
        payout_reference: record.payout_reference,
        ussd_message: record.ussd_message,
        transfer: record,
      });
    }

    if (record.statut !== "SCANNE_ATTENTE_BIOMETRIE") {
      return NextResponse.json(
        { error: "Ce code QR doit d'abord être scanné par le destinataire." },
        { status: 409 }
      );
    }

    // Execute direct Mobile Money transfer via 3-Layer Router (Direct Operator -> InTouch Togo Failover)
    const payoutReference = `QRDIR-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const route = await routeOperatorPayout({
      commandeId: record.transfer_code,
      payoutReference,
      amount: record.montant,
      operateur: record.recipient_operator,
      telephone: record.recipient_phone,
      country: "TG",
      supabaseAdmin,
    });

    if (!route.ok) {
      return NextResponse.json(
        { error: route.error || "Échec du transfert direct vers le Mobile Money du destinataire." },
        { status: 502 }
      );
    }

    const opShort =
      record.recipient_operator === "Flooz (Moov)" ? "Flooz (Moov)" : "T-Money / Mixx by Yas";
    const ussdMsg = `USSD confirmé : vous avez reçu ${record.montant.toLocaleString("fr-FR")} F directement sur votre ${opShort} (${record.recipient_phone}). Réf : ${payoutReference}`;
    const now = new Date().toISOString();

    record.statut = "ENVOYE_DIRECT";
    record.payout_reference = payoutReference;
    record.ussd_message = ussdMsg;
    record.confirmed_at = now;
    mem.qrTransfers.set(transferId, record);

    if (supabaseAdmin && record.scanned_by_user_id) {
      await supabaseAdmin.from("notifications").insert({
        user_id: record.scanned_by_user_id,
        title: `Reçu ${record.montant.toLocaleString("fr-FR")} F sur ${opShort}`,
        message: ussdMsg,
      });
    }

    return NextResponse.json({
      success: true,
      statut: "ENVOYE_DIRECT",
      payout_reference: payoutReference,
      rail_layer: route.rail_layer,
      provider_rail: route.provider_rail,
      failover_used: route.failover_used,
      bank_custody_ref: route.bank_custody_ref,
      ussd_message: ussdMsg,
      transfer: record,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur lors du transfert direct." },
      { status: 500 }
    );
  }
}
