"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";
import {
  CYENOO_CORRIDORS,
  CorridorCountry,
  corridorFromCountryCode,
  operatorsForCountry,
} from "@/lib/mm-operators";
import { OperatorBadgeGrid } from "@/components/mm/OperatorBadge";

export default function DepositPage() {
  const router = useRouter();
  const [country, setCountry] = useState<CorridorCountry>("TG");
  const [operatorCode, setOperatorCode] = useState("");
  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const operators = useMemo(() => operatorsForCountry(country), [country]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = createClient();
        const { data } = await s.rpc("get_my_profile");
        if (!active) return;
        const profile = Array.isArray(data) ? data[0] : data;
        if (profile?.country) {
          setCountry(corridorFromCountryCode(String(profile.country)));
        }
        if (profile?.phone) setPhone(String(profile.phone));
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setOperatorCode(operators[0]?.code ?? "");
  }, [country, operators]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount % 5 !== 0) {
      setError("Le montant doit être positif et multiple de 5 XOF.");
      return;
    }
    if (!operatorCode) {
      setError("Choisissez un opérateur Mobile Money.");
      return;
    }
    if (!/^\+?[0-9\s]{8,18}$/.test(phone.trim())) {
      setError("Entrez un numéro de téléphone valide avec son indicatif.");
      return;
    }

    const op = operators.find((o) => o.code === operatorCode);
    const providerLabel = op?.label ?? operatorCode;

    setBusy(true);
    try {
      const supabase = createClient();
      const idempotencyKey = crypto.randomUUID();
      const { data, error: invokeError } = await supabase.functions.invoke("cinetpay-deposit", {
        body: {
          amount: numericAmount,
          currency: "XOF",
          provider: providerLabel,
          operator_code: operatorCode,
          country,
          phone: phone.trim(),
          idempotency_key: idempotencyKey,
          return_url: `${window.location.origin}/wallet`,
        },
      });
      if (invokeError) throw invokeError;
      if (!data?.success) {
        throw new Error(data?.message || data?.error || "Impossible d'initialiser la recharge.");
      }
      if (data.payment_url) {
        window.location.assign(data.payment_url);
        return;
      }
      router.replace("/wallet");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'initialiser la recharge.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Recharger mon wallet</h1>
            <p className="sp-muted" style={{ marginTop: 4 }}>
              Mobile Money instantané
            </p>
          </div>
        </div>

        <section className="sp-section-card">
          <form className="sp-form" onSubmit={submit}>
            <label>
              Pays
              <select value={country} onChange={(e) => setCountry(e.target.value as CorridorCountry)}>
                {CYENOO_CORRIDORS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <span style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 4 }}>
                Opérateur
              </span>
              <OperatorBadgeGrid
                operators={operators}
                value={operatorCode}
                onChange={setOperatorCode}
              />
            </div>

            <label>
              Montant (XOF)
              <input
                className="tabular-nums"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="Ex. 5000"
                required
              />
            </label>

            <label>
              Numéro Mobile Money
              <input
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={
                  (CYENOO_CORRIDORS.find((c) => c.code === country)?.dial || "+228") + " …"
                }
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
              <span>{busy ? "Traitement…" : "Recharger"}</span>
            </button>
          </form>
        </section>
      </section>
    </AppShell>
  );
}
