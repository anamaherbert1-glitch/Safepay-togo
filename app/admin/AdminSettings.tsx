"use client";

import { useEffect, useState } from "react";
import { Bell, Globe, Palette, ShieldCheck, Sliders, User } from "lucide-react";

type Theme = "light" | "dark" | "system";
type Category = "account" | "appearance" | "locale" | "notifications" | "platform" | "security";

const categories: {
  id: Category;
  label: string;
  description: string;
  Icon: typeof User;
}[] = [
  { id: "account", label: "Compte", description: "Profil et accès", Icon: User },
  { id: "appearance", label: "Apparence", description: "Thème et densité", Icon: Palette },
  { id: "locale", label: "Langue & région", description: "Langue, devise et fuseau", Icon: Globe },
  { id: "notifications", label: "Notifications", description: "Alertes admin", Icon: Bell },
  { id: "platform", label: "Plateforme", description: "Fonctionnement", Icon: Sliders },
  { id: "security", label: "Sécurité", description: "Contrôles d'accès", Icon: ShieldCheck },
];

const preferenceKey = "safepay-admin-preferences";

export default function AdminSettings() {
  const [category, setCategory] = useState<Category>("account");
  const [theme, setTheme] = useState<Theme>("system");
  const [language, setLanguage] = useState("fr");
  const [currency, setCurrency] = useState("XOF");
  const [dateFormat, setDateFormat] = useState("fr-FR");
  const [timezone, setTimezone] = useState("Africa/Lome");
  const [density, setDensity] = useState("comfortable");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifications, setNotifications] = useState({
    transactions: true,
    disputes: true,
    withdrawals: true,
    support: true,
    security: true,
  });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(preferenceKey);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.theme) setTheme(p.theme);
      if (p.language) setLanguage(p.language);
      if (p.currency) setCurrency(p.currency);
      if (p.dateFormat) setDateFormat(p.dateFormat);
      if (p.timezone) setTimezone(p.timezone);
      if (p.density) setDensity(p.density);
      if (typeof p.sidebarCollapsed === "boolean") setSidebarCollapsed(p.sidebarCollapsed);
      if (p.notifications) setNotifications((x) => ({ ...x, ...p.notifications }));
    } catch {
      /* Ignore malformed local preferences. */
    }
  }, []);

  function save() {
    const prefs = {
      theme,
      language,
      currency,
      dateFormat,
      timezone,
      density,
      sidebarCollapsed,
      notifications,
    };
    localStorage.setItem(preferenceKey, JSON.stringify(prefs));
    localStorage.setItem("safepay-admin-currency", currency);
    window.dispatchEvent(new CustomEvent("safepay-admin-preferences-changed", { detail: prefs }));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2200);
  }

  const row = (key: keyof typeof notifications, label: string) => (
    <label
      key={key}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        padding: 14,
        borderRadius: 12,
        border: "1px solid var(--adm-border)",
        background: "var(--adm-bg)",
      }}
    >
      <span>
        <strong style={{ display: "block", fontSize: 13 }}>{label}</strong>
        <small style={{ color: "var(--adm-muted)" }}>Recevoir cette alerte.</small>
      </span>
      <input
        aria-label={label}
        type="checkbox"
        checked={notifications[key]}
        onChange={(e) => setNotifications((x) => ({ ...x, [key]: e.target.checked }))}
      />
    </label>
  );

  const selectStyle: React.CSSProperties = {
    width: "100%",
    marginTop: 6,
    minHeight: 42,
    borderRadius: 10,
    background: "var(--adm-bg)",
    border: "1px solid var(--adm-border)",
    color: "var(--adm-text)",
    padding: "0 12px",
  };

  return (
    <section style={{ display: "grid", gap: 18 }}>
      <header>
        <span className="adm-eyebrow">CONFIGURATION</span>
        <h2 style={{ margin: "6px 0" }}>Paramètres Cyenoo</h2>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: 18,
          alignItems: "start",
        }}
      >
        <nav
          aria-label="Catégories des paramètres"
          style={{
            display: "grid",
            gap: 6,
            padding: 8,
            borderRadius: 14,
            border: "1px solid var(--adm-border)",
            background: "var(--adm-bg)",
          }}
        >
          {categories.map(({ id, label, description, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              style={{
                width: "100%",
                padding: "11px 12px",
                borderRadius: 10,
                border:
                  category === id
                    ? "1.75px solid var(--adm-text)"
                    : "1px solid transparent",
                background: "transparent",
                color: category === id ? "var(--adm-text)" : "var(--adm-muted)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                textAlign: "left",
              }}
            >
              <Icon size={20} strokeWidth={2.2} />
              <span>
                <strong style={{ display: "block", fontSize: 13 }}>{label}</strong>
                <small style={{ color: "var(--adm-muted)", fontSize: 11 }}>{description}</small>
              </span>
            </button>
          ))}
        </nav>

        <div
          style={{
            padding: 20,
            borderRadius: 14,
            border: "1px solid var(--adm-border)",
            background: "var(--adm-surface)",
            display: "grid",
            gap: 14,
          }}
        >
          {category === "account" && (
            <>
              <h3 style={{ margin: 0 }}>Compte administrateur</h3>
              <p style={{ color: "var(--adm-muted)", fontSize: 13, margin: 0 }}>
                Les accès et sessions sont vérifiés par le système Cyenoo.
              </p>
            </>
          )}

          {category === "appearance" && (
            <>
              <h3 style={{ margin: 0 }}>Apparence</h3>
              <label style={{ fontSize: 13 }}>
                Thème
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as Theme)}
                  style={selectStyle}
                >
                  <option value="light">Clair</option>
                  <option value="dark">Sombre</option>
                  <option value="system">Système</option>
                </select>
              </label>
              <label style={{ fontSize: 13 }}>
                Densité
                <select
                  value={density}
                  onChange={(e) => setDensity(e.target.value)}
                  style={selectStyle}
                >
                  <option value="comfortable">Confortable</option>
                  <option value="compact">Compacte</option>
                </select>
              </label>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: 12,
                  borderRadius: 10,
                  border: "1px solid var(--adm-border)",
                }}
              >
                <span style={{ fontSize: 13 }}>Sidebar réduite</span>
                <input
                  type="checkbox"
                  checked={sidebarCollapsed}
                  onChange={(e) => setSidebarCollapsed(e.target.checked)}
                />
              </label>
            </>
          )}

          {category === "locale" && (
            <>
              <h3 style={{ margin: 0 }}>Langue &amp; région</h3>
              <label style={{ fontSize: 13 }}>
                Langue
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  style={selectStyle}
                >
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label style={{ fontSize: 13 }}>
                Devise d&apos;affichage
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  style={selectStyle}
                >
                  <option value="XOF">XOF — Franc CFA</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="USD">USD — Dollar</option>
                </select>
              </label>
              <label style={{ fontSize: 13 }}>
                Format des dates
                <select
                  value={dateFormat}
                  onChange={(e) => setDateFormat(e.target.value)}
                  style={selectStyle}
                >
                  <option value="fr-FR">Français</option>
                  <option value="en-US">English</option>
                </select>
              </label>
              <label style={{ fontSize: 13 }}>
                Fuseau horaire
                <input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  style={selectStyle}
                />
              </label>
            </>
          )}

          {category === "notifications" && (
            <>
              <h3 style={{ margin: 0 }}>Notifications administrateur</h3>
              {row("transactions", "Transactions")}
              {row("disputes", "Litiges")}
              {row("withdrawals", "Retraits")}
              {row("support", "Support")}
              {row("security", "Sécurité")}
            </>
          )}

          {category === "platform" && (
            <>
              <h3 style={{ margin: 0 }}>Plateforme</h3>
              <p style={{ color: "var(--adm-muted)", fontSize: 13, margin: 0 }}>
                Les commissions se règlent directement dans l&apos;onglet Commissions.
              </p>
            </>
          )}

          {category === "security" && (
            <>
              <h3 style={{ margin: 0 }}>Sécurité</h3>
              <p style={{ color: "var(--adm-muted)", fontSize: 13, margin: 0 }}>
                Les opérations sensibles restent protégées par contrôle d&apos;accès administrateur.
              </p>
            </>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 12,
              paddingTop: 14,
              borderTop: "1px solid var(--adm-border)",
            }}
          >
            <span aria-live="polite" style={{ fontSize: 13, color: "var(--adm-text)" }}>
              {saved ? "Préférences enregistrées" : ""}
            </span>
            <button type="button" onClick={save} className="adm-primary">
              Enregistrer
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
