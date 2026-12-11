"use client";

import { useEffect, useState } from "react";
import {
  Globe,
  KeyRound,
  Landmark,
  Network,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  type AdminAuditLog,
  type AdminFeatureFlag,
  type AdminFeeSettings,
  type AdminFetchFn,
  type AdminInfrastructureSummary,
  type AdminWebhookLogItem,
  formatDateTime,
  formatFcfa,
} from "./types";

type Props = {
  initialTab?: string;
  feeSettings: AdminFeeSettings;
  flags: AdminFeatureFlag[];
  auditLogs: AdminAuditLog[];
  webhookLogs: AdminWebhookLogItem[];
  infrastructure: AdminInfrastructureSummary;
  enterpriseBalance: number;
  creatorPin: string;
  adminFetch: AdminFetchFn;
  onUpdateCreatorPin: (nextPin: string) => void;
  onRefresh: () => Promise<void>;
  notifyToast: (msg: string, isError?: boolean) => void;
};

const FLAG_META: Record<string, { label: string; desc: string; danger?: boolean }> = {
  maintenance_mode: {
    label: "Mode maintenance global",
    desc: "Suspend immédiatement tous les transferts, recharges et retraits côté utilisateur.",
    danger: true,
  },
  transfers_enabled: {
    label: "Transferts sécurisés (Envoyer)",
    desc: "Autoriser la création de nouvelles transactions escrow.",
  },
  deposits_enabled: {
    label: "Recharges Mobile Money (Webhook)",
    desc: "Autoriser le rechargement du portefeuille prépayé via Flooz / Mixx by Yas.",
  },
  disputes_enabled: {
    label: "Ouverture de litiges",
    desc: "Permettre aux utilisateurs de signaler un problème sur une commande.",
  },
  notifications_enabled: {
    label: "Notifications système",
    desc: "Activer la distribution des notifications applicatives.",
  },
};

export function AdminSystemSection({
  initialTab = "fees",
  feeSettings,
  flags,
  auditLogs,
  webhookLogs,
  infrastructure,
  enterpriseBalance,
  creatorPin,
  adminFetch,
  onUpdateCreatorPin,
  onRefresh,
  notifyToast,
}: Props) {
  const [subtab, setSubtab] = useState<"fees" | "layers" | "flags" | "webhooks" | "security">(
    initialTab === "flags" ||
      initialTab === "security" ||
      initialTab === "layers" ||
      initialTab === "webhooks"
      ? initialTab
      : "fees"
  );
  const [selectedWebhook, setSelectedWebhook] = useState<AdminWebhookLogItem | null>(null);

  const [percent, setPercent] = useState(String(feeSettings.commission_percent ?? 3));
  const [fixed, setFixed] = useState(String(feeSettings.commission_fixed ?? 0));
  const [minFee, setMinFee] = useState(String(feeSettings.minimum_fee ?? 0));
  const [maxFee, setMaxFee] = useState(
    feeSettings.maximum_fee != null ? String(feeSettings.maximum_fee) : ""
  );
  const [payer, setPayer] = useState<"buyer" | "seller" | "split">(feeSettings.fee_payer || "seller");
  const [simAmount, setSimAmount] = useState("25000");

  const [bankName, setBankName] = useState(infrastructure.bank_custody.bank_name);
  const [bankRef, setBankRef] = useState(infrastructure.bank_custody.account_reference);

  const [newPin, setNewPin] = useState(creatorPin);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPercent(String(feeSettings.commission_percent ?? 3));
    setFixed(String(feeSettings.commission_fixed ?? 0));
    setMinFee(String(feeSettings.minimum_fee ?? 0));
    setMaxFee(feeSettings.maximum_fee != null ? String(feeSettings.maximum_fee) : "");
    setPayer(feeSettings.fee_payer || "seller");
  }, [feeSettings]);

  useEffect(() => {
    setBankName(infrastructure.bank_custody.bank_name);
    setBankRef(infrastructure.bank_custody.account_reference);
  }, [infrastructure]);

  const previewAmount = Math.max(0, Number(simAmount) || 0);
  const pVal = Number(percent) || 0;
  const fVal = Number(fixed) || 0;
  const minVal = Number(minFee) || 0;
  const maxVal = maxFee.trim() ? Number(maxFee) : null;
  let simFee = Math.round((previewAmount * pVal) / 100 + fVal);
  if (simFee < minVal) simFee = minVal;
  if (maxVal !== null && simFee > maxVal) simFee = maxVal;
  const simBuyerTotal =
    previewAmount + (payer === "buyer" ? simFee : payer === "split" ? Math.ceil(simFee / 2) : 0);

  const layer1Rails = infrastructure.rails.filter((r) => r.layer === "1_direct_operator");
  const layer2Rails = infrastructure.rails.filter((r) => r.layer === "2_licensed_aggregator");
  const anyDirectDown = layer1Rails.some((r) => r.status === "down" || r.status === "degraded");

  async function saveFees() {
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_update_financial_settings", {
      p_commission_percent: Number(percent) || 0,
      p_commission_fixed: Number(fixed) || 0,
      p_fee_payer: payer,
      p_minimum_fee: Number(minFee) || 0,
      p_maximum_fee: maxFee.trim() ? Number(maxFee) : null,
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    notifyToast("Tarification mise à jour et appliquée sur l'application.");
    await onRefresh();
  }

  async function toggleRail(code: string, currentStatus: string) {
    const nextStatus = currentStatus === "active" ? "down" : "active";
    const reason =
      nextStatus === "down"
        ? "Bascule manuelle / simulation panne opérateur vers InTouch Togo"
        : null;
    setBusy(true);
    try {
      const s = createClient();
      const { error: rpcErr } = await s.rpc("admin_set_payment_rail_status", {
        p_code: code,
        p_status: nextStatus,
        p_reason: reason,
      });
      if (rpcErr) throw rpcErr;

      await adminFetch("/api/admin/infrastructure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_rail_status",
          code,
          status: nextStatus,
          reason,
        }),
      }).catch(() => {});

      notifyToast(
        nextStatus === "down"
          ? "Opérateur direct mis en secours : trafic basculé automatiquement sur InTouch Togo."
          : "Connexion directe opérateur rétablie."
      );
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Erreur de mise à jour du rail.", true);
    } finally {
      setBusy(false);
    }
  }

  async function savePartnerBank() {
    if (bankName.trim().length < 3 || bankRef.trim().length < 4) {
      notifyToast("Renseignez le nom et la référence du compte de cantonnement.", true);
      return;
    }
    setBusy(true);
    try {
      const s = createClient();
      const { error: rpcErr } = await s.rpc("admin_update_partner_bank", {
        p_bank_name: bankName.trim(),
        p_account_reference: bankRef.trim(),
      });
      if (rpcErr) throw rpcErr;

      await adminFetch("/api/admin/infrastructure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_bank_custody",
          bank_name: bankName.trim(),
          account_reference: bankRef.trim(),
        }),
      }).catch(() => {});

      notifyToast("Banque partenaire de cantonnement mise à jour.");
      await onRefresh();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "Mise à jour impossible.", true);
    } finally {
      setBusy(false);
    }
  }

  async function replayWebhook(item: AdminWebhookLogItem) {
    setBusy(true);
    try {
      const res = await adminFetch("/api/admin/webhooks/replay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhook_id: item.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        notifyToast(json?.error || "Replay webhook refusé.", true);
        return;
      }
      if (json?.webhook) {
        setSelectedWebhook(json.webhook as AdminWebhookLogItem);
      }
      notifyToast(`Webhook ${item.reference} rejoué (${json?.webhook?.processed_status || "OK"}).`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleFlag(key: string, current: boolean) {
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_set_feature_flag", {
      p_key: key,
      p_enabled: !current,
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    notifyToast(`${FLAG_META[key]?.label || key} ${!current ? "activé" : "désactivé"}.`);
    await onRefresh();
  }

  function saveCreatorPin() {
    const clean = newPin.replace(/\D/g, "");
    if (clean.length !== 6) {
      notifyToast("Le code créateur doit contenir 6 chiffres.", true);
      return;
    }
    onUpdateCreatorPin(clean);
    notifyToast("Code d'accès Cyenoo Studio enregistré.");
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="cs-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "fees"}
          className={`cs-tab${subtab === "fees" ? " active" : ""}`}
          onClick={() => setSubtab("fees")}
        >
          Commissions &amp; Frais
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "layers"}
          className={`cs-tab${subtab === "layers" ? " active" : ""}`}
          onClick={() => setSubtab("layers")}
        >
          Architecture 3 Couches
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "flags"}
          className={`cs-tab${subtab === "flags" ? " active" : ""}`}
          onClick={() => setSubtab("flags")}
        >
          Interrupteurs système
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "webhooks"}
          className={`cs-tab${subtab === "webhooks" ? " active" : ""}`}
          onClick={() => setSubtab("webhooks")}
        >
          Webhooks logs ({webhookLogs.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "security"}
          className={`cs-tab${subtab === "security" ? " active" : ""}`}
          onClick={() => setSubtab("security")}
        >
          Sécurité &amp; Journaux ({auditLogs.length})
        </button>
      </div>

      {subtab === "fees" && (
        <div className="cs-grid-2">
          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Règles de commission</h2>
                <p className="cs-card-sub">
                  Synchronisé en direct avec l&apos;écran Envoyer de l&apos;argent
                </p>
              </div>
            </div>

            <div className="cs-grid-2" style={{ gap: 12 }}>
              <label className="cs-field">
                <span>Pourcentage (%)</span>
                <input
                  className="cs-input tabular-nums"
                  inputMode="decimal"
                  value={percent}
                  onChange={(e) => setPercent(e.target.value.replace(/[^\d.]/g, ""))}
                />
              </label>
              <label className="cs-field">
                <span>Frais fixes (FCFA)</span>
                <input
                  className="cs-input tabular-nums"
                  inputMode="numeric"
                  value={fixed}
                  onChange={(e) => setFixed(e.target.value.replace(/[^\d]/g, ""))}
                />
              </label>
              <label className="cs-field">
                <span>Commission minimum (FCFA)</span>
                <input
                  className="cs-input tabular-nums"
                  inputMode="numeric"
                  value={minFee}
                  onChange={(e) => setMinFee(e.target.value.replace(/[^\d]/g, ""))}
                />
              </label>
              <label className="cs-field">
                <span>Plafond max (FCFA, optionnel)</span>
                <input
                  className="cs-input tabular-nums"
                  inputMode="numeric"
                  value={maxFee}
                  onChange={(e) => setMaxFee(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="Illimité"
                />
              </label>
            </div>

            <label className="cs-field">
              <span>Qui supporte les frais ?</span>
              <select
                className="cs-select"
                value={payer}
                onChange={(e) => setPayer(e.target.value as "buyer" | "seller" | "split")}
              >
                <option value="buyer">Expéditeur (ajoutés au total à payer)</option>
                <option value="seller">Destinataire (déduits à la libération)</option>
                <option value="split">Partagé 50 / 50</option>
              </select>
            </label>

            <button
              type="button"
              className="cs-btn cs-btn-primary"
              disabled={busy}
              onClick={() => void saveFees()}
            >
              <Save size={16} />
              <span>Enregistrer la tarification</span>
            </button>
          </section>

          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Simulateur temps réel</h2>
                <p className="cs-card-sub">Aperçu exact de ce que verra l&apos;utilisateur</p>
              </div>
            </div>

            <label className="cs-field">
              <span>Montant testé (FCFA)</span>
              <input
                className="cs-input tabular-nums"
                inputMode="numeric"
                value={simAmount}
                onChange={(e) => setSimAmount(e.target.value.replace(/[^\d]/g, ""))}
              />
            </label>

            <div className="cs-card" style={{ background: "var(--cs-surface-muted)", display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Bloqué depuis portefeuille acheteur</span>
                <strong className="tabular-nums">{formatFcfa(previewAmount)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Commission Entreprise Cyenoo</span>
                <strong className="tabular-nums" style={{ color: "var(--cs-accent)" }}>
                  {formatFcfa(simFee)}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, paddingTop: 10, borderTop: "1px solid var(--cs-border)" }}>
                <span>Net versé au vendeur (Mobile Money)</span>
                <strong className="tabular-nums">{formatFcfa(Math.max(0, simBuyerTotal - simFee))}</strong>
              </div>
            </div>
          </section>
        </div>
      )}

      {subtab === "layers" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="cs-grid-2">
            {/* Couche 1: Opérateurs Directs */}
            <section className="cs-card" style={{ display: "grid", gap: 12 }}>
              <div className="cs-card-head" style={{ marginBottom: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Network size={18} color="var(--cs-accent)" />
                  <div>
                    <h2 className="cs-card-title">1. Couche Opérateurs (Direct)</h2>
                    <p className="cs-card-sub">
                      Moov Flooz + Yas Mixx · Collecte &amp; Payout directs Togo
                    </p>
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gap: 10 }}>
                {layer1Rails.map((rail) => {
                  const isActive = rail.status === "active";
                  return (
                    <div key={rail.code} className="cs-switch-row">
                      <div>
                        <strong style={{ display: "block", fontSize: 14 }}>{rail.label}</strong>
                        <span style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>
                          {isActive
                            ? "Direct actif (collecte + payout)"
                            : "Panne / dégradé → bascule automatique sur InTouch Togo"}
                        </span>
                        {rail.last_error && (
                          <span
                            style={{
                              display: "block",
                              marginTop: 4,
                              fontSize: 11.5,
                              color: "#b45309",
                            }}
                          >
                            Motif : {rail.last_error}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        className={`cs-btn cs-btn-sm ${isActive ? "cs-btn-secondary" : "cs-btn-danger"}`}
                        onClick={() => void toggleRail(rail.code, rail.status)}
                      >
                        {isActive ? "Simuler panne" : "Rétablir direct"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Couche 2: Agrégateur Licencié InTouch */}
            <section className="cs-card" style={{ display: "grid", gap: 12 }}>
              <div className="cs-card-head" style={{ marginBottom: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Globe size={18} color="var(--cs-accent)" />
                  <div>
                    <h2 className="cs-card-title">2. Couche Agrégateur Licencié (InTouch)</h2>
                    <p className="cs-card-sub">
                      Secours automatique Togo + expansion Bénin, Côte d&apos;Ivoire, Sénégal
                    </p>
                  </div>
                </div>
              </div>

              {layer2Rails.map((rail) => (
                <div
                  key={rail.code}
                  className="cs-card"
                  style={{ background: "var(--cs-surface-muted)", display: "grid", gap: 8 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>{rail.label}</strong>
                    <span className={`cs-pill ${anyDirectDown ? "warning" : "success"}`}>
                      {anyDirectDown ? "Relais secours actif" : "En veille prêt"}
                    </span>
                  </div>
                  <span style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>
                    Corridors activables sans refonte : Togo (TG), Bénin (BJ), Côte d&apos;Ivoire (CI), Sénégal (SN)
                  </span>
                </div>
              ))}
            </section>
          </div>

          {/* Couche 3: Banque Partenaire (Sécurité légale / Cantonnement) */}
          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Landmark size={18} color="var(--cs-accent)" />
                <div>
                  <h2 className="cs-card-title">3. Couche Banque Partenaire (Cantonnement légal)</h2>
                  <p className="cs-card-sub">
                    Séquestre des fonds utilisateurs séparé du compte de commissions Cyenoo
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="cs-btn cs-btn-secondary cs-btn-sm"
                disabled={busy}
                onClick={() => void onRefresh()}
              >
                <RefreshCw size={14} />
                <span>Réconcilier</span>
              </button>
            </div>

            <div className="cs-grid-2">
              <div className="cs-card" style={{ background: "var(--cs-surface-muted)", display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                  <span style={{ color: "var(--cs-muted)" }}>Fonds Escrow bloqués (Commandes)</span>
                  <strong className="tabular-nums">{formatFcfa(infrastructure.bank_custody.locked_escrow_total)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                  <span style={{ color: "var(--cs-muted)" }}>Float portefeuilles disponibles</span>
                  <strong className="tabular-nums">{formatFcfa(infrastructure.bank_custody.available_wallet_float)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, paddingTop: 10, borderTop: "1px solid var(--cs-border)" }}>
                  <span>Total cantonné en Banque Partenaire</span>
                  <strong className="tabular-nums" style={{ color: "var(--cs-accent)" }}>
                    {formatFcfa(infrastructure.bank_custody.cantonment_balance)}
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: "var(--cs-muted)" }}>
                  <span>Compte Entreprise Cyenoo (3% commissions)</span>
                  <strong className="tabular-nums">{formatFcfa(enterpriseBalance)}</strong>
                </div>
              </div>

              <div style={{ display: "grid", gap: 10 }}>
                <label className="cs-field">
                  <span>Banque partenaire (UEMOA)</span>
                  <input
                    className="cs-input"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                  />
                </label>
                <label className="cs-field">
                  <span>Référence compte de cantonnement / IBAN masqué</span>
                  <input
                    className="cs-input tabular-nums"
                    value={bankRef}
                    onChange={(e) => setBankRef(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="cs-btn cs-btn-primary"
                  disabled={busy}
                  onClick={() => void savePartnerBank()}
                >
                  <Save size={15} />
                  <span>Mettre à jour la banque séquestre</span>
                </button>
              </div>
            </div>

            {/* Journal de cantonnement Banque Partenaire */}
            <div style={{ display: "grid", gap: 10, paddingTop: 12, borderTop: "1px solid var(--cs-border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>Journal de cantonnement Banque Partenaire</strong>
                <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                  {infrastructure.recent_movements.length} mouvement(s)
                </span>
              </div>

              {infrastructure.recent_movements.length === 0 ? (
                <p style={{ color: "var(--cs-muted)", fontSize: 13, margin: 0 }}>
                  Aucun mouvement bancaire enregistré.
                </p>
              ) : (
                <div className="cs-table-wrap">
                  <table className="cs-table">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Référence</th>
                        <th>Rail</th>
                        <th>Montant</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {infrastructure.recent_movements.slice(0, 15).map((m) => (
                        <tr key={m.id}>
                          <td>
                            <strong style={{ display: "block", fontSize: 12.5 }}>{m.movement_type}</strong>
                            {m.notes && (
                              <span style={{ fontSize: 11.5, color: "var(--cs-muted)" }}>{m.notes}</span>
                            )}
                          </td>
                          <td className="tabular-nums" style={{ fontSize: 12.5 }}>
                            {m.reference || m.commande_id || "—"}
                          </td>
                          <td style={{ fontSize: 12 }}>
                            <span className={`cs-pill ${m.rail_layer === "2_licensed_aggregator" ? "warning" : "neutral"}`}>
                              {m.provider_rail || m.rail_layer || "Direct"}
                            </span>
                          </td>
                          <td className="tabular-nums">
                            <strong>{formatFcfa(m.amount)}</strong>
                            {m.commission_amount > 0 && (
                              <span style={{ display: "block", fontSize: 11, color: "var(--cs-muted)" }}>
                                Com. {formatFcfa(m.commission_amount)}
                              </span>
                            )}
                          </td>
                          <td className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                            {formatDateTime(m.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {subtab === "flags" && (
        <section className="cs-card" style={{ display: "grid", gap: 12 }}>
          <div className="cs-card-head" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Sliders size={18} color="var(--cs-accent)" />
              <div>
                <h2 className="cs-card-title">Interrupteurs fonctionnels</h2>
                <p className="cs-card-sub">
                  Activez ou coupez instantanément chaque service dans l&apos;application utilisateur
                </p>
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            {flags.map((f) => {
              const meta = FLAG_META[f.key] || { label: f.key, desc: "" };
              return (
                <div key={f.key} className="cs-switch-row">
                  <div>
                    <strong style={{ display: "block", fontSize: 14 }}>{meta.label}</strong>
                    {meta.desc && (
                      <span style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>{meta.desc}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={f.enabled}
                    aria-label={meta.label}
                    disabled={busy}
                    className={`cs-switch${meta.danger ? " danger" : ""}${f.enabled ? " on" : ""}`}
                    onClick={() => void toggleFlag(f.key, f.enabled)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {subtab === "webhooks" && (
        <section className="cs-card" style={{ display: "grid", gap: 14 }}>
          <div className="cs-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="cs-card-title">Journaux Webhooks Opérateurs (Debug)</h2>
              <p className="cs-card-sub">
                Inspection complète du payload entrant Flooz / Mixx by Yas et replay idempotent sécurisé
              </p>
            </div>
          </div>

          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Opérateur</th>
                  <th>Réf</th>
                  <th>Statut traité</th>
                  <th>Signature OK ?</th>
                  <th className="cs-num">Payload</th>
                </tr>
              </thead>
              <tbody>
                {webhookLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: 28, color: "var(--cs-muted)" }}>
                      Aucun webhook enregistré.
                    </td>
                  </tr>
                ) : (
                  webhookLogs.map((w) => (
                    <tr key={w.id}>
                      <td className="tabular-nums" style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>
                        {formatDateTime(w.created_at)}
                      </td>
                      <td>{w.operator}</td>
                      <td className="tabular-nums" style={{ fontWeight: 700 }}>{w.reference}</td>
                      <td>
                        <span className="cs-status info">{w.processed_status}</span>
                      </td>
                      <td>
                        <span className={`cs-status ${w.signature_ok ? "success" : "danger"}`}>
                          {w.signature_ok ? "OUI" : "NON"}
                        </span>
                      </td>
                      <td className="cs-num">
                        <button
                          type="button"
                          className="cs-btn cs-btn-secondary cs-btn-sm"
                          onClick={() => setSelectedWebhook(w)}
                        >
                          Voir payload
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {selectedWebhook && (
            <div className="cs-backdrop" onClick={() => setSelectedWebhook(null)}>
              <aside className="cs-drawer" onClick={(e) => e.stopPropagation()} aria-label="Détail webhook">
                <div className="cs-drawer-head">
                  <div>
                    <h2 className="cs-card-title">Webhook {selectedWebhook.reference}</h2>
                    <p className="cs-card-sub">
                      {selectedWebhook.operator} · {formatDateTime(selectedWebhook.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="cs-btn cs-btn-secondary cs-btn-sm"
                    onClick={() => setSelectedWebhook(null)}
                  >
                    Fermer
                  </button>
                </div>

                <div className="cs-card" style={{ display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span style={{ color: "var(--cs-muted)" }}>Statut traité</span>
                    <strong>{selectedWebhook.processed_status}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span style={{ color: "var(--cs-muted)" }}>Signature OK ?</span>
                    <strong>{selectedWebhook.signature_ok ? "OUI" : "NON"}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span style={{ color: "var(--cs-muted)" }}>Replays effectués</span>
                    <strong className="tabular-nums">{selectedWebhook.replayed_count || 0}</strong>
                  </div>
                </div>

                <div className="cs-card" style={{ display: "grid", gap: 8 }}>
                  <strong style={{ fontSize: 13.5 }}>Payload JSON complet</strong>
                  <pre
                    style={{
                      margin: 0,
                      padding: 12,
                      borderRadius: 10,
                      background: "var(--cs-surface-muted)",
                      border: "1px solid var(--cs-border)",
                      fontSize: 12,
                      overflowX: "auto",
                      maxHeight: 280,
                    }}
                  >
                    {JSON.stringify(selectedWebhook.payload, null, 2)}
                  </pre>
                </div>

                <button
                  type="button"
                  className="cs-btn cs-btn-primary"
                  disabled={busy || !selectedWebhook.signature_ok}
                  onClick={() => void replayWebhook(selectedWebhook)}
                >
                  <RefreshCw size={15} />
                  <span>Rejouer ce webhook</span>
                </button>
              </aside>
            </div>
          )}
        </section>
      )}

      {subtab === "security" && (
        <div className="cs-grid-2">
          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <KeyRound size={18} color="var(--cs-accent)" />
                <div>
                  <h2 className="cs-card-title">Code de verrouillage Studio</h2>
                  <p className="cs-card-sub">
                    Code privé à 6 chiffres pour verrouiller cet espace créateur (défaut : 123456)
                  </p>
                </div>
              </div>
            </div>

            <label className="cs-field">
              <span>Code PIN Studio (6 chiffres)</span>
              <input
                className="cs-input tabular-nums"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </label>

            <button type="button" className="cs-btn cs-btn-primary" onClick={saveCreatorPin}>
              <Save size={16} />
              <span>Mettre à jour le code Studio</span>
            </button>

            <div className="cs-card" style={{ background: "var(--cs-surface-muted)", display: "flex", alignItems: "center", gap: 10 }}>
              <ShieldCheck size={18} color="#16a34a" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: "#334155" }}>
                Isolation active : aucun lien ou bouton dans l&apos;application utilisateur ne mène vers cet espace.
              </span>
            </div>
          </section>

          <section className="cs-card" style={{ display: "grid", gap: 12 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Journal d&apos;audit créateur</h2>
                <p className="cs-card-sub">Traçabilité complète des actions effectuées depuis Cyenoo Studio</p>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8, maxHeight: 360, overflowY: "auto" }}>
              {auditLogs.length === 0 ? (
                <p style={{ color: "var(--cs-muted)", fontSize: 13.5, textAlign: "center", padding: 24 }}>
                  Aucune action enregistrée.
                </p>
              ) : (
                auditLogs.slice(0, 30).map((log) => (
                  <div
                    key={log.id}
                    style={{
                      padding: "10px 12px",
                      border: "1px solid var(--cs-border)",
                      borderRadius: 10,
                      display: "grid",
                      gap: 3,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>{log.action}</strong>
                      <span className="tabular-nums" style={{ fontSize: 11.5, color: "var(--cs-muted)" }}>
                        {formatDateTime(log.created_at)}
                      </span>
                    </div>
                    {log.details && (
                      <span style={{ fontSize: 12.5, color: "var(--cs-muted)" }}>{log.details}</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
