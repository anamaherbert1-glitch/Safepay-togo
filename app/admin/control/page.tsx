"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, Plus, Settings, ShieldCheck, UserCog, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type SeriesItem = { date?: string; revenue?: number; platform_revenue?: number; fees?: number };
type AdminItem = { user_id?: string; name?: string; phone?: string; role?: string };
type SettingItem = { key: string; value: unknown };

const fieldStyle: React.CSSProperties = {
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 10,
  padding: "9px 12px",
  fontSize: 13,
  outline: "none",
};

const cardStyle: React.CSSProperties = {
  background: "#12151d",
  border: "1px solid rgba(243,244,246,.12)",
  borderRadius: 14,
  padding: 22,
};

export default function AdminControlCenter() {
  const [theme, setTheme] = useState("system");
  const [language, setLanguage] = useState("fr");
  const [currency, setCurrency] = useState("XOF");
  const [days, setDays] = useState(30);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [series, setSeries] = useState<SeriesItem[]>([]);
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [settings, setSettings] = useState<SettingItem[]>([]);
  const [message, setMessage] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState("admin");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = localStorage.getItem("safepay-admin-theme") || "system";
    const l = localStorage.getItem("safepay-admin-language") || "fr";
    const c = localStorage.getItem("safepay-admin-currency") || "XOF";
    setTheme(t);
    setLanguage(l);
    setCurrency(c);
    document.documentElement.dataset.theme = t;
  }, []);

  const pref = (key: string, value: string) => {
    localStorage.setItem(key, value);
    if (key.includes("theme")) {
      setTheme(value);
      document.documentElement.dataset.theme = value;
    }
    if (key.includes("language")) setLanguage(value);
    if (key.includes("currency")) setCurrency(value);
  };

  async function load() {
    const s = createClient();
    const p: Record<string, unknown> = { p_days: days };
    if (start) p.p_start_date = start;
    if (end) p.p_end_date = end;
    const [a, b, c] = await Promise.all([
      s.rpc("admin_analytics_timeseries", p),
      s.rpc("admin_list_admin_users"),
      s.rpc("get_public_settings"),
    ]);
    if (!a.error) setSeries(Array.isArray(a.data) ? a.data : []);
    if (!b.error) setAdmins(Array.isArray(b.data) ? b.data : []);
    if (!c.error && c.data) {
      setSettings(Object.entries(c.data).map(([key, value]) => ({ key, value })));
    }
  }

  useEffect(() => {
    void load();
  }, [days, start, end]);

  const values = series.map((x) => Number(x.revenue ?? x.platform_revenue ?? x.fees ?? 0));
  const max = Math.max(1, ...values);
  const revenue = values.reduce((a, b) => a + b, 0);

  async function handleAddAdmin(e: React.FormEvent) {
    e.preventDefault();
    const phone = newPhone.trim();
    if (!phone) {
      setMessage("Veuillez saisir un numéro de téléphone.");
      return;
    }
    setBusy(true);
    setMessage("");
    const r = await createClient().rpc("admin_manage_admin_users", {
      p_action: "add",
      p_phone: phone,
      p_role: newRole,
      p_reason: "Ajout depuis le centre administrateur",
    });
    setBusy(false);
    if (r.error) {
      setMessage(r.error.message);
      return;
    }
    setMessage("Administrateur ajouté avec succès.");
    setNewPhone("");
    setShowAddForm(false);
    void load();
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b0d12",
        color: "#f3f4f6",
        padding: 24,
        fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1400, margin: "auto" }}>
        <div style={{ marginBottom: 18 }}>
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
        </div>

        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 16,
            alignItems: "center",
            marginBottom: 24,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: 22, letterSpacing: "-0.02em" }}>
              Cyenoo <span style={{ color: "#9ca3af", fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", marginLeft: 8 }}>Centre de contrôle</span>
            </div>
            <p style={{ color: "#9ca3af", margin: "6px 0 0", fontSize: 14 }}>
              Analytique, préférences et accès administrateurs.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select style={fieldStyle} value={theme} onChange={(e) => pref("safepay-admin-theme", e.target.value)}>
              <option value="system">Système</option>
              <option value="light">Clair</option>
              <option value="dark">Sombre</option>
            </select>
            <select style={fieldStyle} value={language} onChange={(e) => pref("safepay-admin-language", e.target.value)}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
            <select style={fieldStyle} value={currency} onChange={(e) => pref("safepay-admin-currency", e.target.value)}>
              <option value="XOF">XOF</option>
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </header>

        <section style={{ ...cardStyle, marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <BarChart3 size={20} color="#f3f4f6" strokeWidth={2.2} />
              <h2 style={{ margin: 0, fontSize: 18 }}>Trafic &amp; revenus</h2>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input style={fieldStyle} type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              <input style={fieldStyle} type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
              <select style={fieldStyle} value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={7}>7 jours</option>
                <option value={30}>30 jours</option>
                <option value={90}>90 jours</option>
                <option value={365}>1 an</option>
              </select>
            </div>
          </div>

          <div style={{ fontSize: 28, fontWeight: 800, margin: "18px 0", fontVariantNumeric: "tabular-nums" }}>
            {new Intl.NumberFormat("fr-FR").format(revenue)} {currency}{" "}
            <small style={{ fontSize: 13, color: "#9ca3af", fontWeight: 500 }}>revenus plateforme</small>
          </div>

          <div
            style={{
              height: 220,
              display: "flex",
              alignItems: "end",
              gap: 4,
              borderBottom: "1px solid rgba(243,244,246,.14)",
              padding: "10px 4px",
            }}
          >
            {values.map((v, i) => (
              <div
                key={i}
                title={`${series[i]?.date ?? i + 1}: ${v.toLocaleString("fr-FR")} ${currency}`}
                style={{
                  flex: 1,
                  maxWidth: 22,
                  height: `${Math.max(4, (v / max) * 100)}%`,
                  background: "rgba(243,244,246,.82)",
                  borderRadius: "6px 6px 0 0",
                }}
              />
            ))}
          </div>
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20 }}>
          <article style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14 }}>
              <Settings size={18} color="#f3f4f6" strokeWidth={2.2} />
              <h2 style={{ margin: 0, fontSize: 17 }}>Préférences</h2>
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#9ca3af" }}>
                Thème
                <select style={fieldStyle} value={theme} onChange={(e) => pref("safepay-admin-theme", e.target.value)}>
                  <option value="system">Système</option>
                  <option value="light">Clair</option>
                  <option value="dark">Sombre</option>
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#9ca3af" }}>
                Langue
                <select style={fieldStyle} value={language} onChange={(e) => pref("safepay-admin-language", e.target.value)}>
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12, color: "#9ca3af" }}>
                Devise
                <select style={fieldStyle} value={currency} onChange={(e) => pref("safepay-admin-currency", e.target.value)}>
                  <option value="XOF">XOF</option>
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                </select>
              </label>
            </div>
          </article>

          <article style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                <UserCog size={18} color="#f3f4f6" strokeWidth={2.2} />
                <h2 style={{ margin: 0, fontSize: 17 }}>Administrateurs</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 12px",
                  border: "1.75px solid #f3f4f6",
                  borderRadius: 10,
                  background: "transparent",
                  color: "#f3f4f6",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {showAddForm ? <X size={16} strokeWidth={2.25} /> : <Plus size={16} strokeWidth={2.25} />}
                {showAddForm ? "Fermer" : "Ajouter"}
              </button>
            </div>

            {showAddForm && (
              <form onSubmit={handleAddAdmin} style={{ display: "grid", gap: 10, marginBottom: 14, padding: 12, borderRadius: 12, background: "#0b0d12", border: "1px solid rgba(243,244,246,.14)" }}>
                <input
                  style={fieldStyle}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="Téléphone (+228...)"
                />
                <select style={fieldStyle} value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                  <option value="admin">admin</option>
                  <option value="super_admin">super_admin</option>
                  <option value="support">support</option>
                  <option value="finance">finance</option>
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  style={{
                    padding: "9px 14px",
                    border: "1.75px solid #f3f4f6",
                    borderRadius: 10,
                    background: "transparent",
                    color: "#f3f4f6",
                    fontWeight: 700,
                    cursor: busy ? "wait" : "pointer",
                  }}
                >
                  {busy ? "Enregistrement..." : "Confirmer l'ajout"}
                </button>
              </form>
            )}

            {message && (
              <p style={{ margin: "0 0 12px", fontSize: 13, color: "#f3f4f6" }}>
                {message}
              </p>
            )}

            <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: 13, color: "#d1d5db" }}>
              {admins.map((a, i) => (
                <li key={a.user_id || i}>
                  {a.name || "—"} · {a.phone || "—"} · {a.role || "admin"}
                </li>
              ))}
            </ul>
          </article>

          <article style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14 }}>
              <ShieldCheck size={18} color="#f3f4f6" strokeWidth={2.2} />
              <h2 style={{ margin: 0, fontSize: 17 }}>Paramètres Cyenoo</h2>
            </div>
            <div style={{ maxHeight: 260, overflow: "auto", fontSize: 13 }}>
              {settings.map((x, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "8px 0",
                    borderBottom: "1px solid rgba(243,244,246,.08)",
                  }}
                >
                  <span style={{ color: "#9ca3af" }}>{x.key}</span>
                  <b style={{ fontVariantNumeric: "tabular-nums" }}>{String(x.value)}</b>
                </div>
              ))}
            </div>
          </article>
        </section>
      </div>
    </main>
  );
}
