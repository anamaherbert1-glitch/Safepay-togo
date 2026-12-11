import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/server/adminAuth";
import { getServerEscrowMemory, pushServerAuditLog } from "@/lib/server/escrowEngine";
import { processPaymentWebhook } from "@/lib/server/webhookProcessor";

export async function POST(req: Request) {
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json().catch(() => null);
  const webhookId = String(body?.webhook_id || "").trim();
  if (!webhookId) {
    return NextResponse.json({ error: "ID de webhook requis." }, { status: 400 });
  }

  const mem = getServerEscrowMemory();
  let log = mem.webhookLogs.find((w) => w.id === webhookId);

  if (!log && auth.supabaseAdmin) {
    const { data: dbRow } = await auth.supabaseAdmin
      .from("webhook_logs")
      .select("*")
      .eq("id", webhookId)
      .maybeSingle();
    if (dbRow) {
      log = {
        id: dbRow.id,
        created_at: dbRow.created_at,
        operator: dbRow.operator,
        reference: dbRow.reference,
        processed_status: dbRow.processed_status,
        signature_ok: Boolean(dbRow.signature_ok),
        payload: dbRow.payload || {},
        headers_summary: dbRow.headers_summary || {},
        replayed_count: Number(dbRow.replayed_count || 0),
        last_replayed_at: dbRow.last_replayed_at || null,
      };
    }
  }

  if (!log) {
    return NextResponse.json({ error: "Journal webhook introuvable." }, { status: 404 });
  }

  const nowIso = new Date().toISOString();

  if (!log.signature_ok) {
    pushServerAuditLog({
      admin_id: auth.adminId,
      admin_label: auth.adminLabel,
      action: "replay_webhook_blocked",
      target_id: log.reference || log.id,
      details: "Replay refusé : signature webhook initiale invalide.",
    });
    return NextResponse.json(
      { error: "Signature webhook invalide : replay bloqué par sécurité." },
      { status: 403 }
    );
  }

  const rawBody = JSON.stringify(log.payload || {});
  const replayHeaders = new Headers({ "content-type": "application/json" });
  const result = await processPaymentWebhook({
    rawBody,
    headers: replayHeaders,
    skipLogInsert: true,
  });

  log.replayed_count = Number(log.replayed_count || 0) + 1;
  log.last_replayed_at = nowIso;
  if (result.log?.processed_status) {
    log.processed_status = result.log.processed_status;
  }

  if (auth.supabaseAdmin) {
    await auth.supabaseAdmin
      .from("webhook_logs")
      .update({
        replayed_count: log.replayed_count,
        last_replayed_at: nowIso,
        last_replayed_by: auth.adminId,
        processed_status: log.processed_status,
      })
      .eq("id", log.id);

    try {
      await auth.supabaseAdmin.from("admin_audit_logs").insert({
        admin_id: auth.adminId,
        action: "replay_webhook",
        target_type: "webhook",
        target_id: log.reference || log.id,
        details: {
          webhook_id: log.id,
          operator: log.operator,
          processed_status: log.processed_status,
          admin_label: auth.adminLabel,
          executed_at: nowIso,
        },
      });
    } catch {
      // Non-blocking
    }
  }

  pushServerAuditLog({
    admin_id: auth.adminId,
    admin_label: auth.adminLabel,
    action: "replay_webhook",
    target_id: log.reference || log.id,
    details: `Webhook ${log.operator} (${log.reference}) rejoué → ${log.processed_status}`,
  });

  return NextResponse.json({
    success: true,
    webhook: log,
    replay_result: result.body,
  });
}
