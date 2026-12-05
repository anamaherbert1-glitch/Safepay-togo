"use client";

import { ChangeEvent, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Truck,
  Upload,
} from "lucide-react";
import QRCode from "qrcode";
import { AppShell } from "@/components/navigation/AppShell";
import { CardLineArtwork } from "@/components/ui/AmbientArtwork";
import { createClient } from "@/lib/supabase/client";
import { encodeCyenooQr, isSafeImageUrl } from "@/lib/qrEscrow";

type Transaction = {
  id: string;
  commande_id?: string;
  account_id: string;
  buyer_phone?: string | null;
  seller_id: string | null;
  seller_phone: string;
  seller_country: string | null;
  description: string;
  amount: number | string;
  commission: number | string;
  currency: string;
  status: string;
  escrow_statut?: "BLOQUE" | "EXPEDIE" | "LIBERE" | "LITIGE" | "REMBOURSE";
  delivery_delay: string | null;
  conditions: string | null;
  expedie_at?: string | null;
  auto_release_at?: string | null;
  payout_reference?: string | null;
  payout_status?: string | null;
  payout_phone?: string | null;
  payout_operator?: string | null;
  created_at: string;
  updated_at: string;
  buyer_total: number | string | null;
  escrow_amount: number | string | null;
  seller_net: number | string | null;
  recipient_operator?: string | null;
};

type DisputeRecord = {
  id: string;
  category?: string;
  reason: string;
  description: string;
  evidence_url?: string | null;
  status: string;
  resolution: string | null;
  created_at: string;
};

const DISPUTE_CATEGORIES = ["Produits non reçus", "Produits défectueux"] as const;

const ESCROW_LABELS: Record<string, string> = {
  BLOQUE: "Payé & Bloqué",
  EXPEDIE: "Expédié",
  LIBERE: "Libéré au vendeur",
  LITIGE: "Litige ouvert",
  REMBOURSE: "Remboursé",
  funded: "Payé & Bloqué",
  delivered: "Expédié",
  completed: "Libéré au vendeur",
  disputed: "Litige ouvert",
  cancelled: "Remboursé",
};

const money = (v: number | string) => `${Math.round(Number(v || 0)).toLocaleString("fr-FR")} FCFA`;

function normPhone(p: string | null | undefined) {
  return String(p || "").replace(/[^\d+]/g, "");
}

function formatCountdown(iso: string | null | undefined) {
  if (!iso) return "";
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return "Imminente (délai 72h atteint)";
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  return `${hours} h ${mins} min`;
}

export default function TransactionDetailPage() {
  const params = useParams<{ id: string }>();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [dispute, setDispute] = useState<DisputeRecord | null>(null);
  const [myPhone, setMyPhone] = useState("");
  const [category, setCategory] = useState<(typeof DISPUTE_CATEGORIES)[number]>("Produits non reçus");
  const [reason, setReason] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const load = useCallback(async () => {
    const s = createClient();
    const [profRes, txRes, dispRes] = await Promise.all([
      s.rpc("get_my_profile"),
      s
        .from("transactions")
        .select("*")
        .eq("id", params.id)
        .maybeSingle(),
      s
        .from("disputes")
        .select("id,category,reason,description,evidence_url,status,resolution,created_at")
        .eq("transaction_id", params.id)
        .limit(1)
        .maybeSingle(),
    ]);

    const prof = Array.isArray(profRes.data) ? profRes.data[0] : profRes.data;
    if (prof?.phone) setMyPhone(String(prof.phone));

    if (txRes.error || !txRes.data) {
      setError(txRes.error?.message || "Commande introuvable.");
      return;
    }
    setTx(txRes.data as Transaction);
    if (!dispRes.error && dispRes.data) {
      setDispute(dispRes.data as DisputeRecord);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
    const onStore = () => void load();
    window.addEventListener("cyenoo-store-updated", onStore);
    return () => window.removeEventListener("cyenoo-store-updated", onStore);
  }, [load]);

  async function showOrderQr() {
    if (!tx) return;
    const payload = encodeCyenooQr({
      type: "cyenoo_order",
      tx_id: tx.id,
      commande_id: tx.commande_id || `#${tx.id.slice(0, 6)}`,
      buyer_phone: tx.buyer_phone || undefined,
      seller_phone: tx.seller_phone,
      seller_operator: tx.recipient_operator || "Mixx by Yas (Togocel)",
      amount: Number(tx.amount || 0),
      description: tx.description,
    });
    const url = await QRCode.toDataURL(payload, { width: 220, margin: 2 });
    setQrDataUrl(url);
    setQrOpen((v) => !v);
  }

  async function markShipped() {
    if (!tx) return;
    setBusy(true);
    setError("");
    try {
      const s = createClient();
      const { error: e } = await s.rpc("mark_escrow_shipped", { p_transaction_id: tx.id });
      if (e) throw e;
      setInfo("Colis marqué comme expédié. Décompte auto-validation 72h démarré.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de marquer comme expédié.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmAndRelease() {
    if (!tx) return;
    setBusy(true);
    setError("");
    try {
      // 1. Trigger direct Mobile Money disbursement to Seller's Flooz/Mixx by Yas number
      const disbRes = await fetch("/api/escrow/disburse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commande_id: tx.commande_id || `#${tx.id.slice(0, 6)}`,
          vendeur_telephone: tx.payout_phone || tx.seller_phone,
          vendeur_operateur: tx.payout_operator || tx.recipient_operator || "Mixx by Yas (Togocel)",
          montant_total: Number(tx.escrow_amount ?? tx.amount),
          commission_percent: 3,
        }),
      });
      const disbJson = await disbRes.json();
      if (!disbRes.ok || !disbJson?.success) {
        throw new Error(disbJson?.error || "Échec du transfert vers le vendeur.");
      }

      // 2. Finalize escrow release & Cyenoo commission accounting
      const s = createClient();
      const { error: e } = await s.rpc("release_escrow_payment", {
        p_transaction_id: tx.id,
        p_payout_reference: disbJson.payout_reference,
      });
      if (e) throw e;
      setInfo(
        `Paiement libéré ! ${money(disbJson.montant_vendeur)} transférés vers ${disbJson.vendeur_operateur} (${disbJson.vendeur_telephone}).`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Libération impossible.");
    } finally {
      setBusy(false);
    }
  }

  function onSelectEvidenceImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Format d'image supporté : PNG, JPG ou WEBP.");
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      setError("La photo justificative doit faire 2,5 Mo maximum.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (isSafeImageUrl(result)) {
        setEvidenceUrl(result);
        setError("");
      }
    };
    reader.readAsDataURL(file);
  }

  async function submitDispute() {
    if (!tx) return;
    if (!reason.trim()) {
      setError("Expliquez brièvement le problème rencontré.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const s = createClient();
      const { error: e } = await s.rpc("open_escrow_dispute", {
        p_transaction_id: tx.id,
        p_category: category,
        p_description: reason.trim(),
        p_evidence_url: evidenceUrl && isSafeImageUrl(evidenceUrl) ? evidenceUrl : null,
      });
      if (e) throw e;
      setDisputeOpen(false);
      setInfo("Litige ouvert. Les fonds restent strictement bloqués en attente de décision de l'administrateur.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'ouvrir le litige.");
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

  const statut = tx.escrow_statut || (tx.status === "delivered" ? "EXPEDIE" : tx.status === "completed" ? "LIBERE" : tx.status === "disputed" ? "LITIGE" : tx.status === "cancelled" ? "REMBOURSE" : "BLOQUE");
  const isSeller = Boolean(myPhone && normPhone(tx.seller_phone) === normPhone(myPhone));
  const isBuyer = !isSeller;
  const isPreviewSandbox = !process.env.NEXT_PUBLIC_SUPABASE_URL;

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <small className="sp-muted" style={{ display: "block" }}>
              Commande {tx.commande_id || `#${tx.id.slice(0, 6)}`}
            </small>
            <h1 className="sp-title" style={{ marginBottom: 0 }}>
              {tx.description}
            </h1>
          </div>
          <span className={`sp-status sp-status-${tx.status}`}>
            {ESCROW_LABELS[statut] || statut}
          </span>
        </div>

        <section className="sp-section-card sp-card-blue">
          <CardLineArtwork />
          <div className="sp-balance-top">
            <span>Montant bloqué en escrow</span>
            <button
              type="button"
              className="sp-eye"
              onClick={() => void showOrderQr()}
              aria-label="Afficher le code QR"
              title="Afficher le code QR"
            >
              <QrCode size={18} />
            </button>
          </div>
          <div className="sp-total" style={{ margin: "6px 0 12px" }}>
            {money(tx.escrow_amount ?? tx.amount)}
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
              Vendeur : {tx.seller_phone}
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

        {qrOpen && qrDataUrl && (
          <section className="sp-section-card" style={{ display: "grid", justifyItems: "center", gap: 8 }}>
            <strong style={{ fontSize: 14 }}>Code QR commande {tx.commande_id || ""}</strong>
            <div style={{ background: "#fff", padding: 10, borderRadius: 14 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="QR commande" width={180} height={180} />
            </div>
          </section>
        )}

        {statut === "EXPEDIE" && tx.auto_release_at && (
          <section className="sp-section-card sp-card-blue-soft" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Clock size={20} color="var(--sp-primary)" style={{ flexShrink: 0 }} />
            <div style={{ fontSize: 13 }}>
              <strong style={{ display: "block" }}>Validation automatique dans {formatCountdown(tx.auto_release_at)}</strong>
              <span className="sp-muted">Sans réclamation sous 72h, les fonds sont versés automatiquement au vendeur.</span>
            </div>
          </section>
        )}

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
          {statut === "BLOQUE" && (
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
                <ShieldCheck size={18} color="var(--sp-primary)" />
                <strong>Fonds bloqués en escrow — Annulation impossible par l&apos;acheteur</strong>
              </div>

              {(isSeller || isPreviewSandbox) && (
                <button
                  type="button"
                  className="safepay-primary cyenoo-primary"
                  disabled={busy}
                  onClick={() => void markShipped()}
                >
                  <Truck size={17} strokeWidth={2.3} />
                  <span>{isSeller ? "Marquer comme expédié" : "Marquer comme expédié (Vendeur)"}</span>
                </button>
              )}

              {isBuyer && (
                <button
                  type="button"
                  className="sp-danger-button"
                  disabled={busy}
                  onClick={() => setDisputeOpen(true)}
                >
                  <AlertTriangle size={16} strokeWidth={2.4} />
                  <span>Signaler un problème</span>
                </button>
              )}
            </div>
          )}

          {statut === "EXPEDIE" && (
            <div className="sp-action-stack">
              <button
                type="button"
                className="safepay-primary cyenoo-primary"
                style={{ fontSize: 12.5, padding: "10px 10px" }}
                disabled={busy}
                onClick={() => void confirmAndRelease()}
              >
                <PackageCheck size={16} strokeWidth={2.4} style={{ flexShrink: 0 }} />
                <span>Confirmer réception et libérer le paiement</span>
              </button>
              <button
                type="button"
                className="sp-danger-button"
                style={{ fontSize: 12.5, padding: "10px 10px" }}
                disabled={busy}
                onClick={() => setDisputeOpen(true)}
              >
                <AlertTriangle size={16} strokeWidth={2.4} style={{ flexShrink: 0 }} />
                <span>Signaler un problème</span>
              </button>
            </div>
          )}

          {statut === "LIBERE" && (
            <div style={{ display: "grid", gap: 6 }}>
              <p className="sp-form-message-success" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={17} />
                <span>Paiement libéré vers le numéro du vendeur.</span>
              </p>
              <small className="sp-muted">
                Net vendeur : {money(tx.seller_net ?? 0)} · Commission Cyenoo : {money(tx.commission)}
                {tx.payout_reference ? ` · Réf : ${tx.payout_reference}` : ""}
              </small>
            </div>
          )}

          {statut === "REMBOURSE" && (
            <p className="sp-muted" style={{ margin: 0 }}>
              Commande remboursée vers le portefeuille de l&apos;acheteur suite à arbitrage.
            </p>
          )}

          {statut === "LITIGE" && (
            <div style={{ display: "grid", gap: 8 }}>
              <p className="sp-form-error" style={{ margin: 0 }}>
                Litige en cours — Fonds bloqués jusqu&apos;à décision de l&apos;administrateur.
              </p>
              {dispute && (
                <div className="sp-detail-grid" style={{ marginTop: 4 }}>
                  <div>
                    <span>Rubrique</span>
                    <strong>{dispute.category || dispute.reason}</strong>
                  </div>
                  <div>
                    <span>Explication</span>
                    <strong>{dispute.description}</strong>
                  </div>
                </div>
              )}
              {dispute?.evidence_url && isSafeImageUrl(dispute.evidence_url) && (
                <div>
                  <span className="sp-muted" style={{ fontSize: 12, display: "block", marginBottom: 4 }}>
                    Preuve jointe :
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={dispute.evidence_url}
                    alt="Preuve du litige"
                    style={{ width: "100%", maxHeight: 200, objectFit: "cover", borderRadius: 12 }}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {disputeOpen && (
          <section className="sp-section-card">
            <h2 style={{ marginBottom: 10 }}>Signaler un problème</h2>
            <div className="sp-form">
              <div>
                <span style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 6 }}>
                  Rubrique du litige
                </span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {DISPUTE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`sp-filter-tab${category === cat ? " active" : ""}`}
                      style={{ minHeight: 42 }}
                      onClick={() => setCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <label>
                Explication
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  placeholder="Expliquez brièvement le problème…"
                  required
                />
              </label>

              <div>
                <span style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 6 }}>
                  Photo justificative (optionnel)
                </span>
                <label className="sp-secondary-button" style={{ cursor: "pointer" }}>
                  <Upload size={16} />
                  <span>{evidenceUrl ? "Image ajoutée — Changer" : "Ajouter une image"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={onSelectEvidenceImage}
                    style={{ display: "none" }}
                  />
                </label>
                {evidenceUrl && isSafeImageUrl(evidenceUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={evidenceUrl}
                    alt="Aperçu preuve"
                    style={{ marginTop: 8, width: "100%", maxHeight: 170, objectFit: "cover", borderRadius: 12 }}
                  />
                )}
              </div>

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
                  onClick={() => void submitDispute()}
                >
                  {busy ? "Envoi…" : "Envoyer le litige"}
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
