import crypto from "crypto";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type SuperAdminAuthResult =
  | {
      ok: true;
      mode: "supabase" | "preview";
      adminId: string;
      adminLabel: string;
      supabaseAdmin: SupabaseClient | null;
    }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
    };

// Server-only signing secret & preview passcode credential store (never exposed to browser)
const g = globalThis as typeof globalThis & {
  __cyenooAdminPreviewSecret?: string;
  __cyenooPreviewAdminCreds?: { salt: string; hash: string } | null;
};
if (!g.__cyenooAdminPreviewSecret) {
  g.__cyenooAdminPreviewSecret = crypto.randomBytes(32).toString("hex");
}

function getPreviewSigningKey(): string {
  return process.env.CYENOO_ADMIN_SESSION_SECRET || g.__cyenooAdminPreviewSecret!;
}

export function isPreviewPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_ACCESS_CODE && process.env.ADMIN_ACCESS_CODE.trim().length > 0);
}

export function hasPreviewClaimedPasscode(): boolean {
  return Boolean(g.__cyenooPreviewAdminCreds?.hash);
}

export function claimPreviewAdminPasscode(
  passcode: string
): { ok: true } | { ok: false; status: 400 | 409; error: string } {
  if (isPreviewPasscodeConfigured() || hasPreviewClaimedPasscode()) {
    return {
      ok: false,
      status: 409,
      error: "L'accès administrateur est déjà configuré.",
    };
  }
  const clean = String(passcode || "").trim();
  if (clean.length < 6 || clean.length > 128) {
    return {
      ok: false,
      status: 400,
      error: "Le mot de passe administrateur doit contenir au moins 6 caractères.",
    };
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(clean, salt, 64).toString("hex");
  g.__cyenooPreviewAdminCreds = { salt, hash };
  return { ok: true };
}

export function verifyPreviewAdminPasscode(passcode: string): boolean {
  const clean = String(passcode || "").trim();
  if (!clean) return false;

  const envCode = process.env.ADMIN_ACCESS_CODE?.trim();
  if (envCode) {
    const a = crypto.createHash("sha256").update(clean, "utf8").digest();
    const b = crypto.createHash("sha256").update(envCode, "utf8").digest();
    return crypto.timingSafeEqual(a, b);
  }

  const creds = g.__cyenooPreviewAdminCreds;
  if (!creds?.salt || !creds?.hash) return false;
  const derived = crypto.scryptSync(clean, creds.salt, 64);
  const stored = Buffer.from(creds.hash, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function issuePreviewAdminToken(adminId: string, adminLabel: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: adminId,
      label: adminLabel,
      role: "super_admin",
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", getPreviewSigningKey()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyPreviewAdminToken(token: string): { sub: string; label: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", getPreviewSigningKey()).update(payload).digest("base64url");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      label?: string;
      role?: string;
      exp?: number;
    };
    if (!parsed.sub || parsed.role !== "super_admin" || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return { sub: parsed.sub, label: parsed.label || parsed.sub };
  } catch {
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Verifies that the caller is an authenticated Super Admin.
 * - Production (Supabase configured): validates Bearer JWT or SSR cookie with `auth.getUser()` + `rpc("is_admin")`.
 * - Preview (Supabase env vars absent): validates HMAC-signed server admin session token.
 */
export async function requireSuperAdmin(req?: Request): Promise<SuperAdminAuthResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const authHeader = req?.headers.get("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!supabaseUrl || !anonKey) {
    if (!bearerToken) {
      return { ok: false, status: 401, error: "Connexion Super Admin requise." };
    }
    const verified = verifyPreviewAdminToken(bearerToken);
    if (!verified) {
      return { ok: false, status: 401, error: "Session Super Admin invalide ou expirée." };
    }
    return {
      ok: true,
      mode: "preview",
      adminId: verified.sub,
      adminLabel: verified.label,
      supabaseAdmin: null,
    };
  }

  let userClient: SupabaseClient;
  if (bearerToken) {
    userClient = createSupabaseClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${bearerToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } else {
    userClient = await createServerSupabaseClient();
  }

  const { data: userRes, error: authErr } = await userClient.auth.getUser();
  if (authErr || !userRes?.user) {
    return { ok: false, status: 401, error: "Authentification Super Admin requise." };
  }

  const { data: isAdmin, error: roleErr } = await userClient.rpc("is_admin");
  if (roleErr || isAdmin !== true) {
    return { ok: false, status: 403, error: "Accès réservé au Super Admin Cyenoo." };
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseAdmin = serviceKey
    ? createSupabaseClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

  const adminLabel =
    userRes.user.phone ||
    userRes.user.email ||
    String(userRes.user.user_metadata?.full_name || userRes.user.id);

  return {
    ok: true,
    mode: "supabase",
    adminId: userRes.user.id,
    adminLabel,
    supabaseAdmin,
  };
}
