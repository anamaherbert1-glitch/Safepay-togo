import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  normalizeOperator,
  normalizePhoneE164,
} from "@/lib/server/escrowEngine";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userId = String(searchParams.get("user_id") || "").trim();
  const senderPhone = normalizePhoneE164(String(searchParams.get("phone") || ""));

  if (!userId && !senderPhone) {
    return NextResponse.json({ pending: null });
  }

  const mem = getServerEscrowMemory();
  for (const row of mem.qrTransfers.values()) {
    if (
      row.statut === "SCANNE_ATTENTE_BIOMETRIE" &&
      ((userId && row.sender_user_id === userId) || (senderPhone && row.sender_phone === senderPhone))
    ) {
      return NextResponse.json({ pending: row });
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey && userId) {
    const admin = createSupabaseAdmin(supabaseUrl, serviceKey);
    const { data } = await admin
      .from("qr_transfers")
      .select("*")
      .eq("sender_user_id", userId)
      .eq("statut", "SCANNE_ATTENTE_BIOMETRIE")
      .order("scanned_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data) {
      const normalized = {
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
        created_at: data.created_at,
      };
      mem.qrTransfers.set(data.id, normalized);
      return NextResponse.json({ pending: normalized });
    }
  }

  return NextResponse.json({ pending: null });
}
