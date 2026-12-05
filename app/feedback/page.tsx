"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Send } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";

export default function FeedbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const text = message.trim();
    if (!text) return setError("Écrivez votre retour avant de l'envoyer.");
    setBusy(true);
    setError("");
    setSent(false);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setError("Session expirée. Reconnectez-vous.");
      setBusy(false);
      return;
    }
    const { error: insertError } = await supabase
      .from("feedback")
      .insert({ user_id: user.id, message: text });
    if (insertError) setError(insertError.message);
    else {
      setMessage("");
      setSent(true);
    }
    setBusy(false);
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Votre avis</h1>
            <p className="sp-muted" style={{ marginTop: 4 }}>
              Aidez-nous à améliorer Cyenoo
            </p>
          </div>
        </div>

        <section className="sp-section-card">
          <div className="sp-form">
            <textarea
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Partagez vos suggestions…"
            />
            <div className="sp-inline-actions">
              <button
                type="button"
                className="sp-secondary-button"
                onClick={() => router.back()}
              >
                <ArrowLeft size={16} strokeWidth={2} />
                <span>Retour</span>
              </button>
              <button
                type="button"
                className="safepay-primary cyenoo-primary"
                disabled={busy}
                onClick={submit}
              >
                <Send size={16} strokeWidth={2} />
                <span>{busy ? "Envoi…" : "Envoyer"}</span>
              </button>
            </div>
          </div>
        </section>

        {sent && (
          <p className="sp-form-message-success" role="status">
            Merci. Votre avis a bien été envoyé.
          </p>
        )}
        {error && (
          <p className="sp-form-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </AppShell>
  );
}
