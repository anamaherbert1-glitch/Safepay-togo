"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, ShieldCheck, X } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CardLineArtwork } from "@/components/ui/AmbientArtwork";
import { createClient } from "@/lib/supabase/client";

type Transaction = {
  id: string;
  account_id: string;
  seller_id: string | null;
  seller_phone: string;
  seller_country: string | null;
  description: string;
  amount: number | string;
  commission: number | string;
  currency: string;
  status: string;
  delivery_delay: string | null;
  conditions: string | null;
  created_at: string;
  updated_at: string;
  buyer_total: number | string | null;
  escrow_amount: number | string | null;
  seller_net: number | string | null;
  payment_source?: string | null;
  recipient_operator?: string | null;
  corridor_country?: string | null;
};

const labels: Record<string, string> = {
  pending: "En attente",
  funded: "Fonds sécurisés",
  delivered: "Confirmée",
  completed: "Terminée",
  disputed: "Litige",
  cancelled: "Annulée",
};

const money = (v: number | string) => `${Math.round(Number(v || 0)).toLocaleString("fr-FR")} FCFA`;

export default function TransactionDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [reason, setReason] = useState("");
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const load = useCallback(async () => {
    const s = createClient();
    const { data, error: e } = await s
      .from("transactions")
      .select(
        "id,account_id,seller_id,seller_phone,seller_country,description,amount,commission,currency,status,delivery_delay,conditions,created_at,updated_at,buyer_total,escrow_amount,seller_net,payment_source,recipient_operator,corridor_country"
      )
      .eq("id", params.id)
      .maybeSingle();

    if (e || !data) {
      setError(e?.message || "Transaction introuvable.");
      return;
    }
    setTx(data as Transaction);
  }, [params.id]);

  useEffect(() => {
    void load();
    const fundErr = searchParams.get("error");
    if (fundErr) setError(decodeURIComponent(fundErr));
    const fund = searchParams.get("fund");
    if (fund === "direct") {
      setInfo("Paiement en cours de confirmation.");
    }
  }, [load, searchParams]);

  async function transition(to: string, reasonText: string) {
    if (!tx) return;
    const prev = tx.status;
    setTx({ ...tx, status: to });
    setBusy(true);
    setError("");
    try {
      const s = createClient();
      const { error: e } = await s.functions.invoke("transaction-action", {
        body: { transaction_id: params.id, action: to, reason: reasonText },
      });
      if (e) throw e;
      if (to === "completed") {
        setInfo("Commande libérée avec succès.");
      }
      void load();
    } catch (err) {
      setTx({ ...tx, status: prev });
      setError(err instanceof Error ? err.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function fundFromWallet() {
    if (!tx) return;
    const prev = tx.status;
    setTx({ ...tx, status: "funded" });
    setBusy(true);
    setError("");
    try {
      const s = createClient();
      const { error: e } = await s.rpc("fund_transaction_from_wallet", {
        p_transaction_id: params.id,
      });
      if (e) throw e;
      setInfo("Fonds sécurisés depuis votre wallet.");
      void load();
    } catch (err) {
      setTx({ ...tx, status: prev });
      setError(err instanceof Error ? err.message : "Financement impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function openDispute() {
    if (!reason.trim()) {
      setError("Indiquez le motif du litige.");
      return;
    }
    if (!tx) return;
    const prev = tx.status;
    setTx({ ...tx, status: "disputed" });
    setDisputeOpen(false);
    setBusy(true);
    setError("");
    try {
      const s = createClient();
      const { error: e } = await s.functions.invoke("transaction-action", {
        body: { transaction_id: params.id, action: "open_dispute", reason: reason.trim() },
      });
      if (e) throw e;
      setInfo("Signalement envoyé.");
      void load();
    } catch (err) {
      setTx({ ...tx, status: prev });
      setDisputeOpen(true);
      setError(err instanceof Error ? err.message : "Litige impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (!tx) {
    return (
      <AppShell>
        <section className="sp-page">
          <div style={{ padding: "24px 4px", textAlign: "center" }}>
            <p className={error ? "sp-form-error" : "sp-muted"}>{error || "Chargement…"}</p>
          </div>
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <h1 className="sp-title" style={{ marginBottom: 0 }}>
            {tx.description}
          </h1>
          <span className={`sp-status sp-status-${tx.status}`}>{labels[tx.status] ?? tx.status}</span>
        </div>

        <section className="sp-section-card sp-card-blue">
          <CardLineArtwork />
          <div className="sp-balance-top">
            <span>Total</span>
          </div>
          <div className="sp-total" style={{ margin: "6px 0 12px" }}>
            {money(tx.buyer_total ?? tx.amount)}
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 12,
              borderTop: "1px solid var(--sp-blue-card-line)",
              fontSize: 13.5,
            }}
          >
            <span>
              {tx.seller_phone}
              {tx.recipient_operator ? ` · ${tx.recipient_operator}` : ""}
            </span>
            <span style={{ opacity: 0.85, fontSize: 12 }}>
              {new Date(tx.created_at).toLocaleDateString("fr-FR", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </span>
          </div>
        </section>

        {(tx.delivery_delay || tx.conditions) && (
          <section className="sp-section-card">
            {tx.delivery_delay && (
              <p style={{ margin: tx.conditions ? "0 0 6px" : 0, fontSize: 13.5 }}>
                <strong>Délai :</strong> {tx.delivery_delay}
              </p>
            )}
            {tx.conditions && (
              <p style={{ margin: 0, fontSize: 13.5 }}>
                <strong>Conditions :</strong> {tx.conditions}
              </p>
            )}
          </section>
        )}

        <section className="sp-section-card">
          <div className="sp-action-stack">
            {tx.status === "pending" && (
              <>
                <button
                  type="button"
                  className="safepay-primary cyenoo-primary"
                  disabled={busy}
                  onClick={
                    tx.payment_source === "wallet"
                      ? fundFromWallet
                      : () => transition("funded", "Fonds sécurisés")
                  }
                >
                  <ShieldCheck size={17} strokeWidth={2.3} />
                  <span>Sécuriser</span>
                </button>
                <button
                  type="button"
                  className="sp-secondary-button"
                  disabled={busy}
                  onClick={() => transition("cancelled", "Transaction annulée")}
                >
                  <X size={17} strokeWidth={2.3} />
                  <span>Annuler</span>
                </button>
              </>
            )}

            {(tx.status === "funded" || tx.status === "delivered") && (
              <>
                <button
                  type="button"
                  className="safepay-primary cyenoo-primary"
                  style={{ fontSize: 13, padding: "10px 10px" }}
                  disabled={busy}
                  onClick={() => transition("completed", "Commande libérée")}
                >
                  <CheckCircle2 size={16} strokeWidth={2.4} style={{ flexShrink: 0 }} />
                  <span>Libérer la commande</span>
                </button>
                <button
                  type="button"
                  className="sp-danger-button"
                  style={{ fontSize: 13, padding: "10px 10px" }}
                  disabled={busy}
                  onClick={() => setDisputeOpen(true)}
                >
                  <AlertTriangle size={16} strokeWidth={2.4} style={{ flexShrink: 0 }} />
                  <span>Signaler un problème</span>
                </button>
              </>
            )}

            {tx.status === "completed" && (
              <p className="sp-form-message-success sp-span-2">
                Les fonds ont été libérés au destinataire.
              </p>
            )}
            {tx.status === "cancelled" && (
              <p className="sp-muted sp-span-2">Cette transaction est annulée.</p>
            )}
            {tx.status === "disputed" && (
              <p className="sp-muted sp-span-2">Litige ouvert — en cours de traitement.</p>
            )}
          </div>
        </section>

        {disputeOpen && (
          <section className="sp-section-card">
            <h2 style={{ marginBottom: 10 }}>Signaler un problème</h2>
            <div className="sp-form">
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                placeholder="Expliquez brièvement le problème…"
              />
              <div className="sp-action-stack">
                <button
                  type="button"
                  className="sp-secondary-button"
                  onClick={() => setDisputeOpen(false)}
                >
                  Fermer
                </button>
                <button
                  type="button"
                  className="sp-danger-button"
                  disabled={busy}
                  onClick={openDispute}
                >
                  Envoyer
                </button>
              </div>
            </div>
          </section>
        )}

        {info && <p className="sp-form-message-info">{info}</p>}
        {error && (
          <p className="sp-form-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </AppShell>
  );
}
