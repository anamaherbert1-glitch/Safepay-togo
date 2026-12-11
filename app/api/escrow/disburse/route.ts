import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  hmacSign,
  normalizeOperator,
  normalizePhoneE164,
} from "@/lib/server/escrowEngine";
import { routeOperatorPayout, WAEMU_EXPANSION_CORRIDORS } from "@/lib/server/paymentRouter";

/**
 * Outgoing seller Mobile Money payout routed through:
 * Layer 1 (Moov Flooz Direct / Yas Mixx Direct) ->
 * Layer 2 (InTouch Togo automatic failover + BJ/CI/SN WAEMU expansion) ->
 * Layer 3 (Partner Bank escrow custody settlement reference)
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const commandeId = String(body.commande_id || "").trim();
    const country = String(body.country || "TG").trim().toUpperCase();
    const sellerPhone = normalizePhoneE164(String(body.vendeur_telephone || ""));
    const rawOp = String(body.vendeur_operateur || "").trim();
    const corridor = WAEMU_EXPANSION_CORRIDORS.find((c) => c.country === country);
    const operateur =
      country === "TG"
        ? normalizeOperator(rawOp)
        : corridor?.operators.find((op) => op.toLowerCase() === rawOp.toLowerCase()) ||
          normalizeOperator(rawOp) ||
          null;
    const montantTotal = Math.round(Number(body.montant_total || 0));
    const commissionPct = Number(body.commission_percent ?? 3);

    if (!commandeId || !sellerPhone || !/^\+\d{8,15}$/.test(sellerPhone)) {
      return NextResponse.json(
        { error: "Numéro de retrait Mobile Money du vendeur requis." },
        { status: 400 }
      );
    }
    if (!operateur) {
      return NextResponse.json(
        { error: "Opérateur de retrait invalide pour ce pays." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(montantTotal) || montantTotal <= 0) {
      return NextResponse.json({ error: "Montant invalide." }, { status: 400 });
    }

    const commission = Math.round((montantTotal * commissionPct) / 100);
    const montantVendeur = Math.max(0, montantTotal - commission);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseAdmin =
      supabaseUrl && serviceKey ? createSupabaseAdmin(supabaseUrl, serviceKey) : null;

    const mem = getServerEscrowMemory();
    const existing = mem.disbursements.get(commandeId);
    if (existing) {
      return NextResponse.json({
        success: true,
        already_disbursed: true,
        payout_reference: existing.payout_reference,
        provider: existing.provider_rail || "moov_flooz_direct",
        rail_layer: existing.rail_layer || "1_direct_operator",
        provider_rail: existing.provider_rail || "moov_flooz_direct",
        failover_used: Boolean(existing.failover_used),
        failover_reason: existing.failover_reason || null,
        bank_custody_ref: existing.bank_custody_ref || null,
        commission,
        montant_vendeur: montantVendeur,
        vendeur_telephone: existing.phone,
        vendeur_operateur: existing.operator,
      });
    }

    if (supabaseAdmin) {
      const { data: dbExisting } = await supabaseAdmin
        .from("disbursements")
        .select("*")
        .eq("commande_id", commandeId)
        .maybeSingle();
      if (dbExisting) {
        return NextResponse.json({
          success: true,
          already_disbursed: true,
          payout_reference: dbExisting.payout_reference,
          provider: dbExisting.provider_rail || dbExisting.provider,
          rail_layer: dbExisting.rail_layer || "1_direct_operator",
          provider_rail: dbExisting.provider_rail || dbExisting.provider,
          failover_used: Boolean(dbExisting.failover_used),
          failover_reason: dbExisting.failover_reason || null,
          bank_custody_ref: dbExisting.bank_custody_ref || null,
          commission: Number(dbExisting.commission ?? commission),
          montant_vendeur: Number(dbExisting.amount ?? montantVendeur),
          vendeur_telephone: dbExisting.phone,
          vendeur_operateur: dbExisting.operator,
        });
      }
    }

    const payoutReference = `DISB-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const route = await routeOperatorPayout({
      commandeId,
      payoutReference,
      amount: montantVendeur,
      operateur,
      telephone: sellerPhone,
      country,
      supabaseAdmin,
    });

    if (!route.ok) {
      return NextResponse.json(
        {
          error: route.error || "Échec du transfert vers le numéro Mobile Money du vendeur.",
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          failover_used: route.failover_used,
        },
        { status: 502 }
      );
    }

    mem.disbursements.set(commandeId, {
      payout_reference: payoutReference,
      amount: montantVendeur,
      phone: sellerPhone,
      operator: operateur,
      rail_layer: route.rail_layer,
      provider_rail: route.provider_rail,
      failover_used: route.failover_used,
      failover_reason: route.failover_reason,
      bank_custody_ref: route.bank_custody_ref,
      created_at: new Date().toISOString(),
    });

    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from("bank_escrow_movements").insert({
          movement_type: "SELLER_PAYOUT_SETTLEMENT",
          amount: montantVendeur,
          commission_amount: commission,
          reference: route.bank_custody_ref,
          commande_id: commandeId,
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          notes: `Libération séquestre vers ${operateur} (${sellerPhone})`,
        });
      } catch {
        // Non-blocking if migration #10 has not yet been applied
      }
    }

    const signature = hmacSign(`${commandeId}:${payoutReference}:${montantVendeur}:${sellerPhone}`);

    return NextResponse.json({
      success: true,
      payout_reference: payoutReference,
      payout_status: "ENVOYE",
      provider: route.provider_rail,
      rail_layer: route.rail_layer,
      provider_rail: route.provider_rail,
      failover_used: route.failover_used,
      failover_reason: route.failover_reason,
      bank_custody_ref: route.bank_custody_ref,
      commande_id: commandeId,
      commission,
      montant_vendeur: montantVendeur,
      vendeur_telephone: sellerPhone,
      vendeur_operateur: operateur,
      signature,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur de transfert vendeur." },
      { status: 500 }
    );
  }
}
