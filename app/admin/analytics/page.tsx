"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const money = (v: number) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
    maximumFractionDigits: 0,
  }).format(v || 0);

const fmt = (v: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" }).format(
    new Date(`${v}T00:00:00`)
  );

type Point = {
  date: string;
  transaction_volume?: number;
  revenue?: number;
  deposits?: number;
  withdrawals?: number;
  new_users?: number;
};

export default function AdminAnalytics() {
  const [points, setPoints] = useState<Point[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [metric, setMetric] = useState<
    "transaction_volume" | "revenue" | "deposits" | "withdrawals" | "new_users"
  >("transaction_volume");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    const end = to ? new Date(`${to}T23:59:59`) : new Date();
    const start = from
      ? new Date(`${from}T00:00:00`)
      : new Date(end.getTime() - 29 * 86400000);
    const days = Math.max(
      1,
      Math.min(365, Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1)
    );
    const s = createClient();
    const gate = await s.rpc("is_admin");
    if (gate.error || !gate.data) {
      setError("Accès administrateur requis.");
      setLoading(false);
      return;
    }
    const r = await s.rpc("admin_analytics_timeseries", { p_days: days });
    if (r.error) setError(r.error.message);
    else {
      const data = Array.isArray(r.data) ? r.data : [];
      const first =
        from ||
        new Date(end.getTime() - (days - 1) * 86400000).toISOString().slice(0, 10);
      setPoints(
        data.filter(
          (p: Point) => p.date >= first && p.date <= end.toISOString().slice(0, 10)
        )
      );
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  const totals = useMemo(
    () =>
      points.reduce(
        (a, p) => ({
          volume: a.volume + Number(p.transaction_volume || 0),
          revenue: a.revenue + Number(p.revenue || 0),
          deposits: a.deposits + Number(p.deposits || 0),
          withdrawals: a.withdrawals + Number(p.withdrawals || 0),
          users: a.users + Number(p.new_users || 0),
        }),
        { volume: 0, revenue: 0, deposits: 0, withdrawals: 0, users: 0 }
      ),
    [points]
  );

  const max = Math.max(1, ...points.map((p) => Number(p[metric] || 0)));
  const title =
    metric === "transaction_volume"
      ? "Volume transactionnel"
      : metric === "revenue"
      ? "Revenus plateforme"
      : metric === "deposits"
      ? "Dépôts"
      : metric === "withdrawals"
      ? "Retraits"
      : "Nouveaux utilisateurs";

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b0d12",
        color: "#f3f4f6",
        padding: 28,
        fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>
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

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 20,
            alignItems: "end",
            marginTop: 22,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h1 style={{ fontSize: 32, margin: "0 0 6px", letterSpacing: "-0.02em" }}>
              Trafic &amp; revenus
            </h1>
            <p style={{ color: "#9ca3af", margin: 0, fontSize: 14 }}>
              Évolution des volumes, dépôts, retraits et inscriptions Cyenoo.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
            <label style={label}>
              Du
              <input
                style={input}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label style={label}>
              Au
              <input
                style={input}
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <button onClick={load} style={button}>
              Appliquer
            </button>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 12,
            margin: "24px 0",
          }}
        >
          {[
            ["Volume", money(totals.volume)],
            ["Revenus", money(totals.revenue)],
            ["Dépôts", money(totals.deposits)],
            ["Retraits", money(totals.withdrawals)],
            ["Nouveaux utilisateurs", totals.users.toLocaleString("fr-FR")],
          ].map(([k, v]) => (
            <div key={k} style={card}>
              <small style={{ color: "#9ca3af", fontSize: 12 }}>{k}</small>
              <strong
                style={{
                  display: "block",
                  fontSize: 22,
                  marginTop: 10,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {v}
              </strong>
            </div>
          ))}
        </div>

        <section style={panel}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              padding: 20,
              borderBottom: "1px solid rgba(243,244,246,.12)",
              flexWrap: "wrap",
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
            </div>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as typeof metric)}
              style={input}
            >
              <option value="transaction_volume">Volume</option>
              <option value="revenue">Revenus</option>
              <option value="deposits">Dépôts</option>
              <option value="withdrawals">Retraits</option>
              <option value="new_users">Nouveaux utilisateurs</option>
            </select>
          </div>
          <div
            style={{
              height: 360,
              padding: "28px 20px 20px",
              display: "flex",
              alignItems: "end",
              gap: 5,
              overflowX: "auto",
            }}
          >
            {loading ? (
              <p>Chargement…</p>
            ) : error ? (
              <p style={{ color: "#ff9da8" }}>{error}</p>
            ) : (
              points.map((p) => {
                const n = Number(p[metric] || 0);
                return (
                  <div
                    key={p.date}
                    title={`${fmt(p.date)} — ${metric === "new_users" ? n : money(n)}`}
                    style={{
                      minWidth: 18,
                      flex: 1,
                      maxWidth: 34,
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "end",
                      alignItems: "center",
                      gap: 7,
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: `${Math.max(3, (n / max) * 100)}%`,
                        background: "rgba(243,244,246,.82)",
                        borderRadius: "5px 5px 2px 2px",
                      }}
                    />
                    <small style={{ color: "#9ca3af", fontSize: 10, whiteSpace: "nowrap" }}>
                      {fmt(p.date)}
                    </small>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

const label: React.CSSProperties = {
  display: "grid",
  gap: 5,
  color: "#9ca3af",
  fontSize: 11,
  fontWeight: 600,
};
const input: React.CSSProperties = {
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 9,
  padding: "9px 10px",
  outline: "none",
  fontSize: 13,
};
const button: React.CSSProperties = {
  background: "transparent",
  color: "#f3f4f6",
  border: "1.75px solid #f3f4f6",
  borderRadius: 9,
  padding: "10px 15px",
  fontWeight: 700,
  fontSize: 13,
  cursor: "pointer",
};
const card: React.CSSProperties = {
  background: "#12151d",
  border: "1px solid rgba(243,244,246,.12)",
  borderRadius: 14,
  padding: 18,
};
const panel: React.CSSProperties = {
  background: "#12151d",
  border: "1px solid rgba(243,244,246,.12)",
  borderRadius: 14,
  overflow: "hidden",
};
