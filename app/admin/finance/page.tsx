"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const money = (v: unknown) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
    maximumFractionDigits: 0,
  }).format(Number(v ?? 0));

const date = (v: unknown) =>
  v
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(String(v))
      )
    : "—";

type Item = Record<string, unknown>;

export default function AdminFinancePage() {
  const [tab, setTab] = useState("fees");
  const [rows, setRows] = useState<Item[]>([]);
  const [providers, setProviders] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    const s = createClient();
    const gate = await s.rpc("is_admin");
    if (gate.error || !gate.data) {
      setError("Accès administrateur requis.");
      setLoading(false);
      return;
    }
    let result: { data?: unknown; error?: { message: string } | null } | undefined;
    if (tab === "fees") result = await s.rpc("admin_list_platform_fees", { p_limit: 100, p_offset: 0 });
    if (tab === "revenue") result = await s.rpc("admin_list_revenue_ledger", { p_limit: 100, p_offset: 0 });
    if (tab === "payouts") result = await s.rpc("admin_list_revenue_withdrawals", { p_limit: 100, p_offset: 0 });
    if (tab === "providers") result = await s.rpc("admin_list_payment_providers");

    if (result?.error) setError(result.error.message);
    else if (tab === "providers") setProviders(Array.isArray(result?.data) ? (result.data as Item[]) : []);
    else {
      const dataObj = result?.data as { items?: Item[] } | undefined;
      setRows(Array.isArray(dataObj?.items) ? dataObj.items : []);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [tab]);

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b0d12",
        color: "#f3f4f6",
        fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
        padding: 28,
        maxWidth: 1500,
        margin: "auto",
      }}
    >
      <a
        href="/admin"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 7,
          color: "#f3f4f6",
          textDecoration: "none",
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        <ArrowLeft size={17} strokeWidth={2.25} />
        Retour au tableau de bord
      </a>

      <header style={{ margin: "22px 0 20px" }}>
        <h1 style={{ fontSize: 32, margin: "0 0 6px", letterSpacing: "-0.02em" }}>
          Finance &amp; opérations
        </h1>
        <p style={{ color: "#9ca3af", margin: 0, fontSize: 14 }}>
          Commissions, revenus Cyenoo, retraits plateforme et prestataires de paiement.
        </p>
      </header>

      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {[
          ["fees", "Frais plateforme"],
          ["revenue", "Grand livre revenus"],
          ["payouts", "Retraits Cyenoo"],
          ["providers", "Prestataires"],
        ].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              border: tab === k ? "1.75px solid #f3f4f6" : "1px solid rgba(243,244,246,.2)",
              background: "transparent",
              color: tab === k ? "#f3f4f6" : "#9ca3af",
              fontWeight: 600,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            {l}
          </button>
        ))}
      </nav>

      {error && (
        <div
          style={{
            padding: 14,
            borderRadius: 10,
            background: "#321722",
            border: "1px solid #6b3040",
            color: "#ffb5c1",
            marginBottom: 15,
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 60, textAlign: "center", color: "#7e96aa" }}>
          Chargement en cours…
        </div>
      ) : tab === "providers" ? (
        <ProviderTable rows={providers} />
      ) : (
        <FinanceTable tab={tab} rows={rows} />
      )}
    </main>
  );
}

function FinanceTable({ tab, rows }: { tab: string; rows: Item[] }) {
  const cols =
    tab === "fees"
      ? ["amount", "currency", "reason", "transaction_id", "withdrawal_id", "created_at"]
      : tab === "revenue"
      ? ["source_type", "amount", "currency", "status", "source_reference", "available_at", "created_at"]
      : ["amount", "currency", "provider", "destination_phone", "provider_reference", "status", "created_at", "completed_at"];

  return (
    <section
      style={{
        overflowX: "auto",
        border: "1px solid rgba(243,244,246,.12)",
        borderRadius: 14,
        background: "#12151d",
      }}
    >
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
        <thead>
          <tr>
            {cols.map((c) => (
              <th
                key={c}
                style={{
                  padding: 14,
                  textAlign: "left",
                  fontSize: 11,
                  color: "#9ca3af",
                  textTransform: "uppercase",
                  borderBottom: "1px solid rgba(243,244,246,.12)",
                }}
              >
                {c.replaceAll("_", " ")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={String(r.id ?? i)}>
              {cols.map((c) => (
                <td
                  key={c}
                  style={{
                    padding: 14,
                    fontSize: 13,
                    borderBottom: "1px solid rgba(243,244,246,.08)",
                    fontVariantNumeric: /amount|fee/.test(c) ? "tabular-nums" : undefined,
                  }}
                >
                  {/amount|fee/.test(c)
                    ? money(r[c])
                    : /created|updated|available|completed/.test(c)
                    ? date(r[c])
                    : String(r[c] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={cols.length} style={{ padding: 55, textAlign: "center", color: "#9ca3af" }}>
                Aucune donnée disponible.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

function ProviderTable({ rows }: { rows: Item[] }) {
  return (
    <section style={{ display: "grid", gap: 12 }}>
      {rows.map((p) => {
        const methods = Array.isArray(p.methods) ? (p.methods as Item[]) : [];
        return (
          <article
            key={String(p.id)}
            style={{
              padding: 18,
              border: "1px solid rgba(243,244,246,.12)",
              borderRadius: 14,
              background: "#12151d",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 15 }}>
              <div>
                <strong>{String(p.name)}</strong>
                <div style={{ color: "#9ca3af", fontSize: 12, marginTop: 5 }}>{String(p.code)}</div>
              </div>
              <span style={{ color: p.active ? "#f3f4f6" : "#9ca3af", fontWeight: 700, fontSize: 12 }}>
                {p.active ? "ACTIF" : "INACTIF"}
              </span>
            </div>
            <div
              style={{
                marginTop: 14,
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 8,
              }}
            >
              {methods.map((m) => (
                <div key={String(m.id)} style={{ padding: 12, background: "#0b0d12", border: "1px solid rgba(243,244,246,.1)", borderRadius: 10 }}>
                  <b style={{ fontSize: 12 }}>{String(m.name)}</b>
                  <small style={{ display: "block", color: "#9ca3af", marginTop: 4 }}>
                    {String(m.code)} · {String(m.currency)}
                  </small>
                  <small style={{ display: "block", color: "#9ca3af", marginTop: 3 }}>
                    Collecte : {m.collection_enabled ? "ON" : "OFF"} · Décaissement :{" "}
                    {m.payout_enabled ? "ON" : "OFF"}
                  </small>
                </div>
              ))}
            </div>
          </article>
        );
      })}
      {!rows.length && (
        <div style={{ padding: 55, textAlign: "center", color: "#70879c" }}>
          Aucun prestataire configuré.
        </div>
      )}
    </section>
  );
}
