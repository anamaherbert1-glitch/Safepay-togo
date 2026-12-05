"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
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
  type AdminLedgerItem,
  type AdminRechargeItem,
  type AdminTxItem,
  type AdminUserItem,
  formatDateTime,
  formatFcfa,
} from "./types";

type Props = {
  initialTab?: string;
  users: AdminUserItem[];
  transactions: AdminTxItem[];
  rechargements: AdminRechargeItem[];
  disbursements: AdminDisbursementItem[];
  ledger: AdminLedgerItem[];
  onRefresh: () => Promise<void>;
  notifyToast: (msg: string, isError?: boolean) => void;
};

export function AdminOperationsSection({
  initialTab = "users",
  users,
  transactions,
  rechargements,
  disbursements,
  ledger,
  onRefresh,
  notifyToast,
}: Props) {
  const [subtab, setSubtab] = useState<"users" | "transactions" | "rechargements">(
    initialTab === "transactions" || initialTab === "rechargements" ? initialTab : "users"
  );
  const [search, setSearch] = useState("");
  const [txFilter, setTxFilter] = useState("all");
  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);
  const [selectedTx, setSelectedTx] = useState<AdminTxItem | null>(null);

  const [walletDelta, setWalletDelta] = useState("");
  const [walletReason, setWalletReason] = useState("Crédit promotionnel créateur");
  const [notifTitle, setNotifTitle] = useState("");
  const [notifBody, setNotifBody] = useState("");
  const [busy, setBusy] = useState(false);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.full_name || "").toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        (u.payout_phone || "").toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q)
    );
  }, [users, search]);

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (txFilter !== "all" && t.status !== txFilter) return false;
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        (t.commande_id || "").toLowerCase().includes(q) ||
        t.seller_phone.toLowerCase().includes(q) ||
        (t.recipient_operator || "").toLowerCase().includes(q)
      );
    });
  }, [transactions, txFilter, search]);

  async function toggleUserStatus(user: AdminUserItem) {
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_set_account_status", {
      p_user_id: user.id,
      p_is_active: !user.is_active,
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    notifyToast(!user.is_active ? "Compte réactivé." : "Compte suspendu.");
    setSelectedUser((prev) => (prev && prev.id === user.id ? { ...prev, is_active: !user.is_active } : prev));
    await onRefresh();
  }

  async function updateKyc(user: AdminUserItem, status: string) {
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_set_kyc_status", {
      p_user_id: user.id,
      p_kyc_status: status,
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    notifyToast(`Statut KYC mis à jour : ${status}.`);
    setSelectedUser((prev) => (prev && prev.id === user.id ? { ...prev, kyc_status: status } : prev));
    await onRefresh();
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

  async function interveneTransaction(tx: AdminTxItem, action: "ship" | "completed" | "cancelled") {
    setBusy(true);
    try {
      let payoutRef: string | undefined;
      if (action === "completed") {
        const disbRes = await fetch("/api/escrow/disburse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commande_id: tx.commande_id || `#${tx.id.slice(0, 6)}`,
            vendeur_telephone: tx.payout_phone || tx.seller_phone,
            vendeur_operateur: tx.payout_operator || tx.recipient_operator || "Mixx by Yas (Togocel)",
            montant_total: Number(tx.amount),
            commission_percent: 3,
          }),
        });
        const disbJson = await disbRes.json();
        if (!disbRes.ok || !disbJson?.success) {
          throw new Error(disbJson?.error || "Échec du transfert vers le vendeur.");
        }
        payoutRef = disbJson.payout_reference;
      }

      const s = createClient();
      const { error } = await s.rpc("admin_transaction_action", {
        p_transaction_id: tx.id,
        p_action: action,
        p_payout_reference: payoutRef,
      });
      if (error) throw error;

      notifyToast(
        action === "ship"
          ? "Commande marquée expédiée (compte à rebours 72h activé)."
          : action === "completed"
            ? "Fonds libérés directement vers le numéro Mobile Money du vendeur."
            : "Commande remboursée vers le portefeuille de l'acheteur."
      );
      setSelectedTx(null);
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Action impossible.", true);
    } finally {
      setBusy(false);
    }
  }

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
            aria-selected={subtab === "rechargements"}
            className={`cs-tab${subtab === "rechargements" ? " active" : ""}`}
            onClick={() => setSubtab("rechargements")}
          >
            Webhooks &amp; Transferts ({rechargements.length + disbursements.length})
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
                ? "Rechercher nom, téléphone, retrait…"
                : "Rechercher commande #ID, objet, numéro…"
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
                  <th>Utilisateur</th>
                  <th>Retrait Vendeur</th>
                  <th>KYC</th>
                  <th>État</th>
                  <th className="cs-num">Solde</th>
                  <th className="cs-num">Escrow</th>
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
                  filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong style={{ display: "block" }}>{u.full_name || "Sans nom"}</strong>
                        <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {u.phone}
                        </span>
                      </td>
                      <td>
                        <strong style={{ display: "block", fontSize: 12.5 }}>
                          {u.payout_operator || "Mixx by Yas"}
                        </strong>
                        <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {u.payout_phone || u.phone}
                        </span>
                      </td>
                      <td>
                        <span className={`cs-status ${u.kyc_status === "verified" ? "success" : u.kyc_status === "rejected" ? "danger" : "warning"}`}>
                          {u.kyc_status === "verified" ? "Vérifié" : u.kyc_status === "rejected" ? "Refusé" : "En attente"}
                        </span>
                      </td>
                      <td>
                        <span className={`cs-status ${u.is_active ? "success" : "danger"}`}>
                          {u.is_active ? <UserCheck size={15} /> : <UserX size={15} />}
                          {u.is_active ? "Actif" : "Suspendu"}
                        </span>
                      </td>
                      <td className="cs-num" style={{ fontWeight: 700 }}>
                        {formatFcfa(u.wallet_balance)}
                      </td>
                      <td className="cs-num" style={{ color: "var(--cs-muted)" }}>
                        {formatFcfa(u.locked_balance)}
                      </td>
                      <td className="cs-num">
                        <button
                          type="button"
                          className="cs-btn cs-btn-secondary cs-btn-sm"
                          onClick={() => setSelectedUser(u)}
                        >
                          Gérer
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
          <div className="cs-tabs">
            {[
              { key: "all", label: "Toutes" },
              { key: "funded", label: "Payées & Bloquées" },
              { key: "delivered", label: "Expédiées" },
              { key: "disputed", label: "Litiges" },
              { key: "completed", label: "Libérées" },
              { key: "cancelled", label: "Remboursées" },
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

          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Commande</th>
                  <th>Vendeur</th>
                  <th>Opérateur</th>
                  <th>Statut Escrow</th>
                  <th className="cs-num">Montant</th>
                  <th className="cs-num">Commission 3%</th>
                  <th className="cs-num">Contrôle</th>
                </tr>
              </thead>
              <tbody>
                {filteredTx.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 32, color: "var(--cs-muted)" }}>
                      Aucune commande dans ce filtre.
                    </td>
                  </tr>
                ) : (
                  filteredTx.map((tx) => (
                    <tr key={tx.id}>
                      <td>
                        <strong style={{ display: "block" }}>
                          {tx.commande_id ? `${tx.commande_id} · ` : ""}
                          {tx.description}
                        </strong>
                        <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>{formatDateTime(tx.created_at)}</span>
                      </td>
                      <td className="tabular-nums">{tx.seller_phone}</td>
                      <td>{tx.recipient_operator || "Mixx by Yas"}</td>
                      <td>
                        {tx.status === "completed" ? (
                          <span className="cs-status success"><CheckCircle2 size={15} /> Libéré</span>
                        ) : tx.status === "delivered" ? (
                          <span className="cs-status warning"><Truck size={15} /> Expédié</span>
                        ) : tx.status === "funded" ? (
                          <span className="cs-status info"><ShieldCheck size={15} /> Payé &amp; Bloqué</span>
                        ) : tx.status === "disputed" ? (
                          <span className="cs-status danger"><AlertTriangle size={15} /> Litige</span>
                        ) : tx.status === "cancelled" ? (
                          <span className="cs-status muted">Remboursé</span>
                        ) : (
                          <span className="cs-status warning"><Clock size={15} /> En attente</span>
                        )}
                      </td>
                      <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(tx.amount)}</td>
                      <td className="cs-num" style={{ color: "var(--cs-muted)" }}>{formatFcfa(tx.commission)}</td>
                      <td className="cs-num">
                        <button
                          type="button"
                          className="cs-btn cs-btn-secondary cs-btn-sm"
                          onClick={() => setSelectedTx(tx)}
                        >
                          Inspecter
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

      {subtab === "rechargements" && (
        <div style={{ display: "grid", gap: 18 }}>
          <section className="cs-card">
            <div className="cs-card-head">
              <div>
                <h2 className="cs-card-title">Rechargements Webhook (Flooz &amp; Mixx by Yas)</h2>
                <p className="cs-card-sub">
                  Seule la confirmation webhook valide l&apos;ajout de fonds (lecture seule)
                </p>
              </div>
            </div>

            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Référence</th>
                    <th>Opérateur &amp; Tél</th>
                    <th>Agrégateur</th>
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
                          <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {formatDateTime(r.created_at)}
                          </span>
                        </td>
                        <td>
                          <strong style={{ display: "block" }}>{r.operateur}</strong>
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {r.telephone}
                          </span>
                        </td>
                        <td>{r.aggregateur || "webhook"}</td>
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

          <section className="cs-card">
            <div className="cs-card-head">
              <div>
                <h2 className="cs-card-title">Transferts automatiques Vendeurs (Disbursements)</h2>
                <p className="cs-card-sub">
                  Versements directs vers Flooz / Mixx by Yas après validation ou auto-libération 72h
                </p>
              </div>
            </div>

            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Commande</th>
                    <th>Vendeur Mobile Money</th>
                    <th>Référence Payout</th>
                    <th className="cs-num">Brut</th>
                    <th className="cs-num">Comm. Cyenoo</th>
                    <th className="cs-num">Net Vendeur</th>
                  </tr>
                </thead>
                <tbody>
                  {disbursements.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "var(--cs-muted)" }}>
                        Aucun transfert vendeur exécuté.
                      </td>
                    </tr>
                  ) : (
                    disbursements.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <strong style={{ display: "block" }}>{d.commande_id}</strong>
                          <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {formatDateTime(d.created_at)}
                          </span>
                        </td>
                        <td>
                          <strong style={{ display: "block" }}>{d.vendeur_operateur}</strong>
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {d.vendeur_telephone}
                          </span>
                        </td>
                        <td className="tabular-nums" style={{ fontSize: 12.5 }}>{d.payout_reference}</td>
                        <td className="cs-num">{formatFcfa(d.montant_brut)}</td>
                        <td className="cs-num" style={{ color: "var(--cs-accent)" }}>
                          {formatFcfa(d.commission_cyenoo)}
                        </td>
                        <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(d.montant_vendeur)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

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
        </div>
      )}

      {selectedUser && (
        <div className="cs-backdrop" onClick={() => setSelectedUser(null)}>
          <aside className="cs-drawer" onClick={(e) => e.stopPropagation()} aria-label="Détails utilisateur">
            <div className="cs-drawer-head">
              <div>
                <h2 className="cs-card-title">{selectedUser.full_name || "Utilisateur"}</h2>
                <p className="cs-card-sub tabular-nums">
                  {selectedUser.phone} · Retrait : {selectedUser.payout_operator || "Mixx by Yas"} ({selectedUser.payout_phone || selectedUser.phone})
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
                <span className="cs-kpi-label">Solde disponible</span>
                <strong className="tabular-nums" style={{ display: "block", fontSize: 18, marginTop: 4 }}>
                  {formatFcfa(selectedUser.wallet_balance)}
                </strong>
              </div>
              <div className="cs-card" style={{ padding: 14 }}>
                <span className="cs-kpi-label">Fonds en escrow</span>
                <strong className="tabular-nums" style={{ display: "block", fontSize: 18, marginTop: 4 }}>
                  {formatFcfa(selectedUser.locked_balance)}
                </strong>
              </div>
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 12 }}>
              <strong style={{ fontSize: 14 }}>Statut &amp; vérification KYC</strong>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`cs-btn cs-btn-sm ${selectedUser.is_active ? "cs-btn-danger" : "cs-btn-success"}`}
                  disabled={busy}
                  onClick={() => void toggleUserStatus(selectedUser)}
                >
                  {selectedUser.is_active ? "Suspendre le compte" : "Réactiver le compte"}
                </button>
                {(["verified", "pending", "rejected"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`cs-btn cs-btn-sm ${selectedUser.kyc_status === k ? "cs-btn-primary" : "cs-btn-secondary"}`}
                    disabled={busy}
                    onClick={() => void updateKyc(selectedUser, k)}
                  >
                    KYC : {k === "verified" ? "Vérifié" : k === "pending" ? "En attente" : "Refusé"}
                  </button>
                ))}
              </div>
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

      {selectedTx && (
        <div className="cs-backdrop" onClick={() => setSelectedTx(null)}>
          <aside className="cs-drawer" onClick={(e) => e.stopPropagation()} aria-label="Inspection commande">
            <div className="cs-drawer-head">
              <div>
                <h2 className="cs-card-title">
                  {selectedTx.commande_id ? `${selectedTx.commande_id} · ` : ""}
                  {selectedTx.description}
                </h2>
                <p className="cs-card-sub">{formatDateTime(selectedTx.created_at)}</p>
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
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Numéro retrait vendeur</span>
                <strong className="tabular-nums">{selectedTx.payout_phone || selectedTx.seller_phone}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Opérateur</span>
                <strong>{selectedTx.payout_operator || selectedTx.recipient_operator || "Mixx by Yas"}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Montant bloqué</span>
                <strong className="tabular-nums">{formatFcfa(selectedTx.amount)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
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

            {(selectedTx.status === "funded" || selectedTx.status === "delivered" || selectedTx.status === "disputed") && (
              <div className="cs-card" style={{ display: "grid", gap: 10 }}>
                <strong style={{ fontSize: 14 }}>Intervention créateur sur l&apos;escrow</strong>
                <div style={{ display: "grid", gap: 8 }}>
                  {selectedTx.status === "funded" && (
                    <button
                      type="button"
                      className="cs-btn cs-btn-secondary"
                      disabled={busy}
                      onClick={() => void interveneTransaction(selectedTx, "ship")}
                    >
                      <Truck size={16} />
                      <span>Marquer comme expédié (Vendeur)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="cs-btn cs-btn-success"
                    disabled={busy}
                    onClick={() => void interveneTransaction(selectedTx, "completed")}
                  >
                    <CheckCircle2 size={16} />
                    <span>Transférer vers le numéro du vendeur</span>
                  </button>
                  <button
                    type="button"
                    className="cs-btn cs-btn-danger"
                    disabled={busy}
                    onClick={() => void interveneTransaction(selectedTx, "cancelled")}
                  >
                    <XCircle size={16} />
                    <span>Rembourser vers le portefeuille acheteur</span>
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
