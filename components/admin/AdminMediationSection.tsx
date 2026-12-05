"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Headphones,
  MessageSquare,
  Send,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSafeImageUrl } from "@/lib/qrEscrow";
import {
  type AdminDisputeItem,
  type AdminSupportMessage,
  type AdminSupportTicket,
  type AdminTxItem,
  formatDateTime,
  formatFcfa,
} from "./types";

type Props = {
  initialTab?: string;
  disputes: AdminDisputeItem[];
  tickets: AdminSupportTicket[];
  transactions: AdminTxItem[];
  onRefresh: () => Promise<void>;
  notifyToast: (msg: string, isError?: boolean) => void;
};

const ticketStatusLabels: Record<string, string> = {
  open: "Ouvert",
  in_progress: "En cours",
  resolved: "Résolu",
  closed: "Fermé",
};

export function AdminMediationSection({
  initialTab = "disputes",
  disputes,
  tickets,
  transactions,
  onRefresh,
  notifyToast,
}: Props) {
  const [subtab, setSubtab] = useState<"disputes" | "support">(
    initialTab === "support" ? "support" : "disputes"
  );
  const [selectedDispute, setSelectedDispute] = useState<AdminDisputeItem | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<AdminSupportTicket | null>(
    () => tickets[0] ?? null
  );
  const [messages, setMessages] = useState<AdminSupportMessage[]>([]);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadThread(ticketId: string) {
    const s = createClient();
    const { data } = await s.rpc("admin_get_support_ticket_detail", {
      p_ticket_id: ticketId,
    });
    const detail = data as { messages?: AdminSupportMessage[] } | null;
    setMessages(detail?.messages ?? []);
  }

  useEffect(() => {
    if (!selectedTicket && tickets[0]) {
      setSelectedTicket(tickets[0]);
    }
  }, [tickets, selectedTicket]);

  useEffect(() => {
    if (selectedTicket) {
      void loadThread(selectedTicket.id);
    } else {
      setMessages([]);
    }
  }, [selectedTicket]);

  async function resolveDispute(action: "refund_buyer" | "release_seller") {
    if (!selectedDispute) return;
    setBusy(true);
    try {
      let payoutRef: string | undefined;
      if (action === "release_seller" && linkedTx) {
        const disbRes = await fetch("/api/escrow/disburse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commande_id: linkedTx.commande_id || selectedDispute.commande_id || `#${linkedTx.id.slice(0, 6)}`,
            vendeur_telephone: linkedTx.payout_phone || linkedTx.seller_phone,
            vendeur_operateur:
              linkedTx.payout_operator || linkedTx.recipient_operator || "Mixx by Yas (Togocel)",
            montant_total: Number(linkedTx.amount),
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
      const defaultNote =
        action === "release_seller"
          ? "Fonds transférés vers le numéro Mobile Money du vendeur après examen admin."
          : "Montant remboursé vers le portefeuille de l'acheteur suite au litige.";
      const { error } = await s.rpc("admin_resolve_dispute", {
        p_dispute_id: selectedDispute.id,
        p_resolution_action: action,
        p_resolution: resolutionNote.trim() || defaultNote,
        p_payout_reference: payoutRef,
      });
      if (error) throw error;

      setResolutionNote("");
      setSelectedDispute(null);
      notifyToast(
        action === "release_seller"
          ? "Litige tranché : fonds transférés au vendeur."
          : "Litige tranché : acheteur remboursé sur son portefeuille."
      );
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Erreur lors de l'arbitrage.", true);
    } finally {
      setBusy(false);
    }
  }

  async function sendSupportReply() {
    if (!selectedTicket || !replyText.trim()) return;
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_send_support_message", {
      p_ticket_id: selectedTicket.id,
      p_message: replyText.trim(),
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    setReplyText("");
    await loadThread(selectedTicket.id);
    await onRefresh();
    notifyToast("Réponse envoyée à l'utilisateur.");
  }

  async function updateTicketStatus(status: string) {
    if (!selectedTicket) return;
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_update_support_status", {
      p_ticket_id: selectedTicket.id,
      p_status: status,
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    setSelectedTicket({ ...selectedTicket, status });
    notifyToast(`Statut du ticket mis à jour : ${ticketStatusLabels[status] || status}.`);
    await onRefresh();
  }

  const linkedTx = selectedDispute
    ? transactions.find((t) => t.id === selectedDispute.transaction_id)
    : null;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="cs-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "disputes"}
          className={`cs-tab${subtab === "disputes" ? " active" : ""}`}
          onClick={() => setSubtab("disputes")}
        >
          Litiges ({disputes.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "support"}
          className={`cs-tab${subtab === "support" ? " active" : ""}`}
          onClick={() => setSubtab("support")}
        >
          Support client ({tickets.length})
        </button>
      </div>

      {subtab === "disputes" && (
        <section className="cs-card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="cs-table-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Motif du litige</th>
                  <th>Demandeur</th>
                  <th>Statut</th>
                  <th>Date</th>
                  <th className="cs-num">Décision</th>
                </tr>
              </thead>
              <tbody>
                {disputes.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", padding: 32, color: "var(--cs-muted)" }}>
                      Aucun litige enregistré.
                    </td>
                  </tr>
                ) : (
                  disputes.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <strong style={{ display: "block" }}>
                          {d.commande_id ? `${d.commande_id} · ` : ""}
                          {d.category || d.reason}
                        </strong>
                        <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>{d.description}</span>
                      </td>
                      <td>
                        <strong style={{ display: "block" }}>{d.opened_by_name}</strong>
                        <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                          {d.opened_by_phone}
                        </span>
                      </td>
                      <td>
                        {d.status === "open" || d.status === "under_review" ? (
                          <span className="cs-status danger">
                            <AlertTriangle size={15} />
                            Ouvert
                          </span>
                        ) : (
                          <span className="cs-status success">
                            <CheckCircle2 size={15} />
                            {d.status === "resolved_seller" ? "Libéré au vendeur" : "Remboursé"}
                          </span>
                        )}
                      </td>
                      <td className="tabular-nums" style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>
                        {formatDateTime(d.created_at)}
                      </td>
                      <td className="cs-num">
                        <button
                          type="button"
                          className="cs-btn cs-btn-secondary cs-btn-sm"
                          onClick={() => setSelectedDispute(d)}
                        >
                          {d.status === "open" || d.status === "under_review" ? "Arbitrer" : "Détails"}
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

      {subtab === "support" && (
        <div className="cs-split-inbox">
          <section className="cs-card" style={{ padding: 14 }}>
            <div style={{ marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
              <Headphones size={17} color="var(--cs-accent)" />
              <strong style={{ fontSize: 14 }}>Demandes utilisateurs</strong>
            </div>

            {tickets.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--cs-muted)", textAlign: "center", padding: "24px 8px" }}>
                Aucun ticket support pour le moment.
              </p>
            ) : (
              <div className="cs-inbox-list">
                {tickets.map((t) => {
                  const active = selectedTicket?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`cs-inbox-item${active ? " active" : ""}`}
                      onClick={() => setSelectedTicket(t)}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                        <strong style={{ fontSize: 13.5 }}>{t.name || "Utilisateur"}</strong>
                        <span
                          className={`cs-status ${
                            t.status === "resolved" || t.status === "closed"
                              ? "success"
                              : t.status === "in_progress"
                                ? "info"
                                : "warning"
                          }`}
                          style={{ fontSize: 11.5 }}
                        >
                          {ticketStatusLabels[t.status] || t.status}
                        </span>
                      </div>
                      <span style={{ fontSize: 12.5, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {t.message}
                      </span>
                      <span style={{ fontSize: 11.5, color: "var(--cs-muted)" }}>
                        {t.phone} · {formatDateTime(t.updated_at)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="cs-card" style={{ display: "flex", flexDirection: "column", gap: 14, minHeight: 420 }}>
            {!selectedTicket ? (
              <div style={{ margin: "auto", textAlign: "center", color: "var(--cs-muted)" }}>
                <MessageSquare size={28} style={{ margin: "0 auto 8px", opacity: 0.45 }} />
                <p style={{ margin: 0, fontSize: 14 }}>Sélectionnez une demande pour répondre.</p>
              </div>
            ) : (
              <>
                <div className="cs-card-head" style={{ marginBottom: 0, paddingBottom: 12, borderBottom: "1px solid var(--cs-border)" }}>
                  <div>
                    <h2 className="cs-card-title">{selectedTicket.name || "Utilisateur"}</h2>
                    <p className="cs-card-sub tabular-nums">
                      {selectedTicket.phone} · {selectedTicket.message}
                    </p>
                  </div>
                  <select
                    className="cs-select"
                    style={{ width: 150, minHeight: 36 }}
                    value={selectedTicket.status}
                    disabled={busy}
                    onChange={(e) => void updateTicketStatus(e.target.value)}
                  >
                    <option value="open">Ouvert</option>
                    <option value="in_progress">En cours</option>
                    <option value="resolved">Résolu</option>
                    <option value="closed">Fermé</option>
                  </select>
                </div>

                <div style={{ flex: 1, display: "grid", gap: 10, alignContent: "start", maxHeight: 320, overflowY: "auto", padding: "4px 2px" }}>
                  {messages.map((m) => {
                    const isAdmin = m.sender_type === "admin";
                    return (
                      <div
                        key={m.id}
                        style={{
                          justifySelf: isAdmin ? "end" : "start",
                          maxWidth: "82%",
                          padding: "10px 14px",
                          borderRadius: 12,
                          background: isAdmin ? "#0284c7" : "#f1f5f9",
                          color: isAdmin ? "#ffffff" : "#0f172a",
                          fontSize: 13.5,
                          lineHeight: 1.45,
                        }}
                      >
                        <strong style={{ display: "block", fontSize: 11, opacity: 0.8, marginBottom: 3 }}>
                          {isAdmin ? "Cyenoo Support" : selectedTicket.name || "Utilisateur"} · {formatDateTime(m.created_at)}
                        </strong>
                        <span>{m.message}</span>
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: 8, paddingTop: 10, borderTop: "1px solid var(--cs-border)" }}>
                  <input
                    className="cs-input"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void sendSupportReply();
                      }
                    }}
                    placeholder="Écrire une réponse officielle à l'utilisateur…"
                  />
                  <button
                    type="button"
                    className="cs-btn cs-btn-primary"
                    disabled={busy || !replyText.trim()}
                    onClick={() => void sendSupportReply()}
                  >
                    <Send size={15} />
                    <span>Envoyer</span>
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {selectedDispute && (
        <div className="cs-backdrop" onClick={() => setSelectedDispute(null)}>
          <aside className="cs-drawer" onClick={(e) => e.stopPropagation()} aria-label="Arbitrage litige">
            <div className="cs-drawer-head">
              <div>
                <h2 className="cs-card-title">Arbitrage du litige</h2>
                <p className="cs-card-sub">{formatDateTime(selectedDispute.created_at)}</p>
              </div>
              <button
                type="button"
                className="cs-btn cs-btn-secondary cs-btn-sm"
                onClick={() => setSelectedDispute(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="cs-card" style={{ display: "grid", gap: 8 }}>
              <strong style={{ fontSize: 14 }}>
                {selectedDispute.commande_id ? `${selectedDispute.commande_id} · ` : ""}
                {selectedDispute.category || selectedDispute.reason}
              </strong>
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--cs-muted)", lineHeight: 1.5 }}>
                {selectedDispute.description}
              </p>
              {selectedDispute.evidence_url && isSafeImageUrl(selectedDispute.evidence_url) && (
                <div style={{ marginTop: 4 }}>
                  <span style={{ fontSize: 12, color: "var(--cs-muted)", display: "block", marginBottom: 4 }}>
                    Preuve image envoyée :
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedDispute.evidence_url}
                    alt="Preuve litige"
                    style={{ width: "100%", maxHeight: 200, objectFit: "cover", borderRadius: 10 }}
                  />
                </div>
              )}
              <div style={{ fontSize: 12.5, color: "#475569", paddingTop: 6 }}>
                Ouvert par : <strong>{selectedDispute.opened_by_name}</strong> ({selectedDispute.opened_by_phone})
              </div>
            </div>

            {linkedTx && (
              <div className="cs-card" style={{ display: "grid", gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>Transaction liée</strong>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--cs-muted)" }}>Objet</span>
                  <strong>{linkedTx.description}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--cs-muted)" }}>Montant bloqué</span>
                  <strong className="tabular-nums">{formatFcfa(linkedTx.amount)}</strong>
                </div>
              </div>
            )}

            {selectedDispute.status === "open" || selectedDispute.status === "under_review" ? (
              <div className="cs-card" style={{ display: "grid", gap: 12 }}>
                <label className="cs-field">
                  <span>Motif de la décision</span>
                  <textarea
                    className="cs-textarea"
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Expliquez la décision (visible dans l'application)…"
                  />
                </label>
                <button
                  type="button"
                  className="cs-btn cs-btn-danger"
                  disabled={busy}
                  onClick={() => void resolveDispute("refund_buyer")}
                >
                  Rembourser vers le portefeuille de l&apos;acheteur
                </button>
                <button
                  type="button"
                  className="cs-btn cs-btn-success"
                  disabled={busy}
                  onClick={() => void resolveDispute("release_seller")}
                >
                  Transférer vers le numéro du vendeur
                </button>
              </div>
            ) : (
              <div className="cs-card" style={{ display: "grid", gap: 6 }}>
                <span className="cs-kpi-label">Décision rendue</span>
                <strong style={{ fontSize: 14 }}>{selectedDispute.resolution || "Clôturé"}</strong>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
