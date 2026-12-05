import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  normalizeOperator,
  normalizePhoneE164,
} from "@/lib/server/escrowEngine";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = String(searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Paramètre id requis." }, { status: 400 });
  }

  const mem = getServerEscrowMemory();
  let record = mem.qrTransfers.get(id);

  if (!record) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (supabaseUrl && serviceKey) {
      const admin = createSupabaseAdmin(supabaseUrl, serviceKey);
      const { data } = await admin.from("qr_transfers").select("*").eq("id", id).maybeSingle();
      if (data) {
        record = {
          id: data.id,
          transfer_code: data.transfer_code,
          sender_user_id: data.sender_user_id,
          sender_phone: data.sender_phone,
          sender_name: data.sender_name || "Expéditeur Cyenoo",
          recipient_phone: normalizePhoneE164(data.recipient_phone),
          recipient_operator:
            normalizeOperator(data.recipient_operator) || "Mixx by Yas (Togocel)",
          montant: Number(data.montant),
          description: data.description,
          statut: data.statut,
          scanned_by_user_id: data.scanned_by_user_id,
          scanned_by_phone: data.scanned_by_phone,
          scanned_at: data.scanned_at,
          payout_reference: data.payout_reference,
          ussd_message: data.ussd_message,
          confirmed_at: data.confirmed_at,
          created_at: data.created_at,
        };
        mem.qrTransfers.set(id, record);
      }
    }
  }

  if (!record) {
    return NextResponse.json({ error: "Transfert introuvable." }, { status: 404 });
  }

  return NextResponse.json({ transfer: record });
}
