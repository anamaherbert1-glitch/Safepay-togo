import { NextResponse } from "next/server";
import { createSignedWebhookReceipt, getServerEscrowMemory } from "@/lib/server/escrowEngine";
import { processPaymentWebhook } from "@/lib/server/webhookProcessor";

/**
 * Payment Webhook — THE ONLY SOURCE OF TRUTH for confirming wallet recharges.
 * Logs every callback in webhook_logs for Super Admin inspection and idempotent replay.
 */
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const res = await processPaymentWebhook({
      rawBody,
      headers: req.headers,
    });
    return NextResponse.json(res.body, { status: res.statusCode });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur webhook paiement." },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ref = String(searchParams.get("ref") || "").trim();
  if (!ref) {
    return NextResponse.json({ error: "Paramètre ref requis." }, { status: 400 });
  }
  const record = getServerEscrowMemory().rechargements.get(ref);
  if (!record) {
    return NextResponse.json({ error: "Recharge introuvable." }, { status: 404 });
  }
  return NextResponse.json({
    rechargement: record,
    receipt: record.statut === "CONFIRME" ? createSignedWebhookReceipt(record) : null,
  });
}
