"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type UserRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  role: string | null;
  phone_verified: boolean;
  kyc_status: string | null;
  created_at: string;
  is_active: boolean;
  is_admin: boolean;
};

type Result = {
  items: UserRow[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
};

const PAGE_SIZE = 25;

const inputStyle: React.CSSProperties = {
  width: "100%",
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 10,
  padding: "10px 12px",
  outline: "none",
  fontSize: 13,
};

const buttonStyle: React.CSSProperties = {
  background: "transparent",
  color: "#f3f4f6",
  border: "1.75px solid #f3f4f6",
  borderRadius: 10,
  padding: "10px 14px",
  fontWeight: 700,
  fontSize: 13,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
};

export default function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [kyc, setKyc] = useState("all");
  const [admin, setAdmin] = useState("all");
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Result>({
    items: [],
    total: 0,
    limit: PAGE_SIZE,
    offset: 0,
    has_more: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const currentPage = page + 1;

  async function loadUsers() {
    setLoading(true);
    setError("");
    const { data, error } = await createClient().rpc("admin_list_users", {
      p_search: search.trim() || null,
      p_limit: PAGE_SIZE,
      p_offset: page * PAGE_SIZE,
      p_status: status,
      p_kyc: kyc,
      p_admin: admin,
    });
    if (error) setError(error.message);
    else if (data) setResult(data as Result);
    setLoading(false);
  }

  useEffect(() => {
    void loadUsers();
  }, [page, status, kyc, admin]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(0);
    void loadUsers();
  }

  function reset() {
    setSearch("");
    setStatus("all");
    setKyc("all");
    setAdmin("all");
    setPage(0);
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b0d12",
        color: "#f3f4f6",
        fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1250, margin: "0 auto", padding: 28 }}>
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

        <header style={{ margin: "22px 0" }}>
          <h1 style={{ fontSize: 32, margin: "0 0 6px", letterSpacing: "-0.02em" }}>
            Utilisateurs
          </h1>
          <p style={{ color: "#9ca3af", margin: 0, fontSize: 14 }}>
            Recherche par nom, email, téléphone ou identifiant, avec filtres de statut et KYC.
          </p>
        </header>

        <section
          style={{
            background: "#12151d",
            border: "1px solid rgba(243,244,246,.12)",
            borderRadius: 14,
            padding: 20,
          }}
        >
          <form
            onSubmit={submitSearch}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: 10,
              alignItems: "end",
            }}
          >
            <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#9ca3af" }}>
              Recherche
              <input
                style={inputStyle}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nom, +228..., email ou ID"
              />
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#9ca3af" }}>
              Statut
              <select
                style={inputStyle}
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Tous</option>
                <option value="active">Actifs</option>
                <option value="blocked">Bloqués</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#9ca3af" }}>
              Vérification KYC
              <select
                style={inputStyle}
                value={kyc}
                onChange={(e) => {
                  setKyc(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Tous</option>
                <option value="pending">En attente</option>
                <option value="verified">Vérifié</option>
                <option value="rejected">Refusé</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#9ca3af" }}>
              Accès
              <select
                style={inputStyle}
                value={admin}
                onChange={(e) => {
                  setAdmin(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Tous</option>
                <option value="admin">Administrateurs</option>
                <option value="non_admin">Utilisateurs</option>
              </select>
            </label>
            <button type="submit" style={buttonStyle}>
              Rechercher
            </button>
          </form>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 12,
              background: "transparent",
              color: "#9ca3af",
              border: 0,
              cursor: "pointer",
              fontSize: 12,
              padding: 0,
            }}
          >
            Réinitialiser les filtres
          </button>
        </section>

        <section
          style={{
            marginTop: 14,
            background: "#12151d",
            border: "1px solid rgba(243,244,246,.12)",
            borderRadius: 14,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: 18,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <strong style={{ fontVariantNumeric: "tabular-nums" }}>
              {result.total} utilisateur{result.total > 1 ? "s" : ""}
            </strong>
            <span style={{ color: "#8094aa", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
              Page {currentPage} / {totalPages}
            </span>
          </div>

          {loading ? (
            <div style={{ padding: 30, color: "#8094aa" }}>Chargement…</div>
          ) : error ? (
            <div style={{ padding: 30, color: "#ff9c9c" }}>{error}</div>
          ) : result.items.length === 0 ? (
            <div style={{ padding: 30, color: "#8094aa" }}>Aucun utilisateur trouvé.</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 960 }}>
                <thead>
                  <tr>
                    {["Utilisateur", "Email", "Téléphone", "KYC", "Statut", "Accès", "Créé le", "Action"].map(
                      (h) => (
                        <th
                          key={h}
                          style={{
                            textAlign: "left",
                            padding: 14,
                            color: "#8094aa",
                            fontSize: 12,
                            borderTop: "1px solid rgba(148,163,184,.1)",
                          }}
                        >
                          {h}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((u) => (
                    <tr key={u.id}>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)" }}>
                        <b>{u.full_name || "Sans nom"}</b>
                        <div style={{ color: "#657b92", fontSize: 11, marginTop: 4 }}>{u.id}</div>
                      </td>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)", fontSize: 13 }}>
                        {u.email || "—"}
                      </td>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)", fontSize: 13 }}>
                        {u.phone || "—"}
                      </td>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)", fontSize: 13 }}>
                        {u.kyc_status || "—"}
                      </td>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)", fontSize: 13 }}>
                        {u.is_active ? "Actif" : "Bloqué"}
                      </td>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)", fontSize: 13 }}>
                        {u.is_admin ? "Admin" : "Standard"}
                      </td>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)", fontSize: 13 }}>
                        {new Date(u.created_at).toLocaleDateString("fr-FR")}
                      </td>
                      <td style={{ padding: 14, borderTop: "1px solid rgba(148,163,184,.08)" }}>
                        <a
                          href={`/admin/users/${u.id}`}
                          style={{ color: "#f3f4f6", textDecoration: "underline", fontWeight: 700, fontSize: 13 }}
                        >
                          Voir
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div
            style={{
              padding: 16,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderTop: "1px solid rgba(243,244,246,.12)",
            }}
          >
            <button
              type="button"
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              style={{ ...buttonStyle, border: "1px solid rgba(243,244,246,.22)", opacity: page === 0 ? 0.45 : 1 }}
            >
              <ChevronLeft size={16} strokeWidth={2.25} />
              Précédent
            </button>
            <span style={{ color: "#9ca3af", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
              {result.items.length
                ? `${result.offset + 1}–${result.offset + result.items.length} sur ${result.total}`
                : "0 résultat"}
            </span>
            <button
              type="button"
              disabled={!result.has_more || loading}
              onClick={() => setPage((p) => p + 1)}
              style={{ ...buttonStyle, border: "1px solid rgba(243,244,246,.22)", opacity: !result.has_more ? 0.45 : 1 }}
            >
              Suivant
              <ChevronRight size={16} strokeWidth={2.25} />
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}