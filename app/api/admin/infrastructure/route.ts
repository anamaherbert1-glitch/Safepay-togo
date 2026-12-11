import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/server/adminAuth";
import { getServerEscrowMemory } from "@/lib/server/escrowEngine";
import {
  getInfraState,
  setMemoryRailStatus,
  syncRailsFromDb,
  WAEMU_EXPANSION_CORRIDORS,
  type PaymentRailState,
  type RailStatus,
} from "@/lib/server/paymentRouter";

export async function GET(req: Request) {
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  await syncRailsFromDb(auth.supabaseAdmin);
  const infra = getInfraState();
  const mem = getServerEscrowMemory();

  const recentMemMovements = [
    ...Array.from(mem.rechargements.values())
      .filter((r) => r.statut === "CONFIRME")
      .map((r) => ({
        id: r.reference_operateur,
        movement_type: "DEPOSIT_CANTONMENT",
        amount: r.montant,
        commission_amount: 0,
        reference: r.bank_custody_ref || r.reference_operateur,
        commande_id: r.reference_operateur,
        rail_layer: r.rail_layer || "1_direct_operator",
        provider_rail: r.aggregateur,
        notes: `Cantonnement recharge ${r.operateur} (${r.telephone})`,
        created_at: r.confirmed_at || r.created_at,
      })),
    ...Array.from(mem.disbursements.entries()).map(([cmdId, d]) => ({
      id: d.payout_reference,
      movement_type: "SELLER_PAYOUT_SETTLEMENT",
      amount: d.amount,
      commission_amount: 0,
      reference: d.bank_custody_ref || d.payout_reference,
      commande_id: cmdId,
      rail_layer: d.rail_layer || "1_direct_operator",
      provider_rail: d.provider_rail || "moov_flooz_direct",
      notes: `Transfert sortant vers ${d.operator} (${d.phone})`,
      created_at: d.created_at,
    })),
  ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  return NextResponse.json({
    rails: Array.from(infra.rails.values()),
    corridors: WAEMU_EXPANSION_CORRIDORS,
    bank_custody: infra.bankCustody,
    recent_movements: recentMemMovements.slice(0, 20),
    qr_transfers: Array.from(mem.qrTransfers.values()).sort((a, b) =>
      a.created_at < b.created_at ? 1 : -1
    ),
    configured_secrets: {
      moov_direct: Boolean(process.env.MOOV_FLOOZ_API_URL && process.env.MOOV_FLOOZ_API_KEY),
      yas_direct: Boolean(process.env.YAS_MIXX_API_URL && process.env.YAS_MIXX_API_KEY),
      intouch: Boolean(process.env.INTOUCH_API_URL && process.env.INTOUCH_AGENCY_CODE),
      partner_bank: Boolean(process.env.PARTNER_BANK_NAME || process.env.PARTNER_BANK_API_URL),
    },
  });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const action = String(body.action || "").trim();

  if (action === "set_rail_status") {
    const code = String(body.code || "").trim() as PaymentRailState["code"];
    const status = String(body.status || "").trim() as RailStatus;
    const reason = body.reason ? String(body.reason).trim() : null;

    if (
      !["moov_flooz_direct", "yas_mixx_direct", "intouch_togo", "partner_bank_escrow"].includes(code) ||
      !["active", "degraded", "down", "standby"].includes(status)
    ) {
      return NextResponse.json({ error: "Paramètres de rail invalides." }, { status: 400 });
    }

    const updated = setMemoryRailStatus(code, status, reason);
    if (auth.supabaseAdmin) {
      try {
        await auth.supabaseAdmin
          .from("payment_rails")
          .update({ status, last_error: reason, updated_at: new Date().toISOString() })
          .eq("code", code);
      } catch {
        // Non-blocking if migration #10 not yet applied
      }
    }

    return NextResponse.json({ success: true, rail: updated });
  }

  if (action === "update_bank_custody") {
    const bankName = String(body.bank_name || "").trim();
    const accountRef = String(body.account_reference || "").trim();
    if (bankName.length < 3 || accountRef.length < 4) {
      return NextResponse.json({ error: "Nom de banque ou référence invalide." }, { status: 400 });
    }

    const infra = getInfraState();
    infra.bankCustody.bank_name = bankName;
    infra.bankCustody.account_reference = accountRef;
    infra.bankCustody.last_reconciled_at = new Date().toISOString();

    if (auth.supabaseAdmin) {
      try {
        await auth.supabaseAdmin
          .from("partner_bank_custody_accounts")
          .update({
            bank_name: bankName,
            account_reference: accountRef,
            last_reconciled_at: infra.bankCustody.last_reconciled_at,
            updated_at: infra.bankCustody.last_reconciled_at,
          })
          .eq("id", "cyenoo_cantonment_main");
      } catch {
        // Non-blocking
      }
    }

    return NextResponse.json({ success: true, bank_custody: infra.bankCustody });
  }

  if (action === "cancel_qr_transfer") {
    const transferId = String(body.transfer_id || "").trim();
    if (!transferId) {
      return NextResponse.json({ error: "ID de transfert QR requis." }, { status: 400 });
    }
    const mem = getServerEscrowMemory();
    const row = mem.qrTransfers.get(transferId);
    if (row) {
      if (row.statut === "ENVOYE_DIRECT") {
        return NextResponse.json({ error: "Transfert déjà exécuté." }, { status: 409 });
      }
      row.statut = "ANNULE";
      row.ussd_message = "Annulé par administration Cyenoo";
      mem.qrTransfers.set(transferId, row);
    }
    if (auth.supabaseAdmin) {
      await auth.supabaseAdmin
        .from("qr_transfers")
        .update({ statut: "ANNULE", ussd_message: "Annulé par administration Cyenoo" })
        .eq("id", transferId)
        .neq("statut", "ENVOYE_DIRECT");
    }
    return NextResponse.json({ success: true, statut: "ANNULE" });
  }

  return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
}
