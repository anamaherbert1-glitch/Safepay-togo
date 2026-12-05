"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Fingerprint, Lock, Settings, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";

export default function SecurityPage() {
  const router = useRouter();
  const [biometric, setBiometric] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const s = createClient();
    void s.rpc("get_my_security").then(({ data }) => {
      if (data?.biometric_enabled !== undefined) setBiometric(Boolean(data.biometric_enabled));
    });
  }, []);

  async function enableBiometric() {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const s = createClient();
      const auth = s.auth as any;
      if (typeof auth.registerPasskey === "function") {
        const { error: pe } = await auth.registerPasskey();
        if (pe) throw pe;
      }
      const { error: se } = await s.rpc("set_my_biometric", { p_enabled: true });
      if (se) throw se;
      setBiometric(true);
      setMsg("Biométrie activée sur votre compte Cyenoo.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Activation impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <h1 className="sp-title" style={{ marginBottom: 0 }}>
            Sécurité
          </h1>
        </div>

        <section className="sp-section-card sp-profile-card">
          <div className="sp-empty-icon" style={{ margin: "0 auto 8px" }}>
            <ShieldCheck size={28} strokeWidth={2} />
          </div>
          <h2>Protection Cyenoo</h2>
          <p className="sp-muted" style={{ marginBottom: 16 }}>
            Code PIN à 6 chiffres et déverrouillage biométrique obligatoire.
          </p>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 14px",
              borderRadius: 14,
              background: "var(--sp-soft)",
              marginBottom: 14,
            }}
          >
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Biométrie</span>
            {biometric ? (
              <span className="sp-success-note">
                <CheckCircle2 size={16} strokeWidth={2.3} /> Active
              </span>
            ) : (
              <span className="sp-muted" style={{ fontWeight: 600 }}>
                Non configurée
              </span>
            )}
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            {!biometric && (
              <button
                type="button"
                className="safepay-primary cyenoo-primary"
                disabled={busy}
                onClick={() => void enableBiometric()}
              >
                <Fingerprint size={18} strokeWidth={2.2} />
                <span>{busy ? "Activation…" : "Activer la biométrie"}</span>
              </button>
            )}

            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              onClick={() => window.dispatchEvent(new Event("cyenoo-lock-app"))}
            >
              <Lock size={18} strokeWidth={2.2} />
              <span>Verrouiller l&apos;application</span>
            </button>

            <button
              type="button"
              className="sp-secondary-button"
              onClick={() => router.push("/settings")}
            >
              <Settings size={18} strokeWidth={2} />
              <span>Modifier le code PIN</span>
            </button>
          </div>
        </section>

        {msg && <p className="sp-form-message-success">{msg}</p>}
        {error && (
          <p className="sp-form-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </AppShell>
  );
}
