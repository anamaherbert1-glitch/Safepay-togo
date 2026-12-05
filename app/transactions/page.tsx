"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";

type Transaction = {
  id: string;
  description: string;
  amount: number | string;
  buyer_total?: number | string | null;
  commission: number | string;
  currency: string;
  status: string;
  seller_phone: string;
  recipient_operator?: string | null;
  created_at: string;
};

type FilterKey = "all" | "active" | "completed" | "disputed";

const labels: Record<string, string> = {
  pending: "En attente",
  funded: "Sécurisée",
  delivered: "Confirmée",
  completed: "Terminée",
  disputed: "Litige",
  cancelled: "Annulée",
};

const filterTabs: { key: FilterKey; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "active", label: "Sécurisées" },
  { key: "completed", label: "Terminées" },
  { key: "disputed", label: "Litiges" },
];

function statusClass(status: string) {
  return `sp-status sp-status-${status}`;
}

function txTone(status: string) {
  if (status === "completed" || status === "delivered") return "green";
  if (status === "pending") return "amber";
  if (status === "disputed") return "rose";
  if (status === "cancelled") return "muted";
  return "";
}

function TxIcon({ status }: { status: string }) {
  if (status === "completed" || status === "delivered") {
    return <CheckCircle2 size={20} strokeWidth={2.3} />;
  }
  if (status === "pending") {
    return <Clock size={20} strokeWidth={2.3} />;
  }
  if (status === "disputed") {
    return <AlertTriangle size={20} strokeWidth={2.3} />;
  }
  if (status === "funded") {
    return <ShieldCheck size={20} strokeWidth={2.3} />;
  }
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
            "id,description,amount,buyer_total,commission,currency,status,seller_phone,recipient_operator,created_at"
          )
          .order("created_at", { ascending: false });
        if (queryError) throw queryError;
        if (active) setTransactions((data ?? []) as Transaction[]);
      } catch (err) {
        if (active)
          setError(err instanceof Error ? err.message : "Impossible de charger les transactions.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter === "active" && tx.status !== "funded" && tx.status !== "pending") return false;
      if (filter === "completed" && tx.status !== "completed" && tx.status !== "delivered")
        return false;
      if (filter === "disputed" && tx.status !== "disputed" && tx.status !== "cancelled")
        return false;
      if (!q) return true;
      return (
        tx.description.toLowerCase().includes(q) ||
        tx.seller_phone.toLowerCase().includes(q) ||
        (tx.recipient_operator || "").toLowerCase().includes(q) ||
        (labels[tx.status] || tx.status).toLowerCase().includes(q)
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
            placeholder="Rechercher une transaction…"
            aria-label="Rechercher une transaction"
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
            <strong>{query ? "Aucun résultat" : "Aucune transaction"}</strong>
            <span>
              {query
                ? "Essayez un autre mot-clé ou réinitialisez le filtre."
                : "Vos transferts protégés apparaîtront ici."}
            </span>
            {!query && (
              <button
                type="button"
                className="safepay-primary"
                onClick={() => router.push("/transactions/new")}
              >
                <Plus size={18} strokeWidth={2.4} />
                <span>Envoyer</span>
              </button>
            )}
          </section>
        )}

        {!loading && !error && filtered.length > 0 && (
          <section className="sp-transaction-list">
            {filtered.map((tx) => (
              <button
                type="button"
                className="sp-transaction-row"
                key={tx.id}
                onClick={() => router.push(`/transactions/${tx.id}`)}
              >
                <span className={`sp-tx-icon${txTone(tx.status) ? ` ${txTone(tx.status)}` : ""}`}>
                  <TxIcon status={tx.status} />
                </span>
                <span className="sp-tx-main">
                  <strong>{tx.description}</strong>
                  <small>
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
                  <small className={statusClass(tx.status)}>{labels[tx.status] ?? tx.status}</small>
                </span>
              </button>
            ))}
          </section>
        )}
      </section>
    </AppShell>
  );
}
