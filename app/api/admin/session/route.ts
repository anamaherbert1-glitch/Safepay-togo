import { NextResponse } from "next/server";
import {
  claimPreviewAdminPasscode,
  hasPreviewClaimedPasscode,
  isPreviewPasscodeConfigured,
  isSupabaseConfigured,
  issuePreviewAdminToken,
  requireSuperAdmin,
  verifyPreviewAdminPasscode,
} from "@/lib/server/adminAuth";

export async function GET(req: Request) {
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) {
    const setupRequired =
      !isSupabaseConfigured() && !isPreviewPasscodeConfigured() && !hasPreviewClaimedPasscode();
    return NextResponse.json(
      { authenticated: false, setup_required: setupRequired, error: auth.error },
      { status: auth.status }
    );
  }
  return NextResponse.json({
    authenticated: true,
    mode: auth.mode,
    setup_required: false,
    admin_id: auth.adminId,
    admin_label: auth.adminLabel,
  });
}

export async function POST(req: Request) {
  // In Supabase mode, client authenticates directly with Supabase Auth and passes Bearer JWT
  if (isSupabaseConfigured()) {
    const auth = await requireSuperAdmin(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    return NextResponse.json({
      authenticated: true,
      mode: "supabase",
      admin_id: auth.adminId,
      admin_label: auth.adminLabel,
    });
  }

  // Preview mode (Supabase env vars absent): first-run passcode claim or passcode login (no phone/OTP)
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const action = String(body.action || "login").trim();
  const passcode = String(body.passcode || "").trim();

  if (action === "claim") {
    const claimed = claimPreviewAdminPasscode(passcode);
    if (!claimed.ok) {
      return NextResponse.json({ error: claimed.error }, { status: claimed.status });
    }
    const adminId = "super-admin-preview";
    const token = issuePreviewAdminToken(adminId, "Cyenoo Admin");
    return NextResponse.json({
      authenticated: true,
      mode: "preview",
      token,
      admin_id: adminId,
      admin_label: "Cyenoo Admin",
    });
  }

  if (!isPreviewPasscodeConfigured() && !hasPreviewClaimedPasscode()) {
    return NextResponse.json(
      {
        error: "Définissez d'abord le mot de passe administrateur.",
        setup_required: true,
      },
      { status: 409 }
    );
  }

  if (!verifyPreviewAdminPasscode(passcode)) {
    return NextResponse.json({ error: "Mot de passe administrateur incorrect." }, { status: 403 });
  }

  const adminId = "super-admin-preview";
  const token = issuePreviewAdminToken(adminId, "Cyenoo Admin");

  return NextResponse.json({
    authenticated: true,
    mode: "preview",
    token,
    admin_id: adminId,
    admin_label: "Cyenoo Admin",
  });
}
