"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Coins, Languages, SunMoon } from "lucide-react";

const base: React.CSSProperties = {
  background: "#0b0d12",
  color: "#f3f4f6",
  minHeight: "100vh",
  fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
};

const card: React.CSSProperties = {
  background: "#12151d",
  border: "1px solid rgba(243,244,246,.12)",
  borderRadius: 14,
  padding: 22,
};

const input: React.CSSProperties = {
  width: "100%",
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 10,
  padding: "11px 13px",
  outline: "none",
  fontSize: 14,
};

export default function AdminSettings() {
  const [theme, setTheme] = useState("dark");
  const [language, setLanguage] = useState("fr");
  const [currency, setCurrency] = useState("XOF");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setTheme(localStorage.getItem("safepay-admin-theme") || "dark");
    setLanguage(localStorage.getItem("safepay-admin-language") || "fr");
    setCurrency(localStorage.getItem("safepay-admin-currency") || "XOF");
  }, []);

  function savePref(key: string, value: string) {
    localStorage.setItem(key, value);
    setMessage("Préférence enregistrée.");
    if (key.endsWith("theme")) {
      document.documentElement.dataset.adminTheme = value;
      document.documentElement.dataset.adminThemeResolved = value;
    }
  }

  return (
    <main style={base}>
      <div style={{ maxWidth: 980, margin: "0 auto", padding: "28px 22px 48px" }}>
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
          <h1 style={{ fontSize: 32, margin: "0 0 8px", letterSpacing: "-0.02em" }}>
            Paramètres Cyenoo Admin
          </h1>
          <p style={{ color: "#9ca3af", maxWidth: 680, margin: 0, fontSize: 14 }}>
            Préférences générales d&apos;affichage du tableau de bord administrateur.
          </p>
        </header>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 16,
          }}
        >
          <section style={card}>
            <div style={{ display: "inline-flex", padding: 10, borderRadius: 12, border: "1px solid rgba(243,244,246,.16)", color: "#f3f4f6", marginBottom: 12 }}>
              <SunMoon size={20} strokeWidth={2.2} />
            </div>
            <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Thème</h2>
            <p style={{ color: "#9ca3af", fontSize: 13, margin: 0 }}>
              Interface sombre, claire ou synchronisée avec le système.
            </p>
            <select
              value={theme}
              onChange={(e) => {
                setTheme(e.target.value);
                savePref("safepay-admin-theme", e.target.value);
              }}
              style={{ ...input, marginTop: 14 }}
            >
              <option value="dark">Sombre</option>
              <option value="light">Clair</option>
              <option value="system">Système</option>
            </select>
          </section>

          <section style={card}>
            <div style={{ display: "inline-flex", padding: 10, borderRadius: 12, border: "1px solid rgba(243,244,246,.16)", color: "#f3f4f6", marginBottom: 12 }}>
              <Languages size={20} strokeWidth={2.2} />
            </div>
            <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Langue</h2>
            <p style={{ color: "#9ca3af", fontSize: 13, margin: 0 }}>
              Langue d&apos;affichage du tableau de bord administrateur.
            </p>
            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                savePref("safepay-admin-language", e.target.value);
              }}
              style={{ ...input, marginTop: 14 }}
            >
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </section>

          <section style={card}>
            <div style={{ display: "inline-flex", padding: 10, borderRadius: 12, border: "1px solid rgba(243,244,246,.16)", color: "#f3f4f6", marginBottom: 12 }}>
              <Coins size={20} strokeWidth={2.2} />
            </div>
            <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Devise</h2>
            <p style={{ color: "#9ca3af", fontSize: 13, margin: 0 }}>
              Devise d&apos;affichage globale du tableau de bord.
            </p>
            <select
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value);
                savePref("safepay-admin-currency", e.target.value);
              }}
              style={{ ...input, marginTop: 14 }}
            >
              <option value="XOF">XOF — Franc CFA</option>
              <option value="EUR">EUR — Euro</option>
              <option value="USD">USD — Dollar US</option>
            </select>
          </section>
        </div>

        {message && (
          <p style={{ marginTop: 16, color: "#f3f4f6", fontSize: 13, fontWeight: 600 }}>
            {message}
          </p>
        )}
      </div>
    </main>
  );
}
