"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useParams, useRouter } from "next/navigation";

type Row = Record<string, any>;

const fmt = (v: unknown) =>
  v
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(String(v))
      )
    : "—";

export default function AdminSupportDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<Row | null>(null);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const s = createClient();
      const gate = await s.rpc("is_admin");
      if (gate.error || !gate.data) {
        router.replace("/login?next=/admin");
        return;
      }
      const r = await s.rpc("admin_get_support_ticket_detail", { p_ticket_id: id });
      if (r.error) setNotice(r.error.message);
      else setData(r.data as Row);
    })();
  }, [id]);

  async function reply() {
    if (!message.trim() || !data?.ticket?.id) return;
    setBusy(true);
    const s = createClient();
    const r = await s.rpc("admin_send_support_message", {
      p_ticket_id: data.ticket.id,
      p_message: message.trim(),
    });
    if (r.error) setNotice(r.error.message);
    else {
      setMessage("");
      setNotice("Réponse envoyée.");
      const fresh = await s.rpc("admin_get_support_ticket_detail", { p_ticket_id: id });
      if (!fresh.error) setData(fresh.data as Row);
    }
    setBusy(false);
  }

  if (!data) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: "#0b0d12",
          color: "#f3f4f6",
          padding: 32,
          fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
        }}
      >
        Chargement… {notice && <p>{notice}</p>}
      </main>
    );
  }

  const t = data.ticket || {};
  const u = data.user || {};
  const messages = Array.isArray(data.messages) ? data.messages : [];

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b0d12",
        color: "#f3f4f6",
        fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
        padding: "28px 22px",
      }}
    >
      <div style={{ maxWidth: 900, margin: "0 auto" }}>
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
          <h1 style={{ margin: "0 0 6px", fontSize: 28, letterSpacing: "-0.02em" }}>
            Ticket de {u.full_name || u.phone || t.user_id}
          </h1>
          <p style={{ color: "#9ca3af", margin: 0, fontSize: 14 }}>
            Téléphone : {u.phone || "—"} · Statut : {t.status} · Créé le {fmt(t.created_at)}
          </p>
        </header>

        {notice && (
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: "#12151d",
              border: "1px solid rgba(243,244,246,.28)",
              marginBottom: 14,
              fontSize: 13,
            }}
          >
            {notice}
          </div>
        )}

        <section style={card}>
          <h2 style={{ margin: "0 0 10px", fontSize: 17 }}>Message initial</h2>
          <p style={{ whiteSpace: "pre-wrap", color: "#c6d4e3", margin: 0, fontSize: 14 }}>
            {t.message || "—"}
          </p>
        </section>

        <section style={{ ...card, marginTop: 14 }}>
          <h2 style={{ margin: "0 0 10px", fontSize: 17 }}>Historique des échanges</h2>
          <div>
            {messages.length ? (
              messages.map((m: Row) => (
                <div
                  key={m.id}
                  style={{ padding: "12px 0", borderBottom: "1px solid rgba(148,163,184,.12)" }}
                >
                  <b>{m.sender_type === "admin" ? "Administrateur" : "Utilisateur"}</b>
                  <span style={{ float: "right", color: "#8fa6bf", fontSize: 12 }}>
                    {fmt(m.created_at)}
                  </span>
                  <p style={{ whiteSpace: "pre-wrap", margin: "7px 0 0", color: "#c6d4e3", fontSize: 14 }}>
                    {m.message}
                  </p>
                </div>
              ))
            ) : (
              <p style={{ color: "#8fa6bf", fontSize: 13 }}>Aucun échange supplémentaire.</p>
            )}
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Répondre à l'utilisateur…"
            style={textarea}
          />
          <button onClick={reply} disabled={busy || !message.trim()} style={primary}>
            {busy ? "Envoi…" : "Envoyer la réponse"}
          </button>
        </section>
      </div>
    </main>
  );
}

const card: React.CSSProperties = {
  background: "#12151d",
  border: "1px solid rgba(243,244,246,.12)",
  borderRadius: 14,
  padding: 20,
};

const textarea: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  minHeight: 110,
  marginTop: 14,
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 10,
  padding: 12,
  fontSize: 13,
};

const primary: React.CSSProperties = {
  marginTop: 10,
  background: "transparent",
  color: "#f3f4f6",
  border: "1.75px solid #f3f4f6",
  borderRadius: 10,
  padding: "11px 15px",
  fontWeight: 700,
  fontSize: 13,
  cursor: "pointer",
};
