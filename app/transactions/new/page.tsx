"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, QrCode, Send, Wallet, X } from "lucide-react";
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
  const [myPhone, setMyPhone] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(true);
  const [feeConfig, setFeeConfig] = useState({ percent: 3 });
  const [qrUrl, setQrUrl] = useState("");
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
        s.rpc("get_my_profile"),
        s.rpc("get_my_wallet"),
        s.rpc("calculate_transaction_fees", {
          p_amount: 10000,
          p_currency: "XOF",
          p_provider_id: null,
          p_payment_method_id: null,
        }),
      ])
        .then(([profileRes, walletRes, feeRes]) => {
          if (!active) return;
          const profile = Array.isArray(profileRes.data) ? profileRes.data[0] : profileRes.data;
          if (profile) {
            setMyPhone(String(profile.phone || ""));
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

  const numericAmount = useMemo(() => {
    const n = Math.round(Number(amount));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amount]);

  const insufficientBalance = numericAmount > 0 && walletBalance < numericAmount;
  const estimatedCommission = Math.round((numericAmount * feeConfig.percent) / 100);
  const sellerNet = Math.max(0, numericAmount - estimatedCommission);

  async function generateQr() {
    setError("");
    const countryMeta = SAFE_PAY_COUNTRIES.find((c) => c.code === "TG");
    const phoneResult = countryMeta
      ? validatePhone(countryMeta.code, recipientPhone)
      : { valid: false as const, e164: "", reason: "Numéro invalide." };
    if (!phoneResult.valid) {
      setError(phoneResult.reason);
      return;
    }
    const opLabel =
      recipientOperator === "MOOV_TG" ? "Flooz (Moov)" : ("Mixx by Yas (Togocel)" as const);
    const payload = encodeCyenooQr({
      type: "cyenoo_pay",
      seller_phone: phoneResult.e164,
      seller_operator: opLabel,
      amount: numericAmount > 0 ? numericAmount : undefined,
      description: description.trim() || undefined,
    });
    const url = await QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: { dark: "#0b1b36", light: "#ffffff" },
    });
    setQrUrl(url);
    setQrOpen(true);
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
      setError("Choisissez l'opérateur du vendeur.");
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
            Nouvelle commande Escrow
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
            Numéro du vendeur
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
            Produit ou service
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex. Téléphone, paire de chaussures..."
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
            <div className="sp-total-banner" aria-label="Total à bloquer" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Total débité &amp; bloqué en escrow</span>
                <strong className="tabular-nums">{money(numericAmount)}</strong>
              </div>
              <small style={{ fontSize: 11.5, opacity: 0.85 }}>
                Commission Cyenoo ({feeConfig.percent}% = {money(estimatedCommission)}) · Net versé au vendeur après validation : {money(sellerNet)}
              </small>
            </div>
          )}

          {insufficientBalance && (
            <div className="sp-form-error" role="alert" style={{ display: "grid", gap: 8, marginTop: 0 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <AlertTriangle size={16} />
                Solde insuffisant ({money(walletBalance)} disponibles). Veuillez recharger.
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
              disabled={busy}
              onClick={() => void generateQr()}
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
                <h3 style={{ margin: 0, fontSize: 16 }}>Code QR de paiement</h3>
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
                <img src={qrUrl} alt="QR paiement Cyenoo" width={210} height={210} />
              </div>
              <p className="sp-muted" style={{ textAlign: "center", fontSize: 12.5 }}>
                Scannez ce QR depuis la barre du bas pour exécuter cette commande escrow.
              </p>
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}
