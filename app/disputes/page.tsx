"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { createClient } from "@/lib/supabase/client";
import { isSafeImageUrl } from "@/lib/qrEscrow";

type Dispute = {
  id: string;
  transaction_id: string;
  commande_id?: string;
  category?: string;
  reason: string;
  description?: string;
  evidence_url?: string | null;
  status: string;
  resolution: string | null;
  created_at: string;
};

const labels: Record<string, string> = {
  open: "Ouvert (fonds bloqués)",
  resolved_buyer: "Remboursé au portefeuille",
  resolved_seller: "Transféré au vendeur",
  under_review: "En examen",
};

export default function DisputesPage() {
  const router = useRouter();
  const [items, setItems] = useState<Dispute[]>([]);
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
        .from("disputes")
        .select("id,transaction_id,commande_id,category,reason,description,evidence_url,status,resolution,created_at")
        .eq("opened_by", user.id)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (e) setError(e.message);
      else setItems((data ?? []) as Dispute[]);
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
            <h1 className="sp-title">Litiges</h1>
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
              <ShieldAlert size={22} strokeWidth={1.8} />
            </div>
            <strong>Aucun litige</strong>
            <span>Les dossiers ouverts sur vos commandes apparaîtront ici.</span>
          </section>
        ) : (
          <section className="sp-notification-list">
            {items.map((d) => (
              <button
                type="button"
                className="sp-notification-row"
                key={d.id}
                onClick={() => router.push(`/transactions/${d.transaction_id}`)}
              >
                <span className="sp-tx-icon rose">
                  {d.evidence_url && isSafeImageUrl(d.evidence_url) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={d.evidence_url}
                      alt=""
                      style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 14 }}
                    />
                  ) : (
                    <ShieldAlert size={18} strokeWidth={1.9} />
                  )}
                </span>
                <span>
                  <strong>
                    {d.commande_id ? `${d.commande_id} · ` : ""}
                    {d.category || d.reason}
                  </strong>
                  <small>{labels[d.status] ?? d.status}</small>
                  {d.description && <small>{d.description}</small>}
                  <small>{new Date(d.created_at).toLocaleString("fr-FR")}</small>
                </span>
              </button>
            ))}
          </section>
        )}
      </section>
    </AppShell>
  );
}
