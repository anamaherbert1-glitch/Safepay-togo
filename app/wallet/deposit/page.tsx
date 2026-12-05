"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";
import { operatorsForCountry } from "@/lib/mm-operators";
import { OperatorBadgeGrid } from "@/components/mm/OperatorBadge";

type PendingRecharge = {
  reference_operateur: string;
  user_id: string;
  montant: number;
  operateur: "Flooz (Moov)" | "Mixx by Yas (Togocel)";
  telephone: string;
  aggregateur: string;
  ussd_challenge: string;
  message: string;
};

export default function DepositPage() {
  const router = useRouter();
  const operators = useMemo(() => operatorsForCountry("TG"), []);
  const [operatorCode, setOperatorCode] = useState("MIXX_TG");
  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState("");
  const [userId, setUserId] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [pending, setPending] = useState<PendingRecharge | null>(null);
  const [confirmedMsg, setConfirmedMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = createClient();
        const [{ data: uData }, { data: pData }] = await Promise.all([
          s.auth.getUser(),
          s.rpc("get_my_profile"),
        ]);
        if (!active) return;
        const profile = Array.isArray(pData) ? pData[0] : pData;
        if (uData?.user?.id) setUserId(uData.user.id);
        if (profile?.phone) setPhone(String(profile.phone));
        setPhoneVerified(Boolean(profile?.phone_verified ?? true));
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const numericAmount = Math.round(Number(amount));
    if (!Number.isFinite(numericAmount) || numericAmount < 100 || numericAmount % 5 !== 0) {
      setError("Le montant doit être d'au moins 100 F et multiple de 5 XOF.");
      return;
    }
    if (!operatorCode) {
      setError("Choisissez Flooz (Moov) ou Mixx by Yas (Togocel).");
      return;
    }
    if (!/^\+?[0-9\s]{8,18}$/.test(phone.trim())) {
      setError("Entrez un numéro Mobile Money valide.");
      return;
    }
    if (!phoneVerified) {
      setError("Votre numéro doit être vérifié par OTP avant de recharger votre portefeuille.");
      return;
    }

    const op = operators.find((o) => o.code === operatorCode);
    const operateurLabel =
      op?.code === "MOOV_TG" ? "Flooz (Moov)" : ("Mixx by Yas (Togocel)" as const);

    setBusy(true);
    try {
      const s = createClient();
      const {
        data: { user },
      } = await s.auth.getUser();
      const uid = user?.id || userId;
      if (!uid) throw new Error("Session expirée. Reconnectez-vous.");

      const res = await fetch("/api/wallet/recharge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: uid,
          montant: numericAmount,
          operateur: operateurLabel,
          telephone: phone.trim(),
          phone_verified: phoneVerified,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Impossible d'initialiser la recharge.");
      }

      // Record EN_ATTENTE intent in wallet ledger store (never credits balance)
      const { error: intentErr } = await s.rpc("create_recharge_intent", {
        p_montant: numericAmount,
        p_operateur: operateurLabel,
        p_telephone: json.telephone || phone.trim(),
        p_reference_operateur: json.reference_operateur,
        p_aggregateur: json.aggregateur,
      });
      if (intentErr) throw intentErr;

      if (json.payment_url) {
        window.location.assign(json.payment_url);
        return;
      }

      setPending({
        reference_operateur: json.reference_operateur,
        user_id: uid,
        montant: numericAmount,
        operateur: operateurLabel,
        telephone: json.telephone || phone.trim(),
        aggregateur: json.aggregateur,
        ussd_challenge: json.ussd_challenge,
        message: json.message,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'initialiser la recharge.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmByWebhook() {
    if (!pending) return;
    setError("");
    setBusy(true);
    try {
      // Payment confirmation happens STRICTLY through /api/webhooks/payment
      const whRes = await fetch("/api/webhooks/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference_operateur: pending.reference_operateur,
          user_id: pending.user_id,
          montant: pending.montant,
          operateur: pending.operateur,
          telephone: pending.telephone,
          ussd_challenge: pending.ussd_challenge,
        }),
      });
      const whJson = await whRes.json();
      if (!whRes.ok || !whJson?.success || whJson.statut !== "CONFIRME") {
        throw new Error(whJson?.error || "Le paiement n'a pas été confirmé par l'opérateur.");
      }

      const s = createClient();
      const { data: rpcData, error: rpcErr } = await s.rpc("confirm_recharge_by_webhook", {
        p_reference_operateur: pending.reference_operateur,
        p_montant: pending.montant,
        p_operateur: pending.operateur,
        p_telephone: pending.telephone,
      });
      if (rpcErr) throw rpcErr;

      const msg =
        (rpcData as { message?: string } | null)?.message ||
        `Votre portefeuille a été rechargé de ${pending.montant.toLocaleString("fr-FR")} F.`;
      setConfirmedMsg(msg);
      setTimeout(() => {
        router.replace("/wallet");
      }, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirmation webhook échouée.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Recharger mon portefeuille</h1>
            <p className="sp-muted" style={{ marginTop: 4 }}>
              Flooz (Moov) ou Mixx by Yas (Togocel) · Validation par webhook uniquement
            </p>
          </div>
        </div>

        {confirmedMsg ? (
          <section className="sp-section-card" style={{ display: "grid", gap: 12, textAlign: "center" }}>
            <div className="sp-empty-icon" style={{ margin: "0 auto" }}>
              <CheckCircle2 size={26} color="var(--sp-green)" />
            </div>
            <strong style={{ fontSize: 16 }}>Rechargement confirmé</strong>
            <p className="sp-success-note" style={{ justifyContent: "center" }}>
              {confirmedMsg}
            </p>
          </section>
        ) : pending ? (
          <section className="sp-section-card" style={{ display: "grid", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="sp-tx-icon amber">
                <Clock size={20} strokeWidth={2.2} />
              </span>
              <div>
                <strong style={{ display: "block", fontSize: 15 }}>En attente de validation USSD</strong>
                <small className="sp-muted">Référence : {pending.reference_operateur}</small>
              </div>
            </div>

            <div className="sp-detail-grid">
              <div>
                <span>Opérateur</span>
                <strong>{pending.operateur}</strong>
              </div>
              <div>
                <span>Montant</span>
                <strong className="tabular-nums">{pending.montant.toLocaleString("fr-FR")} FCFA</strong>
              </div>
              <div>
                <span>Numéro payeur</span>
                <strong className="tabular-nums">{pending.telephone}</strong>
              </div>
              <div>
                <span>Statut</span>
                <strong style={{ color: "var(--sp-amber)" }}>EN_ATTENTE</strong>
              </div>
            </div>

            <p className="sp-muted" style={{ fontSize: 12.5 }}>
              Un push USSD a été envoyé sur votre téléphone. Votre portefeuille ne sera crédité qu&apos;après réception de la confirmation webhook de l&apos;agrégateur.
            </p>

            {error && (
              <p className="sp-form-error" role="alert">
                {error}
              </p>
            )}

            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              disabled={busy}
              onClick={() => void confirmByWebhook()}
            >
              <ShieldCheck size={18} strokeWidth={2.2} />
              <span>{busy ? "Vérification webhook…" : "Valider le code secret USSD"}</span>
            </button>
            <button
              type="button"
              className="sp-secondary-button"
              disabled={busy}
              onClick={() => setPending(null)}
            >
              Modifier le montant
            </button>
          </section>
        ) : (
          <section className="sp-section-card">
            <form className="sp-form" onSubmit={submit}>
              <div>
                <span style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 4 }}>
                  Choisir l&apos;opérateur Mobile Money
                </span>
                <OperatorBadgeGrid
                  operators={operators}
                  value={operatorCode}
                  onChange={setOperatorCode}
                />
              </div>

              <label>
                Montant à recharger (FCFA)
                <input
                  className="tabular-nums"
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="Ex. 15000"
                  required
                />
              </label>

              <label>
                Numéro qui va payer
                <input
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+228 90 00 00 00"
                  required
                />
              </label>

              {error && (
                <p className="sp-form-error" role="alert">
                  {error}
                </p>
              )}

              <button className="safepay-primary cyenoo-primary" type="submit" disabled={busy}>
                <ArrowDownLeft size={18} strokeWidth={2} />
                <span>{busy ? "Envoi du push USSD…" : "Recharger mon portefeuille"}</span>
              </button>
            </form>
          </section>
        )}
      </section>
    </AppShell>
  );
}
