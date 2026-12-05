import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  hmacVerify,
  normalizeOperator,
  normalizePhoneE164,
  type DirectQrTransferRecord,
} from "@/lib/server/escrowEngine";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const transferId = String(body.transfer_id || "").trim();
    const transferCode = String(body.transfer_code || "").trim();
    const sig = String(body.sig || "").trim();
    const receiverUserId = String(body.receiver_user_id || "").trim();
    const receiverPhone = normalizePhoneE164(String(body.receiver_phone || ""));

    if (!transferId || !transferCode || !sig) {
      return NextResponse.json({ error: "Code QR invalide." }, { status: 400 });
    }
    if (!receiverUserId || !/^\+\d{8,15}$/.test(receiverPhone)) {
      return NextResponse.json(
        { error: "Votre numéro de téléphone Cyenoo est requis pour scanner ce code QR." },
        { status: 401 }
      );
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
      return NextResponse.json(
        { error: "Code QR expiré ou introuvable." },
        { status: 404 }
      );
    }

    const sigValid = hmacVerify(
      `${record.id}:${record.transfer_code}:${record.recipient_phone}:${record.montant}`,
      sig
    );
    if (!sigValid || record.transfer_code !== transferCode) {
      return NextResponse.json({ error: "Signature du code QR invalide." }, { status: 403 });
    }

    // Strict phone match check: receiver's Cyenoo phone MUST match recipient_phone entered by sender
    const expectedPhone = normalizePhoneE164(record.recipient_phone);
    if (receiverPhone !== expectedPhone) {
      return NextResponse.json(
        {
          error: `Échec : ce code QR est réservé au numéro ${expectedPhone}. Votre compte (${receiverPhone}) ne correspond pas.`,
          code: "PHONE_MISMATCH",
        },
        { status: 403 }
      );
    }

    if (record.statut === "ANNULE") {
      return NextResponse.json({ error: "Ce transfert QR a été annulé par l'expéditeur." }, { status: 410 });
    }
    if (record.statut === "ENVOYE_DIRECT") {
      return NextResponse.json({ success: true, transfer: record });
    }

    const updated: DirectQrTransferRecord = {
      ...record,
      statut: "SCANNE_ATTENTE_BIOMETRIE",
      scanned_by_user_id: receiverUserId,
      scanned_by_phone: receiverPhone,
      scanned_at: record.scanned_at || new Date().toISOString(),
    };
    mem.qrTransfers.set(transferId, updated);

    if (supabaseAdmin) {
      await supabaseAdmin
        .from("qr_transfers")
        .update({
          statut: "SCANNE_ATTENTE_BIOMETRIE",
          scanned_by_user_id: receiverUserId,
          scanned_by_phone: receiverPhone,
          scanned_at: updated.scanned_at,
        })
        .eq("id", transferId);
    }

    return NextResponse.json({
      success: true,
      transfer: updated,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur lors de la validation du scan QR." },
      { status: 500 }
    );
  }
}
