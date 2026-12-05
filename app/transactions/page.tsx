"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Plus,
  Search,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";

type Transaction = {
  id: string;
  commande_id?: string;
  description: string;
  amount: number | string;
  buyer_total?: number | string | null;
  commission: number | string;
  currency: string;
  status: string;
  escrow_statut?: string;
  seller_phone: string;
  recipient_operator?: string | null;
  created_at: string;
};

type FilterKey = "all" | "bloque" | "expedie" | "disputed" | "libere";

const labels: Record<string, string> = {
  BLOQUE: "Payé & Bloqué",
  EXPEDIE: "Expédié",
  LIBERE: "Libéré",
  LITIGE: "Litige",
  REMBOURSE: "Remboursé",
  pending: "En attente",
  funded: "Payé & Bloqué",
  delivered: "Expédié",
  completed: "Libéré",
  disputed: "Litige",
  cancelled: "Remboursé",
};

const filterTabs: { key: FilterKey; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "bloque", label: "Bloquées" },
  { key: "expedie", label: "Expédiées" },
  { key: "disputed", label: "Litiges" },
  { key: "libere", label: "Libérées" },
];

function effectiveEscrow(tx: Transaction) {
  if (tx.escrow_statut) return tx.escrow_statut;
  if (tx.status === "delivered") return "EXPEDIE";
  if (tx.status === "completed") return "LIBERE";
  if (tx.status === "disputed") return "LITIGE";
  if (tx.status === "cancelled") return "REMBOURSE";
  return "BLOQUE";
}

function statusClass(status: string) {
  return `sp-status sp-status-${status}`;
}

function txTone(escrow: string) {
  if (escrow === "LIBERE") return "green";
  if (escrow === "EXPEDIE") return "amber";
  if (escrow === "LITIGE") return "rose";
  if (escrow === "REMBOURSE") return "muted";
  return "";
}

function TxIcon({ escrow }: { escrow: string }) {
  if (escrow === "LIBERE") return <CheckCircle2 size={20} strokeWidth={2.3} />;
  if (escrow === "EXPEDIE") return <Truck size={20} strokeWidth={2.3} />;
  if (escrow === "LITIGE") return <AlertTriangle size={20} strokeWidth={2.3} />;
  if (escrow === "BLOQUE") return <ShieldCheck size={20} strokeWidth={2.3} />;
  return <ArrowLeftRight size={20} strokeWidth={2.3} />;
}

const formatMoney = (value: number | string) =>
  `${Math.round(Number(value || 0)).toLocaleString("fr-FR")} FCFA`;

export default function TransactionsPage() {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const { data, error: queryError } = await supabase
          .from("transactions")
          .select(
            "id,commande_id,description,amount,buyer_total,commission,currency,status,escrow_statut,seller_phone,recipient_operator,created_at"
          )
          .order("created_at", { ascending: false });
        if (queryError) throw queryError;
        if (active) setTransactions((data ?? []) as Transaction[]);
      } catch (err) {
        if (active)
          setError(err instanceof Error ? err.message : "Impossible de charger les commandes.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      const esc = effectiveEscrow(tx);
      if (filter === "bloque" && esc !== "BLOQUE") return false;
      if (filter === "expedie" && esc !== "EXPEDIE") return false;
      if (filter === "disputed" && esc !== "LITIGE" && esc !== "REMBOURSE") return false;
      if (filter === "libere" && esc !== "LIBERE") return false;
      if (!q) return true;
      return (
        tx.description.toLowerCase().includes(q) ||
        (tx.commande_id || "").toLowerCase().includes(q) ||
        tx.seller_phone.toLowerCase().includes(q) ||
        (tx.recipient_operator || "").toLowerCase().includes(q) ||
        (labels[esc] || esc).toLowerCase().includes(q)
      );
    });
  }, [transactions, query, filter]);

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <h1 className="sp-title" style={{ marginBottom: 0 }}>
            Transactions
          </h1>
          <button
            type="button"
            className="safepay-primary sp-small-button"
            onClick={() => router.push("/transactions/new")}
          >
            <Plus size={17} strokeWidth={2.5} />
            <span>Nouvelle</span>
          </button>
        </div>

        <div className="sp-search-bar">
          <span className="sp-search-icon-badge" aria-hidden="true">
            <Search size={17} strokeWidth={2.5} />
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher commande, vendeur…"
            aria-label="Rechercher une commande"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Effacer la recherche"
              style={{
                border: 0,
                background: "transparent",
                color: "var(--sp-muted)",
                width: 30,
                height: 30,
                display: "grid",
                placeItems: "center",
              }}
            >
              <X size={16} strokeWidth={2.4} />
            </button>
          )}
        </div>

        <div className="sp-filter-row" role="tablist" aria-label="Filtrer par statut">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              className={`sp-filter-tab${filter === tab.key ? " active" : ""}`}
              onClick={() => setFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading && (
          <div style={{ padding: "20px 4px", textAlign: "center" }}>
            <p className="sp-muted">Chargement…</p>
          </div>
        )}

        {error && (
          <p className="sp-form-error" role="alert">
            {error}
          </p>
        )}

        {!loading && !error && filtered.length === 0 && (
          <section className="sp-section-card sp-empty-list">
            <div className="sp-empty-icon">
              <ArrowLeftRight size={22} strokeWidth={2} />
            </div>
            <strong>{query ? "Aucun résultat" : "Aucune commande escrow"}</strong>
            <span>
              {query
                ? "Essayez un autre mot-clé ou réinitialisez le filtre."
                : "Rechargez votre portefeuille puis passez une commande protégée."}
            </span>
            {!query && (
              <button
                type="button"
                className="safepay-primary"
                onClick={() => router.push("/transactions/new")}
              >
                <Plus size={18} strokeWidth={2.4} />
                <span>Commander</span>
              </button>
            )}
          </section>
        )}

        {!loading && !error && filtered.length > 0 && (
          <section className="sp-transaction-list">
            {filtered.map((tx) => {
              const esc = effectiveEscrow(tx);
              const tone = txTone(esc);
              return (
                <button
                  type="button"
                  className="sp-transaction-row"
                  key={tx.id}
                  onClick={() => router.push(`/transactions/${tx.id}`)}
                >
                  <span className={`sp-tx-icon${tone ? ` ${tone}` : ""}`}>
                    <TxIcon escrow={esc} />
                  </span>
                  <span className="sp-tx-main">
                    <strong>{tx.description}</strong>
                    <small>
                      {tx.commande_id ? `${tx.commande_id} · ` : ""}
                      {tx.seller_phone} ·{" "}
                      {new Date(tx.created_at).toLocaleDateString("fr-FR", {
                        day: "2-digit",
                        month: "short",
                      })}
                    </small>
                  </span>
                  <span className="sp-tx-side">
                    <strong className="tabular-nums sp-total">
                      {formatMoney(tx.buyer_total ?? tx.amount)}
                    </strong>
                    <small className={statusClass(tx.status)}>{labels[esc] ?? esc}</small>
                  </span>
                </button>
              );
            })}
          </section>
        )}
      </section>
    </AppShell>
  );
}
