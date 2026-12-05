import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  hmacSign,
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

    const senderUserId = String(body.sender_user_id || "").trim();
    const senderPhone = normalizePhoneE164(String(body.sender_phone || ""));
    const senderName = String(body.sender_name || "Expéditeur Cyenoo").trim();
    const recipientPhone = normalizePhoneE164(String(body.recipient_phone || ""));
    const recipientOperator = normalizeOperator(String(body.recipient_operator || ""));
    const montant = Math.round(Number(body.montant || 0));
    const walletBalance = Math.round(Number(body.wallet_balance ?? 0));
    const description = String(body.description || "Transfert direct QR").trim();

    if (!senderUserId) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }
    if (!/^\+\d{8,15}$/.test(recipientPhone)) {
      return NextResponse.json({ error: "Numéro du destinataire invalide." }, { status: 400 });
    }
    if (!recipientOperator) {
      return NextResponse.json(
        { error: "Choisissez Flooz (Moov) ou Mixx by Yas (Togocel)." },
        { status: 400 }
      );
    }
    if (senderPhone && senderPhone === recipientPhone) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas générer un code QR pour votre propre numéro." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(montant) || montant <= 0) {
      return NextResponse.json({ error: "Entrez un montant valide." }, { status: 400 });
    }

    // Strict wallet balance check (also re-verified in Supabase if configured)
    let authoritativeBalance = walletBalance;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseAdmin =
      supabaseUrl && serviceKey ? createSupabaseAdmin(supabaseUrl, serviceKey) : null;

    if (supabaseAdmin) {
      const { data: acc } = await supabaseAdmin
        .from("accounts")
        .select("id")
        .eq("user_id", senderUserId)
        .limit(1)
        .maybeSingle();
      if (acc?.id) {
        const { data: wal } = await supabaseAdmin
          .from("wallets")
          .select("balance")
          .eq("account_id", acc.id)
          .maybeSingle();
        if (wal && typeof wal.balance === "number") {
          authoritativeBalance = Number(wal.balance);
        }
      }
    }

    if (authoritativeBalance < montant) {
      return NextResponse.json(
        {
          error: `Solde insuffisant (${authoritativeBalance.toLocaleString("fr-FR")} F disponibles). Impossible de générer le code QR.`,
        },
        { status: 402 }
      );
    }

    const id = crypto.randomUUID();
    const transferCode = `QRT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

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
      statut: "EN_ATTENTE_SCAN",
      created_at: new Date().toISOString(),
    };

    getServerEscrowMemory().qrTransfers.set(id, record);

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
        statut: "EN_ATTENTE_SCAN",
      });
    }

    const qrSig = hmacSign(`${id}:${transferCode}:${recipientPhone}:${montant}`);

    return NextResponse.json({
      success: true,
      transfer: record,
      qr_sig: qrSig,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Impossible de générer le code QR." },
      { status: 500 }
    );
  }
}
