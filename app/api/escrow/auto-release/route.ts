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
    const { data, error } = await admin.rpc("check_auto_release_escrow");
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      ...(typeof data === "object" && data ? data : {}),
      checked_at: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur auto-validation 72h." },
      { status: 500 }
    );
  }
}
