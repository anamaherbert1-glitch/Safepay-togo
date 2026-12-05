"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Send } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";
import { SAFE_PAY_COUNTRIES, onlyPhoneCharacters, validatePhone } from "@/lib/phone";
import {
  CorridorCountry,
  corridorFromCountryCode,
  operatorsForCountry,
} from "@/lib/mm-operators";
import { OperatorBadgeGrid } from "@/components/mm/OperatorBadge";

const money = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`;

const PHONE_PLACEHOLDERS: Partial<Record<CorridorCountry, string>> = {
  TG: "90 00 00 00",
  BF: "70 00 00 00",
  BJ: "90 00 00 00",
  CI: "07 00 00 00 00",
  SN: "77 000 00 00",
  ML: "70 00 00 00",
  NE: "90 00 00 00",
};

export default function NewTransactionPage() {
  const router = useRouter();
  const [corridor, setCorridor] = useState<CorridorCountry>("TG");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [recipientOperator, setRecipientOperator] = useState("MIXX_TG");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [deliveryDelay, setDeliveryDelay] = useState("");
  const [conditions, setConditions] = useState("");
  const [feeConfig, setFeeConfig] = useState({
    percent: 2,
    fixed: 0,
    min: 100,
    max: null as number | null,
    payer: "buyer" as "buyer" | "seller" | "split",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const operators = useMemo(() => operatorsForCountry(corridor), [corridor]);

  useEffect(() => {
    let active = true;
    const syncData = () => {
      const s = createClient();
      Promise.all([
        s.rpc("get_my_profile"),
        s.rpc("calculate_transaction_fees", {
          p_amount: 10000,
          p_currency: "XOF",
          p_provider_id: null,
          p_payment_method_id: null,
        }),
      ])
        .then(([profileRes, feeRes]) => {
          if (!active) return;
          const profile = Array.isArray(profileRes.data) ? profileRes.data[0] : profileRes.data;
          const code = profile?.country || profile?.country_code || null;
          if (code) setCorridor(corridorFromCountryCode(String(code)));
          const sample = feeRes.data as {
            commission_percent?: number;
            commission_fixed?: number;
            minimum_fee?: number;
            maximum_fee?: number | null;
            fee_payer?: "buyer" | "seller" | "split";
          } | null;
          if (sample) {
            setFeeConfig({
              percent: Number(sample.commission_percent ?? 2),
              fixed: Number(sample.commission_fixed ?? 0),
              min: Number(sample.minimum_fee ?? 100),
              max: sample.maximum_fee != null ? Number(sample.maximum_fee) : null,
              payer: sample.fee_payer || "buyer",
            });
          }
        })
        .catch(() => {});
    };

    syncData();
    const onStore = () => syncData();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cyenoo-test-mode-store-v1") syncData();
    };
    window.addEventListener("cyenoo-store-updated", onStore);
    window.addEventListener("storage", onStorage);
    router.prefetch("/transactions");
    return () => {
      active = false;
      window.removeEventListener("cyenoo-store-updated", onStore);
      window.removeEventListener("storage", onStorage);
    };
  }, [router]);

  useEffect(() => {
    if (operators.length > 0 && !operators.some((o) => o.code === recipientOperator)) {
      setRecipientOperator(operators[0].code);
    }
  }, [operators, recipientOperator]);

  // Synchronous zero-latency total computation synced with Creator Admin fee settings
  const buyerTotal = useMemo(() => {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return null;
    let fee = Math.round((n * feeConfig.percent) / 100 + feeConfig.fixed);
    if (fee < feeConfig.min) fee = feeConfig.min;
    if (feeConfig.max !== null && fee > feeConfig.max) fee = feeConfig.max;
    const buyerShare =
      feeConfig.payer === "buyer" ? fee : feeConfig.payer === "split" ? Math.ceil(fee / 2) : 0;
    return n + buyerShare;
  }, [amount, feeConfig]);

  function countryDial(code: CorridorCountry) {
    return SAFE_PAY_COUNTRIES.find((c) => c.code === code);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const n = Number(amount);
    const countryMeta = countryDial(corridor);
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
    if (!description.trim() || !Number.isFinite(n) || n <= 0) {
      setError("Vérifiez l'objet et le montant.");
      return;
    }

    setBusy(true);
    try {
      const s = createClient();
      const recipientLabel =
        operators.find((o) => o.code === recipientOperator)?.label ?? recipientOperator;

      const { data: id, error: e } = await s.rpc("create_cyenoo_transaction", {
        p_recipient_phone: phoneResult.e164,
        p_corridor_country: corridor,
        p_recipient_operator: recipientLabel,
        p_payment_source: "wallet",
        p_description: description.trim(),
        p_amount: n,
        p_delivery_delay: deliveryDelay.trim() || null,
        p_conditions: conditions.trim() || null,
        p_buyer_operator: null,
        p_provider_id: null,
        p_payment_method_id: null,
      });
      if (e) throw e;

      const txId = id as string;
      const { error: fundErr } = await s.rpc("fund_transaction_from_wallet", {
        p_transaction_id: txId,
      });
      if (fundErr) {
        router.replace(
          `/transactions/${txId}?fund=wallet&error=${encodeURIComponent(fundErr.message)}`
        );
        return;
      }
      router.replace(`/transactions/${txId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de créer la transaction.");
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

        <form className="sp-form" onSubmit={submit}>
          <OperatorBadgeGrid
            operators={operators}
            value={recipientOperator}
            onChange={setRecipientOperator}
          />

          <label>
            Numéro du destinataire
            <input
              inputMode="tel"
              autoComplete="tel"
              placeholder={PHONE_PLACEHOLDERS[corridor] ?? "00 00 00 00"}
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(onlyPhoneCharacters(e.target.value))}
              required
            />
          </label>

          <label>
            Objet
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex. Achat téléphone, prestation..."
              required
            />
          </label>

          <label>
            Montant (FCFA)
            <input
              className="tabular-nums sp-total"
              style={{ fontSize: 18, fontWeight: 700, margin: 0 }}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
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

          {buyerTotal !== null && (
            <div className="sp-total-banner" aria-label="Total">
              <span>Total à payer</span>
              <strong className="tabular-nums sp-total">{money(buyerTotal)}</strong>
            </div>
          )}

          {error && (
            <p className="sp-form-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="safepay-primary cyenoo-primary" disabled={busy}>
            <Send size={18} strokeWidth={2.4} />
            <span>{busy ? "Envoi…" : "Envoyer & sécuriser"}</span>
          </button>
        </form>
      </section>
    </AppShell>
  );
}
