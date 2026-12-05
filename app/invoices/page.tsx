"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { createClient } from "@/lib/supabase/client";

type Invoice = {
  id: string;
  transaction_id: string;
  invoice_number: string;
  currency: string;
  gross_amount: number | string;
  safepay_fee: number | string;
  provider_fee: number | string;
  payout_fee: number | string;
  buyer_total: number | string;
  seller_net: number | string;
  status: string;
  issued_at: string;
};

const money = (v: number | string, c: string) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: c.trim(),
    maximumFractionDigits: 0,
  }).format(Number(v));

export default function InvoicesPage() {
  const router = useRouter();
  const [items, setItems] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const s = createClient();
      const {
        data: { user },
      } = await s.auth.getUser();
      if (!user) {
        setError("Session expirée. Reconnectez-vous.");
        setLoading(false);
        return;
      }
      const { data, error: e } = await s
        .from("invoices")
        .select(
          "id,transaction_id,invoice_number,currency,gross_amount,safepay_fee,provider_fee,payout_fee,buyer_total,seller_net,status,issued_at"
        )
        .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`)
        .order("issued_at", { ascending: false });
      if (!active) return;
      if (e) setError(e.message);
      else setItems((data ?? []) as Invoice[]);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Factures</h1>
          </div>
        </div>

        {loading ? (
          <div className="sp-page-loading">
            <CyenooLoader size={52} />
          </div>
        ) : error ? (
          <p className="sp-form-error">{error}</p>
        ) : items.length === 0 ? (
          <section className="sp-section-card sp-empty-list">
            <div className="sp-empty-icon">
              <FileText size={22} strokeWidth={1.8} />
            </div>
            <strong>Aucune facture</strong>
            <span>Les reçus apparaîtront après vos transactions finalisées.</span>
          </section>
        ) : (
          <section className="sp-notification-list">
            {items.map((i) => (
              <button
                type="button"
                className="sp-notification-row"
                key={i.id}
                onClick={() => router.push(`/transactions/${i.transaction_id}`)}
              >
                <span className="sp-tx-icon">
                  <FileText size={18} strokeWidth={1.8} />
                </span>
                <span>
                  <strong>{i.invoice_number}</strong>
                  <small className="tabular-nums">
                    {money(i.gross_amount, i.currency)} · Frais Cyenoo {money(i.safepay_fee, i.currency)}
                  </small>
                  <small>{new Date(i.issued_at).toLocaleString("fr-FR")}</small>
                </span>
              </button>
            ))}
          </section>
        )}
      </section>
    </AppShell>
  );
}
