import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";

export async function POST() {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json({
        success: true,
        mode: "client_sync",
        checked_at: new Date().toISOString(),
      });
    }

    const admin = createSupabaseAdmin(supabaseUrl, serviceKey);
    const nowIso = new Date().toISOString();
    const { data: due } = await admin
      .from("transactions_escrow")
      .select("*")
      .eq("statut", "EXPEDIE")
      .lte("auto_release_at", nowIso);

    const released: string[] = [];
    for (const row of due ?? []) {
      await admin
        .from("transactions_escrow")
        .update({ statut: "LIBERE", payout_status: "AUTO_72H_RELEASED", updated_at: nowIso })
        .eq("id", row.id);
      released.push(row.commande_id);
    }

    return NextResponse.json({
      success: true,
      released_count: released.length,
      released,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur auto-validation 72h." },
      { status: 500 }
    );
  }
}
