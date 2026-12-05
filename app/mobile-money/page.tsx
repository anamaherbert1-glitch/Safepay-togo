"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Send } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";
import {
  CYENOO_CORRIDORS,
  CorridorCountry,
  corridorFromCountryCode,
  operatorsForCountry,
} from "@/lib/mm-operators";
import { OperatorBadge } from "@/components/mm/OperatorBadge";

export default function MobileMoneyPage() {
  const router = useRouter();
  const [country, setCountry] = useState<CorridorCountry>("TG");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = createClient();
        const { data } = await s.rpc("get_my_profile");
        if (!active) return;
        const profile = Array.isArray(data) ? data[0] : data;
        if (profile?.country) setCountry(corridorFromCountryCode(String(profile.country)));
      } catch {
        /* keep TG */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const operators = operatorsForCountry(country);
  const countryLabel = CYENOO_CORRIDORS.find((c) => c.code === country)?.label ?? country;

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Mobile Money</h1>
            <p className="sp-muted" style={{ marginTop: 4 }}>
              Opérateurs disponibles pour {countryLabel}
            </p>
          </div>
        </div>

        <section className="sp-section-card">
          <div className="sp-form">
            <label>
              Pays
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value as CorridorCountry)}
              >
                {CYENOO_CORRIDORS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
            {operators.map((op) => (
              <OperatorBadge key={op.code} operator={op} />
            ))}
          </div>
        </section>

        <section className="sp-section-card">
          <h2>Actions rapides</h2>
          <div className="sp-action-stack">
            <button
              type="button"
              className="sp-secondary-button"
              onClick={() => router.push("/wallet/deposit")}
            >
              <ArrowDownLeft size={18} strokeWidth={2} />
              <span>Recharger</span>
            </button>
            <button
              type="button"
              className="sp-secondary-button"
              onClick={() => router.push("/wallet/withdraw")}
            >
              <ArrowUpRight size={18} strokeWidth={2} />
              <span>Retirer</span>
            </button>
            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              onClick={() => router.push("/transactions/new")}
            >
              <Send size={18} strokeWidth={2} />
              <span>Envoyer de l&apos;argent</span>
            </button>
          </div>
        </section>
      </section>
    </AppShell>
  );
}
