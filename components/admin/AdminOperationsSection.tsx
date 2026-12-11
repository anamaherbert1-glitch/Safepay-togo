"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Download,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Truck,
  UserCheck,
  UserX,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  type AdminDisbursementItem,
  type AdminFetchFn,
  type AdminLedgerItem,
  type AdminQrTransferItem,
  type AdminRechargeItem,
  type AdminTxItem,
  type AdminUserItem,
  formatDateTime,
  formatFcfa,
  sanitizeCsvCell,
  toOperatorCode,
} from "./types";

type Props = {
  initialTab?: string;
  users: AdminUserItem[];
  transactions: AdminTxItem[];
  rechargements: AdminRechargeItem[];
  disbursements: AdminDisbursementItem[];
  qrTransfers: AdminQrTransferItem[];
  ledger: AdminLedgerItem[];
  isSupabaseMode: boolean;
  adminFetch: AdminFetchFn;
  onRefresh: () => Promise<void>;
  notifyToast: (msg: string, isError?: boolean) => void;
};

type CanonicalOrderStatus = "PAYE_BLOQUE" | "EN_LIVRAISON" | "LITIGE" | "VALIDE" | "REMBOURSE";

function toCanonicalOrderStatus(tx: AdminTxItem): CanonicalOrderStatus {
  const esc = String(tx.escrow_statut || "").toUpperCase();
  const st = String(tx.status || "").toLowerCase();
  if (esc === "REMBOURSE" || st === "cancelled") return "REMBOURSE";
  if (esc === "LIBERE" || st === "completed") return "VALIDE";
  if (esc === "LITIGE" || st === "disputed") return "LITIGE";
  if (esc === "EXPEDIE" || st === "delivered") return "EN_LIVRAISON";
  return "PAYE_BLOQUE";
}

function railBadgeLabel(rail?: string) {
  if (!rail) return "Moov / Yas Direct";
  if (rail === "moov_flooz_direct") return "Moov Flooz Direct";
  if (rail === "yas_mixx_direct") return "Yas Mixx Direct";
  if (rail === "intouch_togo") return "InTouch Togo";
  if (rail === "intouch_waemu") return "InTouch UEMOA";
  return rail;
}

export function AdminOperationsSection({
  initialTab = "users",
  users,
  transactions,
  rechargements,
  disbursements,
  qrTransfers,
  ledger,
  isSupabaseMode,
  adminFetch,
  onRefresh,
  notifyToast,
}: Props) {
  const [subtab, setSubtab] = useState<"users" | "transactions" | "qr" | "payouts" | "rechargements">(
    initialTab === "transactions" ||
      initialTab === "rechargements" ||
      initialTab === "qr" ||
      initialTab === "payouts"
      ? initialTab
      : "users"
  );
  const [ledgerView, setLedgerView] = useState<"unified" | "rechargements" | "ledger">("unified");
  const [search, setSearch] = useState("");
  const [txFilter, setTxFilter] = useState<string>("all");
  const [opFilter, setOpFilter] = useState<string>("ALL");
  const [payoutTab, setPayoutTab] = useState<"pending" | "failed">("pending");
  const [txLedgerSearch, setTxLedgerSearch] = useState("");
  const [manualRefs, setManualRefs] = useState<Record<string, string>>({});

  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);
  const [selectedTx, setSelectedTx] = useState<AdminTxItem | null>(null);

  const [disputeMotif, setDisputeMotif] = useState("");
  const [walletDelta, setWalletDelta] = useState("");
  const [walletReason, setWalletReason] = useState("Crédit promotionnel créateur");
  const [notifTitle, setNotifTitle] = useState("");
  const [notifBody, setNotifBody] = useState("");
  const [busy, setBusy] = useState(false);

  // Enrich users with orders & disputes stats
  const usersWithStats = useMemo(() => {
    return users.map((u) => {
      const userOrders = transactions.filter(
        (tx) =>
          (u.id && tx.buyer_user_id === u.id) ||
          (u.phone && (tx.buyer_phone === u.phone || tx.seller_phone === u.phone))
      );
      const disputesCount = userOrders.filter((tx) => toCanonicalOrderStatus(tx) === "LITIGE").length;
      const disputeRate = userOrders.length > 0 ? Math.round((disputesCount / userOrders.length) * 100) : 0;
      return {
        user: u,
        orders: userOrders,
        ordersCount: userOrders.length,
        disputesCount,
        disputeRate,
      };
    });
  }, [users, transactions]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return usersWithStats;
    return usersWithStats.filter(
      ({ user: u }) =>
        (u.full_name || "").toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        (u.payout_phone || "").toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q)
    );
  }, [usersWithStats, search]);

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      const st = toCanonicalOrderStatus(t);
      if (txFilter !== "all" && st !== txFilter) return false;
      const opCode = toOperatorCode(t.payout_operator || t.recipient_operator);
      if (opFilter !== "ALL" && opCode !== opFilter) return false;
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        (t.commande_id || "").toLowerCase().includes(q) ||
        (t.buyer_name || "").toLowerCase().includes(q) ||
        (t.buyer_phone || "").toLowerCase().includes(q) ||
        t.seller_phone.toLowerCase().includes(q) ||
        (t.recipient_operator || "").toLowerCase().includes(q)
      );
    });
  }, [transactions, txFilter, opFilter, search]);

  const filteredQr = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return qrTransfers;
    return qrTransfers.filter(
      (item) =>
        item.transfer_code.toLowerCase().includes(q) ||
        item.sender_phone.toLowerCase().includes(q) ||
        item.recipient_phone.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [qrTransfers, search]);

  const pendingPayouts = useMemo(
    () =>
      disbursements.filter((d) => {
        const st = String(d.statut || d.status || "EN_ATTENTE").toUpperCase();
        return st === "EN_ATTENTE" || st === "PENDING";
      }),
    [disbursements]
  );

  const failedPayouts = useMemo(
    () =>
      disbursements.filter((d) => {
        const st = String(d.statut || d.status || "").toUpperCase();
        return st === "ECHOUE" || st === "FAILED";
      }),
    [disbursements]
  );

  const displayedPayouts = useMemo(
    () => (payoutTab === "pending" ? pendingPayouts : failedPayouts),
    [payoutTab, pendingPayouts, failedPayouts]
  );

  // Unified Transactions Table: COLLECTE / PAYOUT / REMBOURSEMENT
  const unifiedTransactions = useMemo(() => {
    const list: Array<{
      id: string;
      date: string;
      ref_cyenoo: string;
      id_operateur: string;
      type: "COLLECTE" | "PAYOUT" | "REMBOURSEMENT";
      montant: number;
      statut: string;
      operateur: "FLOOZ" | "YAS";
    }> = [];

    for (const r of rechargements) {
      list.push({
        id: `col-${r.id || r.reference_operateur}`,
        date: r.created_at || "",
        ref_cyenoo: r.reference_operateur || r.id,
        id_operateur: r.provider_tx_id || r.reference_operateur || "—",
        type: "COLLECTE",
        montant: Number(r.montant || 0),
        statut: r.statut || "EN_ATTENTE",
        operateur: toOperatorCode(r.operateur),
      });
    }

    for (const d of disbursements) {
      list.push({
        id: `pay-${d.id || d.commande_id}`,
        date: d.created_at || "",
        ref_cyenoo: d.commande_id,
        id_operateur: d.manual_reference || d.payout_reference || "—",
        type: "PAYOUT",
        montant: Number(d.montant_vendeur || 0),
        statut: String(d.statut || d.status || "EN_ATTENTE"),
        operateur: toOperatorCode(d.vendeur_operateur),
      });
    }

    const refundedOrders = transactions.filter((tx) => toCanonicalOrderStatus(tx) === "REMBOURSE");
    for (const tx of refundedOrders) {
      list.push({
        id: `ref-${tx.id}`,
        date: tx.updated_at || tx.created_at,
        ref_cyenoo: tx.commande_id || tx.id,
        id_operateur: tx.provider_reference || tx.payout_reference || "PORTEFEUILLE",
        type: "REMBOURSEMENT",
        montant: Number(tx.amount || 0),
        statut: "REMBOURSE",
        operateur: toOperatorCode(tx.payout_operator || tx.recipient_operator),
      });
    }

    if (refundedOrders.length === 0) {
      for (const l of ledger) {
        if (l.entry_type === "refund" || l.entry_type === "dispute_refund") {
          list.push({
            id: `led-${l.id}`,
            date: l.created_at,
            ref_cyenoo: String(l.reference_id || l.id),
            id_operateur: "PORTEFEUILLE",
            type: "REMBOURSEMENT",
            montant: Number(l.amount || 0),
            statut: "REMBOURSE",
            operateur: "YAS",
          });
        }
      }
    }

    const q = (txLedgerSearch || search).trim().toLowerCase();
    const sorted = list.sort((a, b) => (a.date < b.date ? 1 : -1));
    if (!q) return sorted;
    return sorted.filter(
      (row) =>
        row.ref_cyenoo.toLowerCase().includes(q) ||
        row.id_operateur.toLowerCase().includes(q)
    );
  }, [rechargements, disbursements, transactions, ledger, txLedgerSearch, search]);

  function exportMonthCsv() {
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthRows = unifiedTransactions.filter((t) => {
      if (!t.date) return false;
      const d = new Date(t.date);
      if (Number.isNaN(d.getTime())) return false;
      return (
        d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
      );
    });
    const rows = monthRows.length > 0 ? monthRows : unifiedTransactions;
    const header = [
      "Date",
      "Ref Cyenoo",
      "ID Operateur",
      "Type",
      "Montant (FCFA)",
      "Statut",
      "Operateur",
    ].map(sanitizeCsvCell);

    const lines = [
      header.join(","),
      ...rows.map((r) =>
        [
          formatDateTime(r.date),
          r.ref_cyenoo,
          r.id_operateur,
          r.type,
          r.montant,
          r.statut,
          r.operateur,
        ]
          .map(sanitizeCsvCell)
          .join(",")
      ),
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cyenoo-transactions-${monthPrefix}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notifyToast(`Export CSV généré (${rows.length} ligne${rows.length > 1 ? "s" : ""}).`);
  }

  async function toggleUserStatus(user: AdminUserItem) {
    setBusy(true);
    try {
      const nextActive = !user.is_active;
      const res = await adminFetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "user_toggle_block",
          user_id: user.id,
          is_active: nextActive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        notifyToast(json?.error || "Action refusée.", true);
        return;
      }

      if (!isSupabaseMode) {
        const s = createClient();
        const { error } = await s.rpc("admin_set_account_status", {
          p_user_id: user.id,
          p_is_active: nextActive,
        });
        if (error) {
          notifyToast(error.message, true);
          return;
        }
      }

      notifyToast(nextActive ? "Utilisateur débloqué." : "Utilisateur bloqué.");
      setSelectedUser((prev) =>
        prev && prev.id === user.id ? { ...prev, is_active: nextActive } : prev
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function adjustWallet(sign: 1 | -1) {
    if (!selectedUser) return;
    const raw = Number(walletDelta);
    if (!Number.isFinite(raw) || raw <= 0) {
      notifyToast("Entrez un montant valide.", true);
      return;
    }
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_adjust_wallet", {
      p_user_id: selectedUser.id,
      p_amount: sign * raw,
      p_reason: walletReason.trim() || "Ajustement créateur",
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    setWalletDelta("");
    notifyToast(
      sign > 0
        ? `+${formatFcfa(raw)} crédités sur le portefeuille.`
        : `-${formatFcfa(raw)} débités du portefeuille.`
    );
    await onRefresh();
    setSelectedUser((prev) =>
      prev
        ? {
            ...prev,
            wallet_balance: Math.max(0, Number(prev.wallet_balance || 0) + sign * raw),
          }
        : null
    );
  }

  async function sendDirectNotification() {
    if (!selectedUser || !notifTitle.trim() || !notifBody.trim()) {
      notifyToast("Titre et message requis.", true);
      return;
    }
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_send_notification", {
      p_user_id: selectedUser.id,
      p_title: notifTitle.trim(),
      p_message: notifBody.trim(),
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    setNotifTitle("");
    setNotifBody("");
    notifyToast("Notification envoyée à l'utilisateur.");
    await onRefresh();
  }

  async function runAutoRelease72h() {
    setBusy(true);
    try {
      const s = createClient();
      const [apiRes, rpcRes] = await Promise.all([
        fetch("/api/escrow/auto-release", { method: "POST" }).then((r) => r.json()).catch(() => null),
        s.rpc("check_auto_release_escrow"),
      ]);
      const count = Number(
        (rpcRes.data as { released_count?: number } | null)?.released_count ??
          apiRes?.released_count ??
          0
      );
      notifyToast(
        count > 0
          ? `${count} commande(s) > 72h libérée(s) automatiquement vers les vendeurs.`
          : "Vérification 72h effectuée : aucune commande arrivée à échéance."
      );
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Erreur lors de la vérification 72h.", true);
    } finally {
      setBusy(false);
    }
  }

  async function interveneTransaction(
    tx: AdminTxItem,
    action: "ship" | "completed" | "cancelled" | "open_dispute"
  ) {
    setBusy(true);
    try {
      const s = createClient();
      if (action === "ship") {
        const { error } = await s.rpc("admin_transaction_action", {
          p_transaction_id: tx.id,
          p_action: "ship",
        });
        if (error) throw error;
        notifyToast("Commande marquée en livraison (compte à rebours 72h activé).");
        setSelectedTx(null);
        await onRefresh();
        return;
      }

      const cmdId = tx.commande_id || `#${tx.id.slice(0, 6)}`;
      const apiAction =
        action === "completed"
          ? "order_release_seller"
          : action === "cancelled"
            ? "order_refund_buyer"
            : "order_open_dispute";

      const sellerNet = Number(
        tx.seller_net ?? Math.max(0, Number(tx.amount || 0) - Number(tx.commission || 0))
      );

      const res = await adminFetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: apiAction,
          transaction_id: tx.id,
          commande_id: cmdId,
          montant_vendeur: sellerNet,
          vendeur_telephone: tx.payout_phone || tx.seller_phone,
          vendeur_operateur:
            tx.payout_operator || tx.recipient_operator || "Mixx by Yas (Togocel)",
          reason: disputeMotif.trim() || "Litige ouvert par Super Admin",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "Action refusée par le serveur.");
      }

      if (!isSupabaseMode) {
        const rpcAction =
          action === "open_dispute"
            ? "open_dispute"
            : action === "completed"
              ? "completed"
              : "cancelled";
        const { error } = await s.rpc("admin_transaction_action", {
          p_transaction_id: tx.id,
          p_action: rpcAction,
          p_payout_reference: json?.payout_reference,
          p_reason: disputeMotif.trim() || undefined,
        });
        if (error) throw error;
      }

      notifyToast(
        action === "completed"
          ? `Commande validée et payout vendeur exécuté (${json?.payout_reference || "OK"}).`
          : action === "cancelled"
            ? "Commande remboursée vers le portefeuille de l'acheteur."
            : "Litige ouvert sur la commande."
      );
      setDisputeMotif("");
      setSelectedTx(null);
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Action impossible.", true);
    } finally {
      setBusy(false);
    }
  }

  async function handlePayoutAction(
    d: AdminDisbursementItem,
    action: "payout_send" | "payout_retry" | "payout_mark_manual"
  ) {
    const manualRef = (manualRefs[d.commande_id] || "").trim();
    if (action === "payout_mark_manual" && manualRef.length < 3) {
      notifyToast("Saisissez une référence manuelle valide.", true);
      return;
    }

    setBusy(true);
    try {
      const res = await adminFetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          commande_id: d.commande_id,
          montant_vendeur: d.montant_vendeur,
          vendeur_telephone: d.vendeur_telephone,
          vendeur_operateur: d.vendeur_operateur,
          manual_reference: manualRef,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "Échec de l'opération payout.");
      }

      if (!isSupabaseMode) {
        const s = createClient();
        await s.rpc("admin_payout_action", {
          p_commande_id: d.commande_id,
          p_action:
            action === "payout_mark_manual"
              ? "mark_manual"
              : action === "payout_retry"
                ? "retry"
                : "send",
          p_manual_reference: manualRef || undefined,
          p_payout_reference: json?.payout_reference,
        });
      }

      if (action === "payout_mark_manual") {
        setManualRefs((prev) => ({ ...prev, [d.commande_id]: "" }));
        notifyToast(`Payout ${d.commande_id} marqué payé manuellement (${manualRef}).`);
      } else {
        notifyToast(`Payout ${d.commande_id} envoyé (${json?.payout_reference || "OK"}).`);
      }
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Action payout impossible.", true);
    } finally {
      setBusy(false);
    }
  }

  async function cancelQrTransfer(item: AdminQrTransferItem) {
    setBusy(true);
    try {
      const s = createClient();
      await s.rpc("admin_cancel_qr_transfer", {
        p_transfer_id: item.id,
        p_reason: "Annulé par administration Cyenoo",
      });
      await adminFetch("/api/admin/infrastructure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_qr_transfer", transfer_id: item.id }),
      }).catch(() => {});
      notifyToast(`Transfert QR ${item.transfer_code} annulé.`);
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Annulation QR impossible.", true);
    } finally {
      setBusy(false);
    }
  }

  const selectedTxStatus = selectedTx ? toCanonicalOrderStatus(selectedTx) : null;
  const selectedUserStats = selectedUser
    ? usersWithStats.find((entry) => entry.user.id === selectedUser.id)
    : null;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="cs-toolbar" style={{ marginBottom: 0 }}>
        <div className="cs-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subtab === "users"}
            className={`cs-tab${subtab === "users" ? " active" : ""}`}
            onClick={() => setSubtab("users")}
          >
            Utilisateurs ({users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subtab === "transactions"}
            className={`cs-tab${subtab === "transactions" ? " active" : ""}`}
            onClick={() => setSubtab("transactions")}
          >
            Commandes Escrow ({transactions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subtab === "qr"}
            className={`cs-tab${subtab === "qr" ? " active" : ""}`}
            onClick={() => setSubtab("qr")}
          >
            Transferts QR Directs ({qrTransfers.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subtab === "payouts"}
            className={`cs-tab${subtab === "payouts" ? " active" : ""}`}
            onClick={() => setSubtab("payouts")}
          >
            Payouts ({disbursements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subtab === "rechargements"}
            className={`cs-tab${subtab === "rechargements" ? " active" : ""}`}
            onClick={() => setSubtab("rechargements")}
          >
            Transactions &amp; Ledger ({unifiedTransactions.length})
          </button>
        </div>

        <div className="cs-search-wrap">
          <Search size={16} className="cs-search-icon" />
          <input
            className="cs-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subtab === "users"
                ? "Rechercher nom, numéro, retrait…"
                : subtab === "qr"
                  ? "Rechercher code QRT, expéditeur, bénéficiaire…"
                  : "Rechercher référence Cyenoo, ID opérateur, numéro…"
            }
          />
        </div>
      </div>

      {subtab === "users" && (
        <section className="cs-card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="cs-table-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Numéro &amp; Nom</th>
                  <th>Inscrit le</th>
                  <th className="cs-num">Commandes</th>
                  <th className="cs-num">Litiges</th>
                  <th>Statut</th>
                  <th className="cs-num">Solde / Escrow</th>
                  <th className="cs-num">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 32, color: "var(--cs-muted)" }}>
                      Aucun utilisateur trouvé.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map(({ user: u, ordersCount, disputesCount }) => (
                    <tr key={u.id}>
                      <td>
                        <strong style={{ display: "block" }}>{u.full_name || "Sans nom"}</strong>
                        <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {u.phone}
                        </span>
                      </td>
                      <td className="tabular-nums" style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>
                        {formatDateTime(u.created_at)}
                      </td>
                      <td className="cs-num">{ordersCount}</td>
                      <td className="cs-num" style={{ color: disputesCount > 0 ? "var(--cs-red)" : undefined }}>
                        {disputesCount}
                      </td>
                      <td>
                        <span className={`cs-status ${u.is_active ? "success" : "danger"}`}>
                          {u.is_active ? <UserCheck size={15} /> : <UserX size={15} />}
                          {u.is_active ? "Actif" : "Bloqué"}
                        </span>
                      </td>
                      <td className="cs-num">
                        <strong style={{ display: "block" }}>{formatFcfa(u.wallet_balance)}</strong>
                        <span style={{ fontSize: 11.5, color: "var(--cs-muted)" }}>
                          Escrow : {formatFcfa(u.locked_balance)}
                        </span>
                      </td>
                      <td className="cs-num">
                        <button
                          type="button"
                          className="cs-btn cs-btn-secondary cs-btn-sm"
                          onClick={() => setSelectedUser(u)}
                        >
                          Fiche
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subtab === "transactions" && (
        <section className="cs-card" style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div className="cs-tabs">
                {[
                  { key: "all", label: "Toutes" },
                  { key: "PAYE_BLOQUE", label: "Payé & Bloqué" },
                  { key: "EN_LIVRAISON", label: "En livraison" },
                  { key: "LITIGE", label: "Litige" },
                  { key: "VALIDE", label: "Validé" },
                  { key: "REMBOURSE", label: "Remboursées" },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={`cs-tab${txFilter === f.key ? " active" : ""}`}
                    onClick={() => setTxFilter(f.key)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <select
                className="cs-select"
                style={{ width: 150, minHeight: 36 }}
                value={opFilter}
                onChange={(e) => setOpFilter(e.target.value)}
                aria-label="Filtrer par opérateur"
              >
                <option value="ALL">Opérateur : Tous</option>
                <option value="FLOOZ">FLOOZ (Moov)</option>
                <option value="YAS">YAS (Mixx)</option>
              </select>
            </div>

            <button
              type="button"
              className="cs-btn cs-btn-secondary cs-btn-sm"
              disabled={busy}
              onClick={() => void runAutoRelease72h()}
            >
              <RefreshCw size={14} />
              <span>Vérifier Auto-Validation 72h</span>
            </button>
          </div>

          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Référence &amp; Produit</th>
                  <th>Acheteur</th>
                  <th>Vendeur</th>
                  <th>Opérateur</th>
                  <th>Statut</th>
                  <th className="cs-num">Montant</th>
                  <th>Date</th>
                  <th className="cs-num">Contrôle</th>
                </tr>
              </thead>
              <tbody>
                {filteredTx.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: 32, color: "var(--cs-muted)" }}>
                      Aucune commande dans ce filtre.
                    </td>
                  </tr>
                ) : (
                  filteredTx.map((tx) => {
                    const st = toCanonicalOrderStatus(tx);
                    const opCode = toOperatorCode(tx.payout_operator || tx.recipient_operator);
                    return (
                      <tr key={tx.id}>
                        <td>
                          <strong style={{ display: "block" }}>
                            {tx.commande_id || `#${tx.id.slice(0, 8)}`}
                          </strong>
                          <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>{tx.description}</span>
                        </td>
                        <td>
                          <strong style={{ display: "block", fontSize: 12.5 }}>{tx.buyer_name || "Acheteur"}</strong>
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {tx.buyer_phone || "—"}
                          </span>
                        </td>
                        <td>
                          <strong style={{ display: "block", fontSize: 12.5 }}>{tx.seller_name || "Vendeur"}</strong>
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {tx.payout_phone || tx.seller_phone}
                          </span>
                        </td>
                        <td>
                          <span className="cs-status info">{opCode}</span>
                        </td>
                        <td>
                          {st === "VALIDE" ? (
                            <span className="cs-status success"><CheckCircle2 size={15} /> Validé</span>
                          ) : st === "EN_LIVRAISON" ? (
                            <span className="cs-status warning"><Truck size={15} /> En livraison</span>
                          ) : st === "PAYE_BLOQUE" ? (
                            <span className="cs-status info"><ShieldCheck size={15} /> Payé &amp; Bloqué</span>
                          ) : st === "LITIGE" ? (
                            <span className="cs-status danger"><AlertTriangle size={15} /> Litige</span>
                          ) : (
                            <span className="cs-status muted">Remboursé</span>
                          )}
                        </td>
                        <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(tx.amount)}</td>
                        <td className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {formatDateTime(tx.created_at)}
                        </td>
                        <td className="cs-num">
                          <button
                            type="button"
                            className="cs-btn cs-btn-secondary cs-btn-sm"
                            onClick={() => {
                              setSelectedTx(tx);
                              setDisputeMotif("");
                            }}
                          >
                            Inspecter
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subtab === "qr" && (
        <section className="cs-card" style={{ display: "grid", gap: 14 }}>
          <div className="cs-card-head" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <QrCode size={18} color="var(--cs-accent)" />
              <div>
                <h2 className="cs-card-title">Transferts QR Directs (Sans blocage Escrow)</h2>
                <p className="cs-card-sub">
                  Correspondance stricte du numéro destinataire + confirmation biométrique chez l&apos;expéditeur
                </p>
              </div>
            </div>
          </div>

          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Code QR &amp; Objet</th>
                  <th>Expéditeur</th>
                  <th>Destinataire Mobile Money</th>
                  <th>Statut</th>
                  <th className="cs-num">Montant</th>
                  <th className="cs-num">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredQr.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: 32, color: "var(--cs-muted)" }}>
                      Aucun transfert QR direct enregistré.
                    </td>
                  </tr>
                ) : (
                  filteredQr.map((qr) => (
                    <tr key={qr.id}>
                      <td>
                        <strong className="tabular-nums" style={{ display: "block" }}>
                          {qr.transfer_code}
                        </strong>
                        <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {qr.description} · {formatDateTime(qr.created_at)}
                        </span>
                      </td>
                      <td>
                        <strong style={{ display: "block" }}>{qr.sender_name || "Expéditeur"}</strong>
                        <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {qr.sender_phone}
                        </span>
                      </td>
                      <td>
                        <strong style={{ display: "block" }}>{qr.recipient_operator}</strong>
                        <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {qr.recipient_phone}
                        </span>
                      </td>
                      <td>
                        {qr.statut === "ENVOYE_DIRECT" ? (
                          <span className="cs-status success"><CheckCircle2 size={15} /> Envoyé Direct</span>
                        ) : qr.statut === "SCANNE_ATTENTE_BIOMETRIE" ? (
                          <span className="cs-status info"><ShieldCheck size={15} /> Attente Biométrie</span>
                        ) : qr.statut === "ANNULE" ? (
                          <span className="cs-status muted">Annulé</span>
                        ) : (
                          <span className="cs-status warning"><Clock size={15} /> Attente Scan</span>
                        )}
                      </td>
                      <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(qr.montant)}</td>
                      <td className="cs-num">
                        {qr.statut === "EN_ATTENTE_SCAN" || qr.statut === "SCANNE_ATTENTE_BIOMETRIE" ? (
                          <button
                            type="button"
                            className="cs-btn cs-btn-danger cs-btn-sm"
                            disabled={busy}
                            onClick={() => void cancelQrTransfer(qr)}
                          >
                            Annuler
                          </button>
                        ) : (
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {qr.payout_reference || "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subtab === "payouts" && (
        <section className="cs-card" style={{ display: "grid", gap: 14 }}>
          <div className="cs-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="cs-card-title">Payouts Vendeurs (Mobile Money)</h2>
              <p className="cs-card-sub">
                Envoi direct, relance des échecs et enregistrement de référence manuelle
              </p>
            </div>
            <div className="cs-tabs">
              <button
                type="button"
                className={`cs-tab${payoutTab === "pending" ? " active" : ""}`}
                onClick={() => setPayoutTab("pending")}
              >
                En attente ({pendingPayouts.length})
              </button>
              <button
                type="button"
                className={`cs-tab${payoutTab === "failed" ? " active" : ""}`}
                onClick={() => setPayoutTab("failed")}
              >
                Échoués ({failedPayouts.length})
              </button>
            </div>
          </div>

            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Commande</th>
                    <th>Vendeur Mobile Money</th>
                    <th>Statut &amp; Motif / Réf</th>
                    <th className="cs-num">Net Vendeur</th>
                    <th className="cs-num">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedPayouts.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "var(--cs-muted)" }}>
                        Aucun payout dans cet onglet.
                      </td>
                    </tr>
                  ) : (
                    displayedPayouts.map((d) => {
                      const st = String(d.statut || d.status || "EN_ATTENTE").toUpperCase();
                      const isPending = st === "EN_ATTENTE" || st === "PENDING";
                      const isFailed = st === "ECHOUE" || st === "FAILED";
                      return (
                        <tr key={d.id || d.commande_id}>
                          <td>
                            <strong style={{ display: "block" }}>{d.commande_id}</strong>
                            <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                              {formatDateTime(d.created_at)}
                            </span>
                          </td>
                          <td>
                            <strong style={{ display: "block" }}>{toOperatorCode(d.vendeur_operateur)}</strong>
                            <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                              {d.vendeur_telephone}
                            </span>
                          </td>
                          <td>
                            <span className={`cs-status ${isFailed ? "danger" : isPending ? "warning" : "success"}`}>
                              {st}
                            </span>
                            {isFailed && (
                              <span style={{ display: "block", fontSize: 12, color: "var(--cs-red)", marginTop: 2 }}>
                                {d.failure_reason || d.reason || "Échec opérateur"}
                              </span>
                            )}
                            {!isFailed && (
                              <span className="tabular-nums" style={{ display: "block", fontSize: 11.5, color: "var(--cs-muted)", marginTop: 2 }}>
                                {d.manual_reference || d.payout_reference || railBadgeLabel(d.provider_rail)}
                              </span>
                            )}
                          </td>
                          <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(d.montant_vendeur)}</td>
                          <td className="cs-num">
                            {isPending && (
                              <button
                                type="button"
                                className="cs-btn cs-btn-primary cs-btn-sm"
                                disabled={busy}
                                onClick={() => void handlePayoutAction(d, "payout_send")}
                              >
                                Envoyer
                              </button>
                            )}
                            {isFailed && (
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  className="cs-btn cs-btn-primary cs-btn-sm"
                                  disabled={busy}
                                  onClick={() => void handlePayoutAction(d, "payout_retry")}
                                >
                                  Relancer
                                </button>
                                <input
                                  className="cs-input"
                                  style={{ width: 130, minHeight: 34, padding: "4px 8px", fontSize: 12 }}
                                  value={manualRefs[d.commande_id] || ""}
                                  onChange={(e) =>
                                    setManualRefs((prev) => ({ ...prev, [d.commande_id]: e.target.value }))
                                  }
                                  placeholder="Réf manuelle…"
                                />
                                <button
                                  type="button"
                                  className="cs-btn cs-btn-secondary cs-btn-sm"
                                  disabled={busy}
                                  onClick={() => void handlePayoutAction(d, "payout_mark_manual")}
                                >
                                  Valider manuel
                                </button>
                              </div>
                            )}
                            {!isPending && !isFailed && (
                              <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                                {d.manual_reference || d.payout_reference || "—"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
        </section>
      )}

      {subtab === "rechargements" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="cs-tabs">
            <button
              type="button"
              className={`cs-tab${ledgerView === "unified" ? " active" : ""}`}
              onClick={() => setLedgerView("unified")}
            >
              Transactions unifiées ({unifiedTransactions.length})
            </button>
            <button
              type="button"
              className={`cs-tab${ledgerView === "rechargements" ? " active" : ""}`}
              onClick={() => setLedgerView("rechargements")}
            >
              Rechargements Webhook ({rechargements.length})
            </button>
            <button
              type="button"
              className={`cs-tab${ledgerView === "ledger" ? " active" : ""}`}
              onClick={() => setLedgerView("ledger")}
            >
              Grand livre Portefeuille ({ledger.length})
            </button>
          </div>

          {ledgerView === "unified" && (
          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Transactions (Collecte, Payout, Remboursement)</h2>
                <p className="cs-card-sub">
                  Recherche par référence Cyenoo ou ID opérateur et export CSV mensuel
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  className="cs-input"
                  style={{ width: 220, minHeight: 36 }}
                  value={txLedgerSearch}
                  onChange={(e) => setTxLedgerSearch(e.target.value)}
                  placeholder="Réf Cyenoo ou ID opérateur…"
                />
                <button
                  type="button"
                  className="cs-btn cs-btn-secondary cs-btn-sm"
                  onClick={exportMonthCsv}
                >
                  <Download size={14} />
                  <span>Export CSV du mois</span>
                </button>
              </div>
            </div>

            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Réf Cyenoo</th>
                    <th>ID Opérateur</th>
                    <th>Type</th>
                    <th className="cs-num">Montant</th>
                    <th>Statut</th>
                    <th>Opérateur</th>
                  </tr>
                </thead>
                <tbody>
                  {unifiedTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: 24, color: "var(--cs-muted)" }}>
                        Aucune transaction trouvée.
                      </td>
                    </tr>
                  ) : (
                    unifiedTransactions.slice(0, 60).map((row) => (
                      <tr key={row.id}>
                        <td className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {formatDateTime(row.date)}
                        </td>
                        <td className="tabular-nums" style={{ fontWeight: 700 }}>{row.ref_cyenoo}</td>
                        <td className="tabular-nums" style={{ fontSize: 12.5 }}>{row.id_operateur}</td>
                        <td>
                          <span className={`cs-status ${row.type === "COLLECTE" ? "info" : row.type === "PAYOUT" ? "success" : "warning"}`}>
                            {row.type}
                          </span>
                        </td>
                        <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(row.montant)}</td>
                        <td style={{ fontSize: 12.5 }}>{row.statut}</td>
                        <td>{row.operateur}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
          )}

          {ledgerView === "rechargements" && (
          <section className="cs-card">
            <div className="cs-card-head">
              <div>
                <h2 className="cs-card-title">Rechargements Webhook (Flooz, Mixx by Yas &amp; InTouch)</h2>
                <p className="cs-card-sub">
                  Seule la confirmation webhook valide l&apos;ajout de fonds + cantonnement bancaire
                </p>
              </div>
            </div>

            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Référence &amp; Banque</th>
                    <th>Opérateur &amp; Tél</th>
                    <th>Couche / Rail</th>
                    <th>Statut</th>
                    <th className="cs-num">Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {rechargements.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "var(--cs-muted)" }}>
                        Aucun rechargement enregistré.
                      </td>
                    </tr>
                  ) : (
                    rechargements.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong className="tabular-nums" style={{ display: "block" }}>
                            {r.reference_operateur}
                          </strong>
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {r.bank_custody_ref ? `${r.bank_custody_ref} · ` : ""}
                            {formatDateTime(r.created_at)}
                          </span>
                        </td>
                        <td>
                          <strong style={{ display: "block" }}>{r.operateur}</strong>
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {r.telephone}
                          </span>
                        </td>
                        <td>
                          <strong style={{ display: "block", fontSize: 12.5 }}>
                            {railBadgeLabel(r.provider_rail || r.aggregateur)}
                          </strong>
                          {r.failover_used && (
                            <span className="cs-pill warning" style={{ marginTop: 4 }}>
                              Secours InTouch
                            </span>
                          )}
                        </td>
                        <td>
                          {r.statut === "CONFIRME" ? (
                            <span className="cs-status success"><CheckCircle2 size={15} /> CONFIRME</span>
                          ) : r.statut === "ECHOUE" ? (
                            <span className="cs-status danger"><XCircle size={15} /> ECHOUE</span>
                          ) : (
                            <span className="cs-status warning"><Clock size={15} /> EN_ATTENTE</span>
                          )}
                        </td>
                        <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(r.montant)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
          )}

          {ledgerView === "ledger" && (
          <section className="cs-card">
            <div className="cs-card-head">
              <div>
                <h2 className="cs-card-title">Grand livre Portefeuille (Ledger)</h2>
                <p className="cs-card-sub">Historique comptable immuable des mouvements</p>
              </div>
            </div>
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Description</th>
                    <th>Date</th>
                    <th className="cs-num">Montant</th>
                    <th className="cs-num">Solde après</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "var(--cs-muted)" }}>
                        Aucun mouvement comptable.
                      </td>
                    </tr>
                  ) : (
                    ledger.slice(0, 25).map((entry) => (
                      <tr key={entry.id}>
                        <td style={{ fontWeight: 600 }}>{entry.entry_type}</td>
                        <td>{entry.description}</td>
                        <td className="tabular-nums" style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>
                          {formatDateTime(entry.created_at)}
                        </td>
                        <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(entry.amount)}</td>
                        <td className="cs-num">{formatFcfa(entry.balance_after)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
          )}
        </div>
      )}

      {/* User Drawer */}
      {selectedUser && (
        <div className="cs-backdrop" onClick={() => setSelectedUser(null)}>
          <aside className="cs-drawer" onClick={(e) => e.stopPropagation()} aria-label="Détails utilisateur">
            <div className="cs-drawer-head">
              <div>
                <h2 className="cs-card-title">{selectedUser.full_name || "Utilisateur"}</h2>
                <p className="cs-card-sub tabular-nums">
                  {selectedUser.phone} · Inscrit le {formatDateTime(selectedUser.created_at)}
                </p>
              </div>
              <button
                type="button"
                className="cs-btn cs-btn-secondary cs-btn-sm"
                onClick={() => setSelectedUser(null)}
                aria-label="Fermer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="cs-grid-2" style={{ gap: 10 }}>
              <div className="cs-card" style={{ padding: 14 }}>
                <span className="cs-kpi-label">Commandes / Taux de litige</span>
                <strong className="tabular-nums" style={{ display: "block", fontSize: 17, marginTop: 4 }}>
                  {selectedUserStats?.ordersCount ?? 0} cmd · {selectedUserStats?.disputeRate ?? 0}% litige
                </strong>
              </div>
              <div className="cs-card" style={{ padding: 14 }}>
                <span className="cs-kpi-label">Solde / Escrow</span>
                <strong className="tabular-nums" style={{ display: "block", fontSize: 17, marginTop: 4 }}>
                  {formatFcfa(selectedUser.wallet_balance)}
                </strong>
              </div>
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 10 }}>
              <strong style={{ fontSize: 14 }}>Statut du compte</strong>
              <button
                type="button"
                className={`cs-btn ${selectedUser.is_active ? "cs-btn-danger" : "cs-btn-success"}`}
                disabled={busy}
                onClick={() => void toggleUserStatus(selectedUser)}
              >
                {selectedUser.is_active ? "Bloquer l'utilisateur" : "Débloquer l'utilisateur"}
              </button>
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 10 }}>
              <strong style={{ fontSize: 14 }}>
                Liste de ses commandes ({selectedUserStats?.orders.length ?? 0})
              </strong>
              {!selectedUserStats || selectedUserStats.orders.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--cs-muted)" }}>
                  Aucune commande associée à cet utilisateur.
                </p>
              ) : (
                <div style={{ display: "grid", gap: 8, maxHeight: 200, overflowY: "auto" }}>
                  {selectedUserStats.orders.slice(0, 15).map((o) => (
                    <div
                      key={o.id}
                      style={{
                        padding: "8px 10px",
                        border: "1px solid var(--cs-border)",
                        borderRadius: 9,
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <div>
                        <strong style={{ display: "block" }}>
                          {o.commande_id || `#${o.id.slice(0, 6)}`} · {o.description}
                        </strong>
                        <span style={{ color: "var(--cs-muted)" }}>{toCanonicalOrderStatus(o)}</span>
                      </div>
                      <strong className="tabular-nums">{formatFcfa(o.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Wallet size={17} color="var(--cs-accent)" />
                <strong style={{ fontSize: 14 }}>Ajustement manuel du portefeuille</strong>
              </div>
              <label className="cs-field">
                <span>Montant (FCFA)</span>
                <input
                  className="cs-input tabular-nums"
                  inputMode="numeric"
                  value={walletDelta}
                  onChange={(e) => setWalletDelta(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="Ex. 5000"
                />
              </label>
              <label className="cs-field">
                <span>Motif visible dans l&apos;historique</span>
                <input
                  className="cs-input"
                  value={walletReason}
                  onChange={(e) => setWalletReason(e.target.value)}
                />
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="cs-btn cs-btn-success cs-btn-sm"
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={() => void adjustWallet(1)}
                >
                  Créditer (+)
                </button>
                <button
                  type="button"
                  className="cs-btn cs-btn-danger cs-btn-sm"
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={() => void adjustWallet(-1)}
                >
                  Débiter (-)
                </button>
              </div>
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Bell size={17} color="var(--cs-accent)" />
                <strong style={{ fontSize: 14 }}>Envoyer une notification directe</strong>
              </div>
              <input
                className="cs-input"
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="Titre de la notification"
              />
              <textarea
                className="cs-textarea"
                value={notifBody}
                onChange={(e) => setNotifBody(e.target.value)}
                placeholder="Message envoyé directement sur le téléphone de l'utilisateur…"
              />
              <button
                type="button"
                className="cs-btn cs-btn-primary cs-btn-sm"
                disabled={busy}
                onClick={() => void sendDirectNotification()}
              >
                <Send size={15} />
                <span>Envoyer la notification</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Order Detail Drawer */}
      {selectedTx && (
        <div className="cs-backdrop" onClick={() => setSelectedTx(null)}>
          <aside className="cs-drawer" onClick={(e) => e.stopPropagation()} aria-label="Inspection commande">
            <div className="cs-drawer-head">
              <div>
                <h2 className="cs-card-title">
                  {selectedTx.commande_id ? `${selectedTx.commande_id} · ` : ""}
                  {selectedTx.description}
                </h2>
                <p className="cs-card-sub">
                  {selectedTxStatus} · {formatDateTime(selectedTx.created_at)}
                </p>
              </div>
              <button
                type="button"
                className="cs-btn cs-btn-secondary cs-btn-sm"
                onClick={() => setSelectedTx(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 10 }}>
              <strong style={{ fontSize: 13.5 }}>Infos acheteur / vendeur / produit</strong>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>Acheteur</span>
                <strong className="tabular-nums">
                  {selectedTx.buyer_name || "Acheteur"} ({selectedTx.buyer_phone || "—"})
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>Vendeur</span>
                <strong className="tabular-nums">
                  {selectedTx.seller_name || "Vendeur"} ({selectedTx.payout_phone || selectedTx.seller_phone})
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>Opérateur</span>
                <strong>{toOperatorCode(selectedTx.payout_operator || selectedTx.recipient_operator)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>Preuve opérateur (transaction_id)</span>
                <strong className="tabular-nums">
                  {selectedTx.payout_reference || selectedTx.provider_reference || selectedTx.commande_id || selectedTx.id}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>Montant bloqué</span>
                <strong className="tabular-nums">{formatFcfa(selectedTx.amount)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>Commission Cyenoo (3%)</span>
                <strong className="tabular-nums">{formatFcfa(selectedTx.commission)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, paddingTop: 8, borderTop: "1px solid var(--cs-border)" }}>
                <span>Net versé au vendeur</span>
                <strong className="tabular-nums">
                  {formatFcfa(selectedTx.seller_net ?? Math.max(0, Number(selectedTx.amount) - Number(selectedTx.commission)))}
                </strong>
              </div>
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Timeline Escrow</strong>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>1. Paiement</span>
                <strong className="tabular-nums">{formatDateTime(selectedTx.created_at)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>2. Livraison</span>
                <strong className="tabular-nums">
                  {selectedTx.expedie_at ? formatDateTime(selectedTx.expedie_at) : "En attente"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--cs-muted)" }}>3. Validation / Clôture</span>
                <strong className="tabular-nums">
                  {selectedTxStatus === "VALIDE" || selectedTxStatus === "REMBOURSE"
                    ? formatDateTime(selectedTx.updated_at || selectedTx.auto_release_at)
                    : selectedTx.auto_release_at
                      ? `Auto : ${formatDateTime(selectedTx.auto_release_at)}`
                      : "En attente"}
                </strong>
              </div>
            </div>

            {(selectedTxStatus === "PAYE_BLOQUE" ||
              selectedTxStatus === "EN_LIVRAISON" ||
              selectedTxStatus === "LITIGE") && (
              <div className="cs-card" style={{ display: "grid", gap: 10 }}>
                <strong style={{ fontSize: 14 }}>Actions commande</strong>
                {selectedTxStatus === "PAYE_BLOQUE" && (
                  <button
                    type="button"
                    className="cs-btn cs-btn-secondary"
                    disabled={busy}
                    onClick={() => void interveneTransaction(selectedTx, "ship")}
                  >
                    <Truck size={16} />
                    <span>Marquer comme expédiée</span>
                  </button>
                )}
                <button
                  type="button"
                  className="cs-btn cs-btn-success"
                  disabled={busy}
                  onClick={() => void interveneTransaction(selectedTx, "completed")}
                >
                  <CheckCircle2 size={16} />
                  <span>Valider et payer le vendeur</span>
                </button>
                <button
                  type="button"
                  className="cs-btn cs-btn-danger"
                  disabled={busy}
                  onClick={() => void interveneTransaction(selectedTx, "cancelled")}
                >
                  <XCircle size={16} />
                  <span>Rembourser l&apos;acheteur</span>
                </button>
                {selectedTxStatus !== "LITIGE" && (
                  <div style={{ display: "grid", gap: 6, paddingTop: 6, borderTop: "1px solid var(--cs-border)" }}>
                    <input
                      className="cs-input"
                      value={disputeMotif}
                      onChange={(e) => setDisputeMotif(e.target.value)}
                      placeholder="Motif du litige (optionnel)…"
                    />
                    <button
                      type="button"
                      className="cs-btn cs-btn-secondary"
                      disabled={busy}
                      onClick={() => void interveneTransaction(selectedTx, "open_dispute")}
                    >
                      <AlertTriangle size={16} />
                      <span>Ouvrir litige</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
