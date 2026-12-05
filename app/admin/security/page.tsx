"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const checks = [
  ["all_sensitive_tables_rls", "RLS des tables financières et sensibles"],
  ["admin_rpc_anon_locked", "Fonctions admin protégées hors session"],
  ["service_role_exposed_to_client", "Clé de service absente du client"],
] as const;

const shell: React.CSSProperties = {
  minHeight: "100vh",
  background: "#0b0d12",
  color: "#f3f4f6",
  fontFamily: "var(--font-sans), Inter, ui-sans-serif, system-ui, sans-serif",
  padding: "28px 22px 54px",
};

const panel: React.CSSProperties = {
  background: "#12151d",
  border: "1px solid rgba(243,244,246,.12)",
  borderRadius: 14,
  padding: 22,
};

type SecurityStatus = {
  all_sensitive_tables_rls?: boolean;
  admin_rpc_anon_locked?: boolean;
  service_role_exposed_to_client?: boolean;
  admin_rpc_security_definer_count?: number;
  admin_rpc_anon_execute_count?: number;
  admin_rpc_authenticated_execute_count?: number;
  sensitive_tables_rls?: Record<string, boolean>;
  note?: string;
};

export default function AdminSecurityPage() {
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) {
      setError("Session administrateur requise.");
      setLoading(false);
      return;
    }
    const { data: admin, error: adminError } = await supabase.rpc("is_admin");
    if (adminError || admin !== true) {
      setError("Accès administrateur requis.");
      setLoading(false);
      return;
    }
    const { data, error: rpcError } = await supabase.rpc("admin_security_status");
    if (rpcError) setError(rpcError.message);
    else setStatus(data as SecurityStatus);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <main style={shell}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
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

        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "end",
            gap: 18,
            flexWrap: "wrap",
            margin: "22px 0 20px",
          }}
        >
          <div>
            <h1 style={{ margin: "0 0 6px", fontSize: 32, letterSpacing: "-0.02em" }}>
              Sécurité de la plateforme
            </h1>
            <p style={{ margin: 0, color: "#9ca3af", maxWidth: 680, fontSize: 14 }}>
              Contrôles d&apos;accès et isolation des données Cyenoo.
            </p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              border: "1.75px solid #f3f4f6",
              borderRadius: 10,
              padding: "10px 15px",
              background: "transparent",
              color: "#f3f4f6",
              fontWeight: 700,
              fontSize: 13,
              cursor: loading ? "wait" : "pointer",
              opacity: loading ? 0.65 : 1,
            }}
          >
            <RefreshCw size={16} strokeWidth={2.25} />
            {loading ? "Vérification…" : "Actualiser"}
          </button>
        </header>

        {error && (
          <div
            style={{
              ...panel,
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: "rgba(255,80,100,.08)",
              borderColor: "rgba(255,102,120,.25)",
              color: "#ffabb5",
              marginBottom: 16,
            }}
          >
            <AlertTriangle size={18} strokeWidth={2} />
            <span>{error}</span>
          </div>
        )}

        {loading && !error && (
          <div style={{ ...panel, color: "#9ca3af" }}>
            Analyse des contrôles de sécurité en cours…
          </div>
        )}

        {status && (
          <>
            <section
              className="security-grid"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 14,
                marginBottom: 16,
              }}
            >
              {checks.map(([key, label]) => {
                const value =
                  key === "service_role_exposed_to_client"
                    ? status[key] === false
                    : status[key] === true;
                return (
                  <article
                    key={key}
                    style={{ ...panel, padding: 18, position: "relative", overflow: "hidden" }}
                  >
                    <div style={{ marginBottom: 12, color: value ? "#f3f4f6" : "#fca5a5" }}>
                      {value ? <CheckCircle2 size={22} strokeWidth={2.2} /> : <XCircle size={22} strokeWidth={2.2} />}
                    </div>
                    <strong style={{ display: "block", lineHeight: 1.35, fontSize: 15 }}>{label}</strong>
                    <span
                      style={{
                        display: "inline-block",
                        marginTop: 8,
                        color: value ? "#d1d5db" : "#fca5a5",
                        fontSize: 11,
                        fontWeight: 700,
                        letterSpacing: ".06em",
                      }}
                    >
                      {value ? "VÉRIFIÉ" : "À CORRIGER"}
                    </span>
                  </article>
                );
              })}
            </section>

            <section style={{ ...panel, marginBottom: 14 }}>
              <h2 style={{ margin: "0 0 16px", fontSize: 18 }}>
                Surface des fonctions administratives
              </h2>
              <div
                className="security-grid"
                style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}
              >
                {[
                  ["SECURITY DEFINER admin", status.admin_rpc_security_definer_count],
                  ["Exécutables hors session", status.admin_rpc_anon_execute_count],
                  ["Exécutables authentifiés", status.admin_rpc_authenticated_execute_count],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    style={{
                      padding: 16,
                      borderRadius: 12,
                      background: "#0b0d12",
                      border: "1px solid rgba(243,244,246,.12)",
                    }}
                  >
                    <div style={{ color: "#9ca3af", fontSize: 12 }}>{label}</div>
                    <strong
                      style={{
                        display: "block",
                        marginTop: 7,
                        fontSize: 24,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {String(value ?? 0)}
                    </strong>
                  </div>
                ))}
              </div>
              <p style={{ margin: "14px 0 0", color: "#9ca3af", fontSize: 12 }}>
                Les fonctions accessibles aux utilisateurs authentifiés contrôlent le rôle administrateur côté serveur.
              </p>
            </section>

            <section style={panel}>
              <h2 style={{ margin: "0 0 16px", fontSize: 18 }}>Tables sensibles — RLS</h2>
              <div
                className="security-grid"
                style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 9 }}
              >
                {Object.entries(status.sensitive_tables_rls || {}).map(([table, enabled]) => (
                  <div
                    key={table}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "11px 13px",
                      borderRadius: 10,
                      background: "#0b0d12",
                      border: `1px solid ${enabled ? "rgba(243,244,246,.14)" : "rgba(252,165,165,.3)"}`,
                      color: enabled ? "#f3f4f6" : "#fca5a5",
                      fontSize: 12,
                    }}
                  >
                    {enabled ? <CheckCircle2 size={15} strokeWidth={2.2} /> : <XCircle size={15} strokeWidth={2.2} />}
                    <span>{table}</span>
                  </div>
                ))}
              </div>
              {status.note && (
                <p style={{ margin: "16px 0 0", color: "#9ca3af", fontSize: 12 }}>{status.note}</p>
              )}
            </section>
          </>
        )}
      </div>
      <style>{`@media(max-width:800px){.security-grid{grid-template-columns:1fr!important}}@media(max-width:600px){main{padding:18px 12px 36px!important}h1{font-size:26px!important}}`}</style>
    </main>
  );
}
