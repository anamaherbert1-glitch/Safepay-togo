import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/server/adminAuth";
import {
  getServerEscrowMemory,
  normalizeOperator,
  normalizePhoneE164,
  pushServerAuditLog,
} from "@/lib/server/escrowEngine";
import { routeOperatorPayout } from "@/lib/server/paymentRouter";

const SETTLED_ESCROW = new Set(["LIBERE", "REMBOURSE"]);
const SETTLED_LEGACY = new Set(["completed", "cancelled"]);
const PAID_DISB_STATUSES = new Set(["ENVOYE", "ENVOYE_DIRECT", "ENVOYE_MANUEL"]);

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
  const nowIso = new Date().toISOString();
  const mem = getServerEscrowMemory();

  // =========================================================================
  // PREVIEW MODE (no Supabase env configured): execute real payout router,
  // double-pay checks, and server audit logs; client updates stub store.
  // =========================================================================
  if (!auth.supabaseAdmin) {
    if (
      action === "order_release_seller" ||
      action === "dispute_pay_seller" ||
      action === "payout_send" ||
      action === "payout_retry"
    ) {
      const commandeId = String(body.commande_id || "").trim();
      const amount = Math.round(Number(body.montant_vendeur ?? body.montant ?? 0));
      const phone = normalizePhoneE164(String(body.vendeur_telephone || ""));
      const rawOp = String(body.vendeur_operateur || "");
      const operator = normalizeOperator(rawOp) || "Mixx by Yas (Togocel)";

      if (!commandeId) {
        return NextResponse.json({ error: "Référence commande requise." }, { status: 400 });
      }

      const existing = mem.disbursements.get(commandeId);
      if (existing && PAID_DISB_STATUSES.has(String(existing.status || "ENVOYE"))) {
        return NextResponse.json(
          { error: `Double paiement bloqué : ${commandeId} a déjà été payé (${existing.payout_reference}).` },
          { status: 409 }
        );
      }

      if (!phone || !/^\+\d{8,15}$/.test(phone) || amount <= 0) {
        return NextResponse.json(
          { error: "Numéro vendeur ou montant invalide pour le payout." },
          { status: 400 }
        );
      }

      const payoutRef = `ADM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const route = await routeOperatorPayout({
        commandeId,
        payoutReference: payoutRef,
        amount,
        operateur: operator,
        telephone: phone,
        country: "TG",
        supabaseAdmin: null,
      });

      if (!route.ok) {
        mem.disbursements.set(commandeId, {
          payout_reference: payoutRef,
          commande_id: commandeId,
          amount,
          phone,
          operator,
          status: "ECHOUE",
          failure_reason: route.error || "Échec passerelle opérateur",
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          created_at: nowIso,
          updated_at: nowIso,
        });
        pushServerAuditLog({
          admin_id: auth.adminId,
          admin_label: auth.adminLabel,
          action: `${action}_failed`,
          target_id: commandeId,
          details: `${route.error || "Échec payout"} (${amount} F → ${phone})`,
        });
        return NextResponse.json(
          { error: route.error || "Échec du payout opérateur.", status: "ECHOUE" },
          { status: 502 }
        );
      }

      mem.disbursements.set(commandeId, {
        payout_reference: payoutRef,
        commande_id: commandeId,
        amount,
        phone,
        operator,
        status: "ENVOYE",
        rail_layer: route.rail_layer,
        provider_rail: route.provider_rail,
        bank_custody_ref: route.bank_custody_ref,
        created_at: nowIso,
        updated_at: nowIso,
      });

      pushServerAuditLog({
        admin_id: auth.adminId,
        admin_label: auth.adminLabel,
        action,
        target_id: commandeId,
        details: `Payout ${amount} F envoyé vers ${phone} (${operator}) · Réf ${payoutRef}`,
      });

      return NextResponse.json({
        success: true,
        payout_reference: payoutRef,
        status: "ENVOYE",
      });
    }

    if (action === "dispute_split") {
      const commandeId = String(body.commande_id || "").trim();
      const buyerAmount = Math.round(Number(body.buyer_amount ?? 0));
      const sellerAmount = Math.round(Number(body.seller_amount ?? 0));
      const lockedAmount = Math.round(Number(body.locked_amount ?? 0));
      const motif = String(body.motif || "").trim();
      const phone = normalizePhoneE164(String(body.vendeur_telephone || ""));
      const operator = normalizeOperator(String(body.vendeur_operateur || "")) || "Mixx by Yas (Togocel)";

      if (!commandeId || !motif) {
        return NextResponse.json({ error: "Commande et motif requis pour le partage." }, { status: 400 });
      }
      if (
        buyerAmount < 0 ||
        sellerAmount < 0 ||
        buyerAmount + sellerAmount <= 0 ||
        (lockedAmount > 0 && buyerAmount + sellerAmount > lockedAmount)
      ) {
        return NextResponse.json({ error: "Montants de partage invalides par rapport au solde bloqué." }, { status: 400 });
      }

      const existing = mem.disbursements.get(commandeId);
      if (existing && PAID_DISB_STATUSES.has(String(existing.status || "ENVOYE"))) {
        return NextResponse.json({ error: "Double paiement bloqué sur cette commande." }, { status: 409 });
      }

      let payoutRef: string | null = null;
      if (sellerAmount > 0) {
        payoutRef = `SPL-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
        const route = await routeOperatorPayout({
          commandeId,
          payoutReference: payoutRef,
          amount: sellerAmount,
          operateur: operator,
          telephone: phone,
          country: "TG",
          supabaseAdmin: null,
        });
        if (!route.ok) {
          return NextResponse.json({ error: route.error || "Échec du payout vendeur lors du partage." }, { status: 502 });
        }
        mem.disbursements.set(commandeId, {
          payout_reference: payoutRef,
          commande_id: commandeId,
          amount: sellerAmount,
          phone,
          operator,
          status: "ENVOYE",
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          bank_custody_ref: route.bank_custody_ref,
          created_at: nowIso,
          updated_at: nowIso,
        });
      }

      pushServerAuditLog({
        admin_id: auth.adminId,
        admin_label: auth.adminLabel,
        action: "dispute_split",
        target_id: commandeId,
        details: `Partage : ${buyerAmount} F acheteur / ${sellerAmount} F vendeur — Motif : ${motif}`,
      });

      return NextResponse.json({
        success: true,
        buyer_amount: buyerAmount,
        seller_amount: sellerAmount,
        payout_reference: payoutRef,
      });
    }

    if (action === "payout_mark_manual") {
      const commandeId = String(body.commande_id || "").trim();
      const manualRef = String(body.manual_reference || "").trim();
      if (!commandeId || manualRef.length < 3) {
        return NextResponse.json({ error: "Référence manuelle valide requise." }, { status: 400 });
      }
      const existing = mem.disbursements.get(commandeId);
      if (existing && PAID_DISB_STATUSES.has(String(existing.status || ""))) {
        return NextResponse.json({ error: "Ce payout est déjà marqué comme payé." }, { status: 409 });
      }
      mem.disbursements.set(commandeId, {
        ...(existing || {
          payout_reference: manualRef,
          amount: Number(body.montant_vendeur || 0),
          phone: String(body.vendeur_telephone || ""),
          operator: String(body.vendeur_operateur || "Mixx by Yas (Togocel)"),
          created_at: nowIso,
        }),
        commande_id: commandeId,
        payout_reference: manualRef,
        manual_reference: manualRef,
        status: "ENVOYE_MANUEL",
        updated_at: nowIso,
      });
      pushServerAuditLog({
        admin_id: auth.adminId,
        admin_label: auth.adminLabel,
        action: "payout_mark_manual",
        target_id: commandeId,
        details: `Payout payé manuellement — Réf : ${manualRef}`,
      });
      return NextResponse.json({ success: true, manual_reference: manualRef, status: "ENVOYE_MANUEL" });
    }

    if (
      action === "order_refund_buyer" ||
      action === "dispute_refund_buyer" ||
      action === "order_open_dispute" ||
      action === "user_toggle_block"
    ) {
      const targetId = String(body.commande_id || body.user_id || body.transaction_id || "").trim();
      pushServerAuditLog({
        admin_id: auth.adminId,
        admin_label: auth.adminLabel,
        action,
        target_id: targetId,
        details: String(body.reason || body.resolution || (action === "user_toggle_block" ? (body.is_active ? "Compte débloqué" : "Compte bloqué") : action)),
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  }

  // =========================================================================
  // PRODUCTION SUPABASE MODE (Authoritative Postgres state + Service Role)
  // =========================================================================
  const db = auth.supabaseAdmin;
  const adminId = auth.adminId;
  const adminLabel = auth.adminLabel;

  async function logAudit(auditAction: string, targetType: string, targetId: string, details: Record<string, unknown>) {
    try {
      await db.from("admin_audit_logs").insert({
        admin_id: adminId,
        action: auditAction,
        target_type: targetType,
        target_id: targetId,
        details: {
          ...details,
          admin_label: adminLabel,
          executed_at: nowIso,
        },
      });
    } catch {
      // Non-blocking audit log fallback
    }
  }

  // 1. Order actions: release seller, refund buyer, open dispute
  if (action === "order_release_seller" || action === "order_refund_buyer" || action === "order_open_dispute") {
    const txId = String(body.transaction_id || "").trim();
    if (!txId) return NextResponse.json({ error: "ID de commande requis." }, { status: 400 });

    const { data: tx } = await db.from("transactions").select("*").eq("id", txId).maybeSingle();
    if (!tx) return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });

    const { data: esc } = await db
      .from("transactions_escrow")
      .select("*")
      .eq("transaction_id", tx.id)
      .maybeSingle();

    const curEscrowStatut = String(esc?.statut || tx.escrow_statut || "");
    if (SETTLED_ESCROW.has(curEscrowStatut) || SETTLED_LEGACY.has(String(tx.status || ""))) {
      return NextResponse.json(
        { error: "Action bloquée : cette commande est déjà clôturée (double opération interdite)." },
        { status: 409 }
      );
    }

    const total = Number(esc?.montant_bloque ?? tx.escrow_amount ?? tx.amount ?? 0);
    const { data: wallet } = await db
      .from("wallets")
      .select("*")
      .eq("account_id", tx.account_id)
      .maybeSingle();

    if (action === "order_open_dispute") {
      const reason = String(body.reason || "Litige ouvert par Super Admin").trim();
      await db
        .from("transactions")
        .update({ status: "disputed", escrow_statut: "LITIGE", updated_at: nowIso })
        .eq("id", tx.id);
      if (esc) {
        await db
          .from("transactions_escrow")
          .update({ statut: "LITIGE", updated_at: nowIso })
          .eq("id", esc.id);
      }
      await db.from("disputes").insert({
        transaction_id: tx.id,
        opened_by: auth.adminId,
        reason,
        category: reason,
        description: reason,
        status: "open",
      });
      await logAudit("admin_open_dispute", "order", tx.commande_id || tx.id, { transaction_id: tx.id, reason });
      return NextResponse.json({ success: true, statut: "LITIGE" });
    }

    if (!wallet || Number(wallet.locked_balance || 0) < total || total <= 0) {
      return NextResponse.json(
        { error: "Solde bloqué en escrow insuffisant pour effectuer cette sortie d'argent." },
        { status: 409 }
      );
    }

    if (action === "order_refund_buyer") {
      const newBal = Number(wallet.balance || 0) + total;
      const newLocked = Math.max(0, Number(wallet.locked_balance || 0) - total);
      await db
        .from("wallets")
        .update({ balance: newBal, locked_balance: newLocked, updated_at: nowIso })
        .eq("id", wallet.id);

      await db.from("wallet_ledger").insert({
        account_id: tx.account_id,
        wallet_id: wallet.id,
        entry_type: "dispute_refund",
        amount: total,
        balance_before: Number(wallet.balance || 0),
        balance_after: newBal,
        locked_before: Number(wallet.locked_balance || 0),
        locked_after: newLocked,
        description: `Remboursement Super Admin — ${tx.commande_id || tx.id}`,
        reference_type: "transaction",
        reference_id: tx.id,
      });

      await db
        .from("transactions")
        .update({ status: "cancelled", escrow_statut: "REMBOURSE", updated_at: nowIso })
        .eq("id", tx.id);
      if (esc) {
        await db
          .from("transactions_escrow")
          .update({ statut: "REMBOURSE", montant_bloque: 0, updated_at: nowIso })
          .eq("id", esc.id);
      }

      await logAudit("admin_refund_buyer", "order", tx.commande_id || tx.id, {
        transaction_id: tx.id,
        amount: total,
      });
      return NextResponse.json({ success: true, statut: "REMBOURSE" });
    }

    // action === "order_release_seller"
    const { data: existingDisb } = await db
      .from("disbursements")
      .select("*")
      .eq("transaction_id", tx.id)
      .maybeSingle();

    if (existingDisb && PAID_DISB_STATUSES.has(String(existingDisb.status || ""))) {
      return NextResponse.json(
        { error: `Double paiement bloqué : payout déjà envoyé (${existingDisb.payout_reference}).` },
        { status: 409 }
      );
    }

    const comm = Number(tx.commission ?? Math.round(total * 0.03));
    const net = Math.max(0, total - comm);
    const sellerPhone = normalizePhoneE164(String(tx.payout_phone || tx.seller_phone || ""));
    const sellerOp = normalizeOperator(String(tx.payout_operator || tx.recipient_operator || "")) || "Mixx by Yas (Togocel)";
    const cmdId = String(tx.commande_id || tx.id);
    const payoutRef = `ADM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const route = await routeOperatorPayout({
      commandeId: cmdId,
      payoutReference: payoutRef,
      amount: net,
      operateur: sellerOp,
      telephone: sellerPhone,
      country: tx.seller_country || "TG",
      supabaseAdmin: db,
    });

    if (!route.ok) {
      await db.from("disbursements").upsert(
        {
          commande_id: cmdId,
          transaction_id: tx.id,
          payout_reference: payoutRef,
          amount: net,
          commission: comm,
          phone: sellerPhone,
          operator: sellerOp,
          status: "ECHOUE",
          failure_reason: route.error || "Échec transfert opérateur",
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          updated_at: nowIso,
        },
        { onConflict: "commande_id" }
      );
      await logAudit("admin_release_seller_failed", "order", cmdId, {
        transaction_id: tx.id,
        error: route.error,
      });
      return NextResponse.json(
        { error: route.error || "Payout échoué côté opérateur." },
        { status: 502 }
      );
    }

    await db
      .from("wallets")
      .update({
        locked_balance: Math.max(0, Number(wallet.locked_balance || 0) - total),
        updated_at: nowIso,
      })
      .eq("id", wallet.id);

    const { data: ent } = await db.from("enterprise_account").select("solde").eq("id", "cyenoo_main").maybeSingle();
    if (ent) {
      await db
        .from("enterprise_account")
        .update({ solde: Number(ent.solde || 0) + comm, updated_at: nowIso })
        .eq("id", "cyenoo_main");
    }

    await db
      .from("transactions")
      .update({
        status: "completed",
        escrow_statut: "LIBERE",
        payout_reference: payoutRef,
        payout_status: "ENVOYE",
        updated_at: nowIso,
      })
      .eq("id", tx.id);

    if (esc) {
      await db
        .from("transactions_escrow")
        .update({
          statut: "LIBERE",
          montant_bloque: 0,
          payout_reference: payoutRef,
          payout_status: "ENVOYE",
          updated_at: nowIso,
        })
        .eq("id", esc.id);
    }

    await db.from("disbursements").upsert(
      {
        commande_id: cmdId,
        transaction_id: tx.id,
        payout_reference: payoutRef,
        amount: net,
        commission: comm,
        phone: sellerPhone,
        operator: sellerOp,
        status: "ENVOYE",
        rail_layer: route.rail_layer,
        provider_rail: route.provider_rail,
        bank_custody_ref: route.bank_custody_ref,
        updated_at: nowIso,
      },
      { onConflict: "commande_id" }
    );

    await logAudit("admin_release_seller", "order", cmdId, {
      transaction_id: tx.id,
      net,
      commission: comm,
      payout_reference: payoutRef,
    });

    return NextResponse.json({ success: true, statut: "VALIDE", payout_reference: payoutRef });
  }

  // 2. Dispute decisions: refund_buyer, pay_seller, split
  if (action === "dispute_refund_buyer" || action === "dispute_pay_seller" || action === "dispute_split") {
    const disputeId = String(body.dispute_id || "").trim();
    if (!disputeId) return NextResponse.json({ error: "ID litige requis." }, { status: 400 });

    const { data: disp } = await db.from("disputes").select("*").eq("id", disputeId).maybeSingle();
    if (!disp) return NextResponse.json({ error: "Litige introuvable." }, { status: 404 });
    if (disp.status !== "open" && disp.status !== "under_review") {
      return NextResponse.json({ error: "Ce litige a déjà été tranché." }, { status: 409 });
    }

    const { data: tx } = await db.from("transactions").select("*").eq("id", disp.transaction_id).maybeSingle();
    if (!tx) return NextResponse.json({ error: "Commande liée introuvable." }, { status: 404 });

    if (SETTLED_ESCROW.has(String(tx.escrow_statut || "")) || SETTLED_LEGACY.has(String(tx.status || ""))) {
      return NextResponse.json({ error: "Double règlement bloqué : commande déjà clôturée." }, { status: 409 });
    }

    const total = Number(tx.escrow_amount ?? tx.amount ?? 0);
    const { data: wallet } = await db.from("wallets").select("*").eq("account_id", tx.account_id).maybeSingle();
    if (!wallet || Number(wallet.locked_balance || 0) < total || total <= 0) {
      return NextResponse.json({ error: "Solde bloqué en escrow insuffisant." }, { status: 409 });
    }

    const cmdId = String(tx.commande_id || tx.id);
    const sellerPhone = normalizePhoneE164(String(tx.payout_phone || tx.seller_phone || ""));
    const sellerOp = normalizeOperator(String(tx.payout_operator || tx.recipient_operator || "")) || "Mixx by Yas (Togocel)";

    if (action === "dispute_refund_buyer") {
      const reason = String(body.resolution || "Remboursement intégral acheteur par Super Admin.").trim();
      const newBal = Number(wallet.balance || 0) + total;
      const newLocked = Math.max(0, Number(wallet.locked_balance || 0) - total);

      await db.from("wallets").update({ balance: newBal, locked_balance: newLocked, updated_at: nowIso }).eq("id", wallet.id);
      await db.from("wallet_ledger").insert({
        account_id: tx.account_id,
        wallet_id: wallet.id,
        entry_type: "dispute_refund",
        amount: total,
        balance_before: Number(wallet.balance || 0),
        balance_after: newBal,
        locked_before: Number(wallet.locked_balance || 0),
        locked_after: newLocked,
        description: `Litige remboursé (${cmdId})`,
        reference_type: "transaction",
        reference_id: tx.id,
      });
      await db.from("transactions").update({ status: "cancelled", escrow_statut: "REMBOURSE", updated_at: nowIso }).eq("id", tx.id);
      await db.from("transactions_escrow").update({ statut: "REMBOURSE", montant_bloque: 0, updated_at: nowIso }).eq("transaction_id", tx.id);
      await db.from("disputes").update({ status: "resolved_buyer", resolution: reason, updated_at: nowIso }).eq("id", disp.id);
      await logAudit("dispute_refund_buyer", "order", cmdId, { dispute_id: disp.id, amount: total, reason });
      return NextResponse.json({ success: true, status: "resolved_buyer" });
    }

    const { data: existingDisb } = await db
      .from("disbursements")
      .select("*")
      .eq("transaction_id", tx.id)
      .maybeSingle();
    if (existingDisb && PAID_DISB_STATUSES.has(String(existingDisb.status || ""))) {
      return NextResponse.json({ error: "Double paiement bloqué sur cette commande." }, { status: 409 });
    }

    if (action === "dispute_pay_seller") {
      const comm = Number(tx.commission ?? Math.round(total * 0.03));
      const net = Math.max(0, total - comm);
      const payoutRef = `ADM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const route = await routeOperatorPayout({
        commandeId: cmdId,
        payoutReference: payoutRef,
        amount: net,
        operateur: sellerOp,
        telephone: sellerPhone,
        country: tx.seller_country || "TG",
        supabaseAdmin: db,
      });
      if (!route.ok) {
        return NextResponse.json({ error: route.error || "Échec du payout vendeur." }, { status: 502 });
      }
      await db.from("wallets").update({ locked_balance: Math.max(0, Number(wallet.locked_balance || 0) - total), updated_at: nowIso }).eq("id", wallet.id);
      const { data: ent } = await db.from("enterprise_account").select("solde").eq("id", "cyenoo_main").maybeSingle();
      if (ent) {
        await db.from("enterprise_account").update({ solde: Number(ent.solde || 0) + comm, updated_at: nowIso }).eq("id", "cyenoo_main");
      }
      await db.from("transactions").update({ status: "completed", escrow_statut: "LIBERE", payout_reference: payoutRef, payout_status: "ENVOYE", updated_at: nowIso }).eq("id", tx.id);
      await db.from("transactions_escrow").update({ statut: "LIBERE", montant_bloque: 0, payout_reference: payoutRef, payout_status: "ENVOYE", updated_at: nowIso }).eq("transaction_id", tx.id);
      await db.from("disputes").update({ status: "resolved_seller", resolution: String(body.resolution || "Fonds versés au vendeur par Super Admin."), updated_at: nowIso }).eq("id", disp.id);
      await db.from("disbursements").upsert(
        {
          commande_id: cmdId,
          transaction_id: tx.id,
          payout_reference: payoutRef,
          amount: net,
          commission: comm,
          phone: sellerPhone,
          operator: sellerOp,
          status: "ENVOYE",
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          bank_custody_ref: route.bank_custody_ref,
          updated_at: nowIso,
        },
        { onConflict: "commande_id" }
      );
      await logAudit("dispute_pay_seller", "order", cmdId, { dispute_id: disp.id, net, payout_reference: payoutRef });
      return NextResponse.json({ success: true, status: "resolved_seller", payout_reference: payoutRef });
    }

    // action === "dispute_split"
    const buyerAmt = Math.round(Number(body.buyer_amount ?? 0));
    const sellerAmt = Math.round(Number(body.seller_amount ?? 0));
    const motif = String(body.motif || "").trim();
    if (!motif || buyerAmt < 0 || sellerAmt < 0 || buyerAmt + sellerAmt <= 0 || buyerAmt + sellerAmt > total) {
      return NextResponse.json({ error: "Montants de partage ou motif invalides." }, { status: 400 });
    }

    let payoutRef: string | null = null;
    const remainderComm = Math.max(0, total - buyerAmt - sellerAmt);

    if (sellerAmt > 0) {
      payoutRef = `SPL-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const route = await routeOperatorPayout({
        commandeId: cmdId,
        payoutReference: payoutRef,
        amount: sellerAmt,
        operateur: sellerOp,
        telephone: sellerPhone,
        country: tx.seller_country || "TG",
        supabaseAdmin: db,
      });
      if (!route.ok) {
        return NextResponse.json({ error: route.error || "Échec du payout vendeur lors du partage." }, { status: 502 });
      }
      await db.from("disbursements").upsert(
        {
          commande_id: cmdId,
          transaction_id: tx.id,
          payout_reference: payoutRef,
          amount: sellerAmt,
          commission: remainderComm,
          phone: sellerPhone,
          operator: sellerOp,
          status: "ENVOYE",
          rail_layer: route.rail_layer,
          provider_rail: route.provider_rail,
          bank_custody_ref: route.bank_custody_ref,
          updated_at: nowIso,
        },
        { onConflict: "commande_id" }
      );
    }

    const newBal = Number(wallet.balance || 0) + buyerAmt;
    const newLocked = Math.max(0, Number(wallet.locked_balance || 0) - total);
    await db.from("wallets").update({ balance: newBal, locked_balance: newLocked, updated_at: nowIso }).eq("id", wallet.id);

    if (buyerAmt > 0) {
      await db.from("wallet_ledger").insert({
        account_id: tx.account_id,
        wallet_id: wallet.id,
        entry_type: "dispute_refund",
        amount: buyerAmt,
        balance_before: Number(wallet.balance || 0),
        balance_after: newBal,
        locked_before: Number(wallet.locked_balance || 0),
        locked_after: newLocked,
        description: `Partage litige (part acheteur) — ${cmdId}`,
        reference_type: "transaction",
        reference_id: tx.id,
      });
    }

    if (remainderComm > 0) {
      const { data: ent } = await db.from("enterprise_account").select("solde").eq("id", "cyenoo_main").maybeSingle();
      if (ent) {
        await db.from("enterprise_account").update({ solde: Number(ent.solde || 0) + remainderComm, updated_at: nowIso }).eq("id", "cyenoo_main");
      }
    }

    await db.from("transactions").update({
      status: "completed",
      escrow_statut: "LIBERE",
      payout_reference: payoutRef,
      payout_status: sellerAmt > 0 ? "ENVOYE" : "REMBOURSE",
      updated_at: nowIso,
    }).eq("id", tx.id);
    await db.from("transactions_escrow").update({
      statut: "LIBERE",
      montant_bloque: 0,
      payout_reference: payoutRef,
      payout_status: sellerAmt > 0 ? "ENVOYE" : "REMBOURSE",
      updated_at: nowIso,
    }).eq("transaction_id", tx.id);
    await db.from("disputes").update({
      status: "resolved_split",
      split_buyer_amount: buyerAmt,
      split_seller_amount: sellerAmt,
      resolution: `Partage : ${buyerAmt} F acheteur / ${sellerAmt} F vendeur — ${motif}`,
      updated_at: nowIso,
    }).eq("id", disp.id);

    await logAudit("dispute_split_settlement", "order", cmdId, {
      dispute_id: disp.id,
      buyer_amount: buyerAmt,
      seller_amount: sellerAmt,
      motif,
      payout_reference: payoutRef,
    });

    return NextResponse.json({
      success: true,
      status: "resolved_split",
      buyer_amount: buyerAmt,
      seller_amount: sellerAmt,
      payout_reference: payoutRef,
    });
  }

  // 3. Payout actions: send, retry, mark manual
  if (action === "payout_send" || action === "payout_retry" || action === "payout_mark_manual") {
    const commandeId = String(body.commande_id || "").trim();
    if (!commandeId) return NextResponse.json({ error: "Référence commande requise." }, { status: 400 });

    const { data: disb } = await db
      .from("disbursements")
      .select("*")
      .eq("commande_id", commandeId)
      .maybeSingle();

    if (!disb) return NextResponse.json({ error: "Payout introuvable." }, { status: 404 });
    if (PAID_DISB_STATUSES.has(String(disb.status || ""))) {
      return NextResponse.json(
        { error: `Double paiement bloqué : ce payout est déjà ${disb.status} (${disb.payout_reference}).` },
        { status: 409 }
      );
    }

    if (action === "payout_mark_manual") {
      const manualRef = String(body.manual_reference || "").trim();
      if (manualRef.length < 3) {
        return NextResponse.json({ error: "Référence manuelle valide requise." }, { status: 400 });
      }
      await db
        .from("disbursements")
        .update({
          status: "ENVOYE_MANUEL",
          manual_reference: manualRef,
          payout_reference: manualRef,
          updated_at: nowIso,
        })
        .eq("id", disb.id);

      if (disb.transaction_id) {
        await db
          .from("transactions")
          .update({ payout_reference: manualRef, payout_status: "ENVOYE_MANUEL", updated_at: nowIso })
          .eq("id", disb.transaction_id);
      }

      await logAudit("payout_mark_manual", "order", commandeId, { manual_reference: manualRef });
      return NextResponse.json({ success: true, status: "ENVOYE_MANUEL", manual_reference: manualRef });
    }

    const newRef = `RTRY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const route = await routeOperatorPayout({
      commandeId,
      payoutReference: newRef,
      amount: Number(disb.amount || 0),
      operateur: String(disb.operator || "Mixx by Yas (Togocel)"),
      telephone: normalizePhoneE164(String(disb.phone || "")),
      country: "TG",
      supabaseAdmin: db,
    });

    if (!route.ok) {
      await db
        .from("disbursements")
        .update({
          status: "ECHOUE",
          failure_reason: route.error || "Échec lors de la tentative opérateur",
          updated_at: nowIso,
        })
        .eq("id", disb.id);
      await logAudit(`${action}_failed`, "order", commandeId, { error: route.error });
      return NextResponse.json({ error: route.error || "Échec du payout." }, { status: 502 });
    }

    await db
      .from("disbursements")
      .update({
        status: "ENVOYE",
        payout_reference: newRef,
        failure_reason: null,
        rail_layer: route.rail_layer,
        provider_rail: route.provider_rail,
        bank_custody_ref: route.bank_custody_ref,
        updated_at: nowIso,
      })
      .eq("id", disb.id);

    if (disb.transaction_id) {
      await db
        .from("transactions")
        .update({ payout_reference: newRef, payout_status: "ENVOYE", updated_at: nowIso })
        .eq("id", disb.transaction_id);
    }

    await logAudit(action, "order", commandeId, { payout_reference: newRef, amount: disb.amount });
    return NextResponse.json({ success: true, status: "ENVOYE", payout_reference: newRef });
  }

  // 4. User Block / Unblock
  if (action === "user_toggle_block") {
    const targetUserId = String(body.user_id || "").trim();
    const isActive = Boolean(body.is_active);
    if (!targetUserId) return NextResponse.json({ error: "ID utilisateur requis." }, { status: 400 });

    await db
      .from("accounts")
      .update({ is_active: isActive, updated_at: nowIso })
      .eq("user_id", targetUserId);

    await logAudit(
      isActive ? "unblock_user" : "block_user",
      "user",
      targetUserId,
      { is_active: isActive }
    );
    return NextResponse.json({ success: true, is_active: isActive });
  }

  return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
}
