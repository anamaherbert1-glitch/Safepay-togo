"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronDown, QrCode, Send, Wallet, X } from "lucide-react";
import QRCode from "qrcode";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";
import { SAFE_PAY_COUNTRIES, onlyPhoneCharacters, validatePhone } from "@/lib/phone";
import { operatorsForCountry } from "@/lib/mm-operators";
import { OperatorBadgeGrid } from "@/components/mm/OperatorBadge";
import { encodeCyenooQr } from "@/lib/qrEscrow";

const money = (n: number) => `${Math.round(n || 0).toLocaleString("fr-FR")} FCFA`;

export default function NewTransactionPage() {
  const router = useRouter();
  const operators = useMemo(() => operatorsForCountry("TG"), []);
  const [recipientPhone, setRecipientPhone] = useState("");
  const [recipientOperator, setRecipientOperator] = useState("MIXX_TG");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [deliveryDelay, setDeliveryDelay] = useState("");
  const [conditions, setConditions] = useState("");
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [myUserId, setMyUserId] = useState("");
  const [myPhone, setMyPhone] = useState("");
  const [myName, setMyName] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(true);
  const [feeConfig, setFeeConfig] = useState({ percent: 3 });
  const [qrUrl, setQrUrl] = useState("");
  const [qrTransferId, setQrTransferId] = useState("");
  const [qrTargetPhone, setQrTargetPhone] = useState("");
  const [qrLiveStatus, setQrLiveStatus] = useState<string>("");
  const [qrOpen, setQrOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const qPhone = sp.get("phone");
      const qOp = sp.get("op");
      const qAmt = sp.get("amount");
      const qDesc = sp.get("desc");
      if (qPhone) setRecipientPhone(qPhone);
      if (qOp) {
        setRecipientOperator(qOp.toLowerCase().includes("flooz") ? "MOOV_TG" : "MIXX_TG");
      }
      if (qAmt) setAmount(qAmt.replace(/[^\d]/g, ""));
      if (qDesc) setDescription(qDesc);
    }

    let active = true;
    const syncData = () => {
      const s = createClient();
      Promise.all([
        s.auth.getUser(),
        s.rpc("get_my_profile"),
        s.rpc("get_my_wallet"),
        s.rpc("calculate_transaction_fees", {
          p_amount: 10000,
          p_currency: "XOF",
          p_provider_id: null,
          p_payment_method_id: null,
        }),
      ])
        .then(([authRes, profileRes, walletRes, feeRes]) => {
          if (!active) return;
          if (authRes.data?.user?.id) setMyUserId(authRes.data.user.id);
          const profile = Array.isArray(profileRes.data) ? profileRes.data[0] : profileRes.data;
          if (profile) {
            setMyPhone(String(profile.phone || ""));
            setMyName(String(profile.full_name || ""));
            setPhoneVerified(Boolean(profile.phone_verified ?? true));
          }
          if (walletRes.data) {
            setWalletBalance(Number((walletRes.data as { balance?: number }).balance || 0));
          }
          const sample = feeRes.data as { commission_percent?: number } | null;
          if (sample && typeof sample.commission_percent === "number") {
            setFeeConfig({ percent: Number(sample.commission_percent) });
          }
        })
        .catch(() => {});
    };

    syncData();
    const onStore = () => syncData();
    window.addEventListener("cyenoo-store-updated", onStore);
    router.prefetch("/transactions");
    return () => {
      active = false;
      window.removeEventListener("cyenoo-store-updated", onStore);
    };
  }, [router]);

  useEffect(() => {
    if (!qrOpen || !qrTransferId) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/qr-transfer/status?id=${encodeURIComponent(qrTransferId)}`);
        if (!res.ok || !active) return;
        const json = await res.json();
        const st = json?.transfer?.statut;
        if (st && active) {
          setQrLiveStatus(st);
          if (st === "ENVOYE_DIRECT") {
            window.dispatchEvent(new Event("cyenoo-store-updated"));
          }
        }
      } catch {}
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [qrOpen, qrTransferId]);

  const numericAmount = useMemo(() => {
    const n = Math.round(Number(amount));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amount]);

  const insufficientBalance = numericAmount > 0 && walletBalance < numericAmount;
  const canGenerateQr = !busy && numericAmount > 0 && walletBalance >= numericAmount && Boolean(recipientPhone.trim());
  const estimatedCommission = Math.round((numericAmount * feeConfig.percent) / 100);
  const sellerNet = Math.max(0, numericAmount - estimatedCommission);

  async function generateQr() {
    setError("");
    if (!phoneVerified) {
      setError("Vérifiez votre numéro par OTP avant de générer un code QR.");
      return;
    }
    const countryMeta = SAFE_PAY_COUNTRIES.find((c) => c.code === "TG");
    const phoneResult = countryMeta
      ? validatePhone(countryMeta.code, recipientPhone)
      : { valid: false as const, e164: "", reason: "Numéro invalide." };
    if (!phoneResult.valid) {
      setError(phoneResult.reason);
      return;
    }
    if (numericAmount <= 0) {
      setError("Entrez un montant valide pour générer le code QR.");
      return;
    }
    if (walletBalance < numericAmount) {
      setError(
        `Solde insuffisant (${money(walletBalance)}). Rechargez votre portefeuille pour pouvoir générer un code QR.`
      );
      return;
    }
    if (myPhone && phoneResult.e164 === myPhone) {
      setError("Vous ne pouvez pas générer un code QR pour votre propre numéro.");
      return;
    }

    setBusy(true);
    try {
      const s = createClient();
      const {
        data: { user },
      } = await s.auth.getUser();
      const uid = user?.id || myUserId;
      if (!uid) throw new Error("Session expirée.");

      const opLabel =
        recipientOperator === "MOOV_TG" ? "Flooz (Moov)" : ("Mixx by Yas (Togocel)" as const);

      const res = await fetch("/api/qr-transfer/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender_user_id: uid,
          sender_phone: myPhone,
          sender_name: myName || "Expéditeur Cyenoo",
          recipient_phone: phoneResult.e164,
          recipient_operator: opLabel,
          montant: numericAmount,
          wallet_balance: walletBalance,
          description: description.trim() || "Transfert direct QR",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Impossible de générer le code QR.");
      }

      const payload = encodeCyenooQr({
        type: "cyenoo_direct_qr",
        transfer_id: json.transfer.id,
        transfer_code: json.transfer.transfer_code,
        sender_user_id: uid,
        sender_phone: json.transfer.sender_phone,
        sender_name: json.transfer.sender_name,
        recipient_phone: json.transfer.recipient_phone,
        recipient_operator: opLabel,
        amount: numericAmount,
        description: json.transfer.description,
        sig: json.qr_sig,
      });

      const url = await QRCode.toDataURL(payload, {
        width: 240,
        margin: 2,
        color: { dark: "#0b1b36", light: "#ffffff" },
      });
      setQrTransferId(json.transfer.id);
      setQrTargetPhone(json.transfer.recipient_phone);
      setQrLiveStatus("EN_ATTENTE_SCAN");
      setQrUrl(url);
      setQrOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de générer le code QR.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");

    if (!phoneVerified) {
      setError("Vérifiez votre numéro par OTP avant d'utiliser votre portefeuille.");
      return;
    }

    const countryMeta = SAFE_PAY_COUNTRIES.find((c) => c.code === "TG");
    const phoneResult = countryMeta
      ? validatePhone(countryMeta.code, recipientPhone)
      : { valid: false as const, e164: "", reason: "Pays invalide." };

    if (!recipientOperator) {
      setError("Choisissez l'opérateur du destinataire.");
      return;
    }
    if (!phoneResult.valid) {
      setError(phoneResult.reason);
      return;
    }
    if (myPhone && phoneResult.e164 === myPhone) {
      setError("Vous ne pouvez pas commander votre propre produit.");
      return;
    }
    if (!description.trim() || numericAmount <= 0) {
      setError("Vérifiez l'objet et le montant.");
      return;
    }
    if (walletBalance < numericAmount) {
      setError(`Solde insuffisant (${money(walletBalance)}). Veuillez recharger votre portefeuille.`);
      return;
    }

    setBusy(true);
    try {
      const s = createClient();
      const recipientLabel =
        operators.find((o) => o.code === recipientOperator)?.label ?? "Mixx by Yas (Togocel)";

      const { data: id, error: e } = await s.rpc("create_cyenoo_transaction", {
        p_recipient_phone: phoneResult.e164,
        p_corridor_country: "TG",
        p_recipient_operator: recipientLabel,
        p_payment_source: "wallet",
        p_description: description.trim(),
        p_amount: numericAmount,
        p_delivery_delay: deliveryDelay.trim() || null,
        p_conditions: conditions.trim() || null,
      });
      if (e) throw e;
      router.replace(`/transactions/${id as string}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de créer la commande.");
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <h1 className="sp-title" style={{ marginBottom: 0 }}>
            Envoyer de l&apos;argent
          </h1>
        </div>

        <div className="sp-total-banner" style={{ padding: "11px 14px" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Wallet size={16} />
            Solde portefeuille
          </span>
          <strong className="tabular-nums" style={{ fontSize: 16 }}>
            {money(walletBalance)}
          </strong>
        </div>

        <form className="sp-form" onSubmit={submit}>
          <OperatorBadgeGrid
            operators={operators}
            value={recipientOperator}
            onChange={setRecipientOperator}
          />

          <label>
            Numéro de retrait du destinataire
            <input
              inputMode="tel"
              autoComplete="tel"
              placeholder="90 00 00 00"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(onlyPhoneCharacters(e.target.value))}
              required
            />
          </label>

          <label>
            Produit ou motif
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex. Téléphone, transfert direct..."
              required
            />
          </label>

          <label>
            Montant (FCFA)
            <input
              className="tabular-nums sp-total"
              style={{ fontSize: 18, fontWeight: 700, margin: 0 }}
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="0"
              required
            />
          </label>

          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              border: 0,
              background: "transparent",
              color: "var(--sp-muted)",
              fontSize: 12.5,
              fontWeight: 600,
              padding: "2px 0",
              width: "fit-content",
            }}
          >
            <ChevronDown
              size={15}
              style={{
                transform: showOptions ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.15s ease",
              }}
            />
            <span>{showOptions ? "Masquer les options" : "Délai ou conditions (optionnel)"}</span>
          </button>

          {showOptions && (
            <div style={{ display: "grid", gap: 12 }}>
              <label>
                Délai
                <input
                  value={deliveryDelay}
                  onChange={(e) => setDeliveryDelay(e.target.value)}
                  placeholder="Ex. 48 h"
                />
              </label>
              <label>
                Conditions
                <textarea
                  value={conditions}
                  onChange={(e) => setConditions(e.target.value)}
                  rows={2}
                  placeholder="Précisions éventuelles"
                />
              </label>
            </div>
          )}

          {numericAmount > 0 && (
            <div className="sp-total-banner" aria-label="Total à payer" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Total à payer</span>
                <strong className="tabular-nums">{money(numericAmount)}</strong>
              </div>
              <small style={{ fontSize: 11.5, opacity: 0.85 }}>
                Escrow ({feeConfig.percent}% = {money(estimatedCommission)} · Net {money(sellerNet)}) ou Transfert direct immédiat par Code QR
              </small>
            </div>
          )}

          {insufficientBalance && (
            <div className="sp-form-error" role="alert" style={{ display: "grid", gap: 8, marginTop: 0 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <AlertTriangle size={16} />
                Solde insuffisant ({money(walletBalance)}). Impossible de commander ou de générer un code QR.
              </span>
              <button
                type="button"
                className="safepay-primary"
                style={{ minHeight: 40, fontSize: 13 }}
                onClick={() => router.push("/wallet/deposit")}
              >
                Recharger mon portefeuille
              </button>
            </div>
          )}

          {error && (
            <p className="sp-form-error" role="alert">
              {error}
            </p>
          )}

          <div className="sp-action-stack">
            <button
              type="submit"
              className="safepay-primary cyenoo-primary"
              disabled={busy || insufficientBalance}
            >
              <Send size={17} strokeWidth={2.4} />
              <span>{busy ? "Blocage…" : "Commander"}</span>
            </button>
            <button
              type="button"
              className="sp-secondary-button"
              disabled={!canGenerateQr}
              onClick={() => void generateQr()}
              title={insufficientBalance ? "Solde insuffisant pour générer un code QR" : "Générer un code QR direct"}
            >
              <QrCode size={17} strokeWidth={2.3} />
              <span>Code QR</span>
            </button>
          </div>
        </form>

        {qrOpen && qrUrl && (
          <div className="sp-sheet-backdrop" onClick={() => setQrOpen(false)}>
            <div className="sp-sheet" onClick={(e) => e.stopPropagation()} style={{ justifyItems: "center" }}>
              <div className="sp-sheet-handle" />
              <div className="sp-section-head" style={{ width: "100%", marginBottom: 0 }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>Code QR Transfert Direct</h3>
                <button
                  type="button"
                  className="sp-secondary-button"
                  style={{ width: 34, minHeight: 34, padding: 0 }}
                  onClick={() => setQrOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
              <div style={{ background: "#fff", padding: 12, borderRadius: 16 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrUrl} alt="QR transfert direct Cyenoo" width={210} height={210} />
              </div>
              <p className="sp-muted" style={{ textAlign: "center", fontSize: 12.5 }}>
                Réservé exclusivement au numéro <strong>{qrTargetPhone}</strong> · Sans blocage escrow.
              </p>
              {qrLiveStatus === "ENVOYE_DIRECT" ? (
                <p className="sp-success-note" role="status">
                  <CheckCircle2 size={16} />
                  <span>Transfert direct envoyé avec succès !</span>
                </p>
              ) : qrLiveStatus === "SCANNE_ATTENTE_BIOMETRIE" ? (
                <p className="sp-muted" style={{ color: "var(--sp-primary)", fontWeight: 700 }}>
                  Code scanné ! Confirmez avec votre biométrie dans la fenêtre qui vient de s&apos;ouvrir.
                </p>
              ) : (
                <p className="sp-muted" style={{ fontSize: 12 }}>
                  En attente que {qrTargetPhone} scanne ce code QR…
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}
