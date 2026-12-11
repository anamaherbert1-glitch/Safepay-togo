import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/server/adminAuth";
import { getServerEscrowMemory } from "@/lib/server/escrowEngine";

export async function GET(req: Request) {
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const mem = getServerEscrowMemory();

  if (!auth.supabaseAdmin) {
    return NextResponse.json({
      mode: "preview",
      admin: { id: auth.adminId, label: auth.adminLabel },
      memory: {
        rechargements: Array.from(mem.rechargements.values()),
        disbursements: Array.from(mem.disbursements.entries()).map(([commande_id, d]) => ({
          commande_id,
          ...d,
        })),
        webhook_logs: mem.webhookLogs,
        audit_logs: mem.adminAuditLogs,
      },
    });
  }

  const db = auth.supabaseAdmin;

  const [
    txRes,
    escRes,
    dispRes,
    evidRes,
    disbRes,
    rechRes,
    ledgerRes,
    profRes,
    accRes,
    walRes,
    whRes,
    auditRes,
  ] = await Promise.all([
    db.from("transactions").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("transactions_escrow").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("disputes").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("dispute_evidence").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("disbursements").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("rechargements").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("wallet_ledger").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("profiles").select("id,full_name,phone,payout_operator,payout_phone,country,role,created_at").order("created_at", { ascending: false }).limit(500),
    db.from("accounts").select("id,user_id,phone,name,is_active,created_at").limit(500),
    db.from("wallets").select("id,account_id,balance,locked_balance").limit(500),
    db.from("webhook_logs").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(200),
  ]);

  const accountsByUserId = new Map<string, any>();
  const accountsById = new Map<string, any>();
  for (const a of accRes.data || []) {
    accountsByUserId.set(a.user_id, a);
    accountsById.set(a.id, a);
  }

  const walletsByAccountId = new Map<string, any>();
  for (const w of walRes.data || []) {
    walletsByAccountId.set(w.account_id, w);
  }

  const profilesById = new Map<string, any>();
  for (const p of profRes.data || []) {
    profilesById.set(p.id, p);
  }

  const escrowByTxId = new Map<string, any>();
  for (const e of escRes.data || []) {
    if (e.transaction_id) escrowByTxId.set(e.transaction_id, e);
  }

  const evidenceByDisputeId = new Map<string, any[]>();
  for (const ev of evidRes.data || []) {
    const arr = evidenceByDisputeId.get(ev.dispute_id) || [];
    arr.push(ev);
    evidenceByDisputeId.set(ev.dispute_id, arr);
  }

  const orders = (txRes.data || []).map((tx: any) => {
    const acc = accountsById.get(tx.account_id);
    const buyerProf = acc ? profilesById.get(acc.user_id) : null;
    const sellerProf = tx.seller_id ? profilesById.get(tx.seller_id) : null;
    const esc = escrowByTxId.get(tx.id);
    return {
      ...tx,
      buyer_user_id: acc?.user_id || null,
      buyer_name: buyerProf?.full_name || acc?.name || "Acheteur",
      buyer_phone: tx.buyer_phone || buyerProf?.phone || acc?.phone || "—",
      seller_name: sellerProf?.full_name || "Vendeur",
      escrow_statut: esc?.statut || tx.escrow_statut || null,
      montant_bloque: Number(esc?.montant_bloque ?? tx.escrow_amount ?? tx.amount ?? 0),
      expedie_at: esc?.expedie_at || tx.expedie_at || null,
      auto_release_at: esc?.auto_release_at || tx.auto_release_at || null,
      payout_reference: esc?.payout_reference || tx.payout_reference || null,
      payout_status: esc?.payout_status || tx.payout_status || null,
    };
  });

  const orderById = new Map(orders.map((o: any) => [o.id, o]));

  const disputes = (dispRes.data || []).map((d: any) => {
    const tx = orderById.get(d.transaction_id);
    const openerProf = d.opened_by ? profilesById.get(d.opened_by) : null;
    const evRows = evidenceByDisputeId.get(d.id) || [];
    return {
      ...d,
      commande_id: tx?.commande_id || d.commande_id || String(d.transaction_id).slice(0, 8),
      opened_by_name: openerProf?.full_name || tx?.buyer_name || "Acheteur",
      opened_by_phone: openerProf?.phone || tx?.buyer_phone || "—",
      montant_bloque: Number(tx?.montant_bloque ?? tx?.escrow_amount ?? tx?.amount ?? 0),
      evidence_rows: evRows,
    };
  });

  const payouts = (disbRes.data || []).map((d: any) => ({
    ...d,
    vendeur_telephone: d.phone,
    vendeur_operateur: d.operator,
    montant_brut: Number(d.amount || 0) + Number(d.commission || 0),
    commission_cyenoo: Number(d.commission || 0),
    montant_vendeur: Number(d.amount || 0),
    statut: d.status,
  }));

  const users = (profRes.data || []).map((p: any) => {
    const acc = accountsByUserId.get(p.id);
    const wal = acc ? walletsByAccountId.get(acc.id) : null;
    return {
      id: p.id,
      phone: p.phone,
      full_name: p.full_name || "—",
      created_at: p.created_at,
      is_active: acc?.is_active ?? true,
      wallet_balance: Number(wal?.balance || 0),
      locked_balance: Number(wal?.locked_balance || 0),
    };
  });

  // Merge webhook logs from DB + server memory
  const whMap = new Map<string, any>();
  for (const w of [...(whRes.data || []), ...mem.webhookLogs]) {
    if (w?.id && !whMap.has(w.id)) whMap.set(w.id, w);
  }
  const webhook_logs = Array.from(whMap.values()).sort((a, b) =>
    a.created_at < b.created_at ? 1 : -1
  );

  return NextResponse.json({
    mode: "supabase",
    admin: { id: auth.adminId, label: auth.adminLabel },
    orders,
    disputes,
    payouts,
    rechargements: rechRes.data || [],
    ledger: ledgerRes.data || [],
    users,
    webhook_logs,
    audit_logs: auditRes.data || [],
  });
}
