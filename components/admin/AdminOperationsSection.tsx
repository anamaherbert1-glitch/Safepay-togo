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
  UserCheck,
  UserX,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  type AdminLedgerItem,
  type AdminTxItem,
  type AdminUserItem,
  type AdminWithdrawalItem,
  formatDateTime,
  formatFcfa,
} from "./types";

type Props = {
  initialTab?: string;
  users: AdminUserItem[];
  transactions: AdminTxItem[];
  withdrawals: AdminWithdrawalItem[];
  ledger: AdminLedgerItem[];
  onRefresh: () => Promise<void>;
  notifyToast: (msg: string, isError?: boolean) => void;
};

export function AdminOperationsSection({
  initialTab = "users",
  users,
  transactions,
  withdrawals,
  ledger,
  onRefresh,
  notifyToast,
}: Props) {
  const [subtab, setSubtab] = useState<"users" | "transactions" | "withdrawals">(
    initialTab === "transactions" || initialTab === "withdrawals" ? initialTab : "users"
  );
  const [search, setSearch] = useState("");
  const [txFilter, setTxFilter] = useState("all");
  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);
  const [selectedTx, setSelectedTx] = useState<AdminTxItem | null>(null);

  // User wallet adjustment & direct notif state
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
        ? `+${formatFcfa(raw)} crédités sur le wallet.`
        : `-${formatFcfa(raw)} débités du wallet.`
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

  async function interveneTransaction(tx: AdminTxItem, action: "completed" | "cancelled") {
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_transaction_action", {
      p_transaction_id: tx.id,
      p_action: action,
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    notifyToast(action === "completed" ? "Fonds libérés au destinataire." : "Transaction annulée et remboursée.");
    setSelectedTx(null);
    await onRefresh();
  }

  async function decideWithdrawal(w: AdminWithdrawalItem, status: "completed" | "failed") {
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_update_withdrawal_status", {
      p_withdrawal_id: w.id,
      p_status: status,
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    notifyToast(
      status === "completed" ? "Retrait approuvé et marqué envoyé." : "Retrait refusé et montant recrédité."
    );
    await onRefresh();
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
            Transactions &amp; Escrow ({transactions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subtab === "withdrawals"}
            className={`cs-tab${subtab === "withdrawals" ? " active" : ""}`}
            onClick={() => setSubtab("withdrawals")}
          >
            Retraits &amp; Ledger ({withdrawals.length})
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
                ? "Rechercher nom, téléphone, pays…"
                : "Rechercher objet, numéro, opérateur…"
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
                  <th>Pays</th>
                  <th>KYC</th>
                  <th>État</th>
                  <th className="cs-num">Solde Wallet</th>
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
                      <td>{u.country}</td>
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
              { key: "funded", label: "Sécurisées" },
              { key: "pending", label: "En attente" },
              { key: "disputed", label: "Litiges" },
              { key: "completed", label: "Terminées" },
              { key: "cancelled", label: "Annulées" },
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
                  <th>Transaction</th>
                  <th>Destinataire</th>
                  <th>Opérateur</th>
                  <th>Statut</th>
                  <th className="cs-num">Montant</th>
                  <th className="cs-num">Frais</th>
                  <th className="cs-num">Contrôle</th>
                </tr>
              </thead>
              <tbody>
                {filteredTx.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 32, color: "var(--cs-muted)" }}>
                      Aucune transaction dans ce filtre.
                    </td>
                  </tr>
                ) : (
                  filteredTx.map((tx) => (
                    <tr key={tx.id}>
                      <td>
                        <strong style={{ display: "block" }}>{tx.description}</strong>
                        <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>{formatDateTime(tx.created_at)}</span>
                      </td>
                      <td className="tabular-nums">{tx.seller_phone}</td>
                      <td>{tx.recipient_operator || "Wallet"}</td>
                      <td>
                        {tx.status === "completed" ? (
                          <span className="cs-status success"><CheckCircle2 size={15} /> Terminée</span>
                        ) : tx.status === "funded" ? (
                          <span className="cs-status info"><ShieldCheck size={15} /> Sécurisée</span>
                        ) : tx.status === "disputed" ? (
                          <span className="cs-status danger"><AlertTriangle size={15} /> Litige</span>
                        ) : tx.status === "cancelled" ? (
                          <span className="cs-status muted">Annulée</span>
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

      {subtab === "withdrawals" && (
        <div style={{ display: "grid", gap: 18 }}>
          <section className="cs-card">
            <div className="cs-card-head">
              <div>
                <h2 className="cs-card-title">File des retraits Mobile Money</h2>
                <p className="cs-card-sub">Validez ou refusez les demandes de retrait en attente</p>
              </div>
            </div>

            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Utilisateur</th>
                    <th>Opérateur</th>
                    <th>Statut</th>
                    <th className="cs-num">Montant</th>
                    <th className="cs-num">Décision</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawals.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 28, color: "var(--cs-muted)" }}>
                        Aucun retrait enregistré.
                      </td>
                    </tr>
                  ) : (
                    withdrawals.map((w) => (
                      <tr key={w.id}>
                        <td>
                          <strong style={{ display: "block" }}>{w.user_name}</strong>
                          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {w.phone} · {formatDateTime(w.created_at)}
                          </span>
                        </td>
                        <td>{w.provider}</td>
                        <td>
                          {w.status === "completed" ? (
                            <span className="cs-status success"><CheckCircle2 size={15} /> Envoyé</span>
                          ) : w.status === "failed" || w.status === "cancelled" ? (
                            <span className="cs-status danger"><XCircle size={15} /> Refusé</span>
                          ) : (
                            <span className="cs-status warning"><Clock size={15} /> En attente</span>
                          )}
                        </td>
                        <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(w.amount)}</td>
                        <td className="cs-num">
                          {w.status === "pending" ? (
                            <div className="cs-row-actions">
                              <button
                                type="button"
                                className="cs-btn cs-btn-success cs-btn-sm"
                                disabled={busy}
                                onClick={() => void decideWithdrawal(w, "completed")}
                              >
                                Valider
                              </button>
                              <button
                                type="button"
                                className="cs-btn cs-btn-danger cs-btn-sm"
                                disabled={busy}
                                onClick={() => void decideWithdrawal(w, "failed")}
                              >
                                Refuser
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>Traité</span>
                          )}
                        </td>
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
                <h2 className="cs-card-title">Grand livre Wallet (Ledger)</h2>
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
                      <td colSpan={5} style={{ textAlign: "center", padding: 28, color: "var(--cs-muted)" }}>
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
                  {selectedUser.phone} · {selectedUser.country}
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
                <strong style={{ fontSize: 14 }}>Ajustement manuel du wallet</strong>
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
          <aside className="cs-drawer" onClick={(e) => e.stopPropagation()} aria-label="Inspection transaction">
            <div className="cs-drawer-head">
              <div>
                <h2 className="cs-card-title">{selectedTx.description}</h2>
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
                <span style={{ color: "var(--cs-muted)" }}>Destinataire</span>
                <strong className="tabular-nums">{selectedTx.seller_phone}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Opérateur</span>
                <strong>{selectedTx.recipient_operator || "Wallet"}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Montant transféré</span>
                <strong className="tabular-nums">{formatFcfa(selectedTx.amount)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Commission Cyenoo</span>
                <strong className="tabular-nums">{formatFcfa(selectedTx.commission)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, paddingTop: 8, borderTop: "1px solid var(--cs-border)" }}>
                <span>Total payé</span>
                <strong className="tabular-nums">{formatFcfa(selectedTx.buyer_total || selectedTx.amount)}</strong>
              </div>
            </div>

            {(selectedTx.status === "funded" || selectedTx.status === "pending" || selectedTx.status === "disputed") && (
              <div className="cs-card" style={{ display: "grid", gap: 10 }}>
                <strong style={{ fontSize: 14 }}>Intervention créateur sur l&apos;escrow</strong>
                <p className="cs-card-sub" style={{ marginTop: 0 }}>
                  Ces actions débloquent ou remboursent immédiatement les fonds dans le portefeuille de l&apos;utilisateur.
                </p>
                <div style={{ display: "grid", gap: 8 }}>
                  <button
                    type="button"
                    className="cs-btn cs-btn-success"
                    disabled={busy}
                    onClick={() => void interveneTransaction(selectedTx, "completed")}
                  >
                    <CheckCircle2 size={16} />
                    <span>Libérer la commande au destinataire</span>
                  </button>
                  <button
                    type="button"
                    className="cs-btn cs-btn-danger"
                    disabled={busy}
                    onClick={() => void interveneTransaction(selectedTx, "cancelled")}
                  >
                    <XCircle size={16} />
                    <span>Annuler &amp; rembourser l&apos;expéditeur</span>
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
