"use client";

import { useEffect, useState } from "react";
import { KeyRound, Save, ShieldCheck, Sliders } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  type AdminAuditLog,
  type AdminFeatureFlag,
  type AdminFeeSettings,
  formatDateTime,
  formatFcfa,
} from "./types";

type Props = {
  initialTab?: string;
  feeSettings: AdminFeeSettings;
  flags: AdminFeatureFlag[];
  auditLogs: AdminAuditLog[];
  creatorPin: string;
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
    label: "Recharges Mobile Money",
    desc: "Autoriser l'ajout de fonds dans le wallet.",
  },
  withdrawals_enabled: {
    label: "Retraits Mobile Money",
    desc: "Autoriser les demandes de retrait vers Mixx by Yas / Moov Money.",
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
  creatorPin,
  onUpdateCreatorPin,
  onRefresh,
  notifyToast,
}: Props) {
  const [subtab, setSubtab] = useState<"fees" | "flags" | "security">(
    initialTab === "flags" || initialTab === "security" ? initialTab : "fees"
  );

  const [percent, setPercent] = useState(String(feeSettings.commission_percent ?? 2));
  const [fixed, setFixed] = useState(String(feeSettings.commission_fixed ?? 0));
  const [minFee, setMinFee] = useState(String(feeSettings.minimum_fee ?? 100));
  const [maxFee, setMaxFee] = useState(
    feeSettings.maximum_fee != null ? String(feeSettings.maximum_fee) : ""
  );
  const [payer, setPayer] = useState<"buyer" | "seller" | "split">(feeSettings.fee_payer || "buyer");
  const [simAmount, setSimAmount] = useState("25000");

  const [newPin, setNewPin] = useState(creatorPin);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPercent(String(feeSettings.commission_percent ?? 2));
    setFixed(String(feeSettings.commission_fixed ?? 0));
    setMinFee(String(feeSettings.minimum_fee ?? 100));
    setMaxFee(feeSettings.maximum_fee != null ? String(feeSettings.maximum_fee) : "");
    setPayer(feeSettings.fee_payer || "buyer");
  }, [feeSettings]);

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
          aria-selected={subtab === "flags"}
          className={`cs-tab${subtab === "flags" ? " active" : ""}`}
          onClick={() => setSubtab("flags")}
        >
          Interrupteurs système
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
                <span style={{ color: "var(--cs-muted)" }}>Montant saisi</span>
                <strong className="tabular-nums">{formatFcfa(previewAmount)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span style={{ color: "var(--cs-muted)" }}>Commission Cyenoo</span>
                <strong className="tabular-nums" style={{ color: "var(--cs-accent)" }}>
                  {formatFcfa(simFee)}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, paddingTop: 10, borderTop: "1px solid var(--cs-border)" }}>
                <span>Total à payer affiché</span>
                <strong className="tabular-nums">{formatFcfa(simBuyerTotal)}</strong>
              </div>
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
