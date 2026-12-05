"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useParams, useRouter } from "next/navigation";

type Row = Record<string, any>;

const money = (v: unknown) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
    maximumFractionDigits: 0,
  }).format(Number(v ?? 0));

const fmt = (v: unknown) =>
  v
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(String(v))
      )
    : "—";

export default function AdminDisputeDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [choice, setChoice] = useState("refund_buyer");
  const [resolution, setResolution] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setNotice("");
    const s = createClient();
    const gate = await s.rpc("is_admin");
    if (gate.error || !gate.data) {
      router.replace("/login?next=/admin/disputes/" + encodeURIComponent(id));
      return;
    }
    const r = await s.rpc("admin_get_dispute_detail", { p_dispute_id: id });
    if (r.error) setNotice(r.error.message);
    else setData(r.data as Row);
    setLoading(false);
  }

  useEffect(() => {
    if (id) void load();
  }, [id]);

  async function contactUser() {
    if (!data?.user?.id || !message.trim()) return;
    setBusy(true);
    setNotice("");
    const s = createClient();
    const text = message.trim();
    const n = await s.rpc("admin_send_notification", {
      p_user_id: data.user.id,
      p_title: "Mise à jour de votre dossier Cyenoo",
      p_message: text,
    });
    const sms = await s.functions.invoke("bird-sms", {
      body: { phone: data.user.phone, message: text, category: "service" },
    });
    if (n.error && sms.error) setNotice("Impossible d'envoyer le message.");
    else
      setNotice(
        sms.error
          ? "Notification envoyée. SMS indisponible pour le moment."
          : "Message envoyé par notification et SMS."
      );
    setMessage("");
    setBusy(false);
  }

  async function resolve() {
    if (!resolution.trim()) return;
    setBusy(true);
    setNotice("");
    const s = createClient();
    const r = await s.rpc("admin_resolve_dispute", {
      p_dispute_id: id,
      p_resolution: resolution.trim(),
      p_resolution_action: choice,
    });
    if (r.error) setNotice(r.error.message);
    else {
      setNotice("Litige traité avec succès.");
      await load();
    }
    setBusy(false);
  }

  if (loading) {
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
        Chargement du litige…
      </main>
    );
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
        <p>{notice || "Litige introuvable."}</p>
        <a
          href="/admin"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            color: "#f3f4f6",
            textDecoration: "none",
          }}
        >
          <ArrowLeft size={17} strokeWidth={2.25} />
          Retour au tableau de bord
        </a>
      </main>
    );
  }

  const d = data.dispute || {};
  const u = data.user || {};
  const t = data.transaction || {};
  const evidence = Array.isArray(data.evidence) ? data.evidence : [];
  const events = Array.isArray(data.events) ? data.events : [];

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b0d12",
        color: "#f3f4f6",
        fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
        padding: "28px 22px 60px",
      }}
    >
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

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 20,
            alignItems: "center",
            margin: "22px 0",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h1 style={{ margin: "0 0 6px", fontSize: 30, letterSpacing: "-0.02em" }}>
              Litige de {u.full_name || u.phone || d.opened_by}
            </h1>
            <p style={{ margin: 0, color: "#9ca3af", fontSize: 14 }}>
              Ouvert le {fmt(d.created_at)} · Statut : <b>{d.status}</b>
            </p>
          </div>
        </div>

        {notice && (
          <div
            style={{
              padding: 13,
              borderRadius: 12,
              background: "#12151d",
              border: "1px solid rgba(243,244,246,.28)",
              marginBottom: 16,
              fontSize: 13,
            }}
          >
            {notice}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
          <section style={card}>
            <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Utilisateur</h2>
            <KV
              items={[
                ["Nom", u.full_name],
                ["Téléphone", u.phone],
                ["Pays", u.country],
              ]}
            />
          </section>

          <section style={card}>
            <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Transfert</h2>
            <KV
              items={[
                ["ID", t.id],
                ["Montant", money(t.amount)],
                ["Commission", money(t.commission)],
                ["Statut", t.status],
                ["Description", t.description],
              ]}
            />
          </section>

          <section style={{ ...card, gridColumn: "1 / -1" }}>
            <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Problème signalé</h2>
            <div style={{ padding: 14, borderRadius: 12, background: "#0b0d12", border: "1px solid rgba(243,244,246,.1)", lineHeight: 1.6 }}>
              <b>{d.reason || "Motif non renseigné"}</b>
              <p style={{ whiteSpace: "pre-wrap", margin: "10px 0 0", color: "#d1d5db", fontSize: 14 }}>
                {d.description || "Aucune description détaillée."}
              </p>
            </div>
          </section>

          <section style={{ ...card, gridColumn: "1 / -1" }}>
            <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Preuves / pièces jointes</h2>
            {evidence.length ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                  gap: 12,
                }}
              >
                {evidence.map((ev: Row) => (
                  <Evidence key={ev.id} ev={ev} />
                ))}
              </div>
            ) : (
              <p style={{ color: "#8fa6bf", fontSize: 13 }}>
                Aucune preuve enregistrée pour ce dossier.
              </p>
            )}
          </section>

          <section style={card}>
            <h2 style={{ margin: "0 0 8px", fontSize: 17 }}>Contacter l&apos;utilisateur</h2>
            <p style={{ color: "#8fa6bf", fontSize: 13, margin: "0 0 12px" }}>
              Le message est envoyé dans Cyenoo et par SMS si disponible.
            </p>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Écrire un message…"
              style={textarea}
            />
            <button onClick={contactUser} disabled={busy || !message.trim()} style={primary}>
              {busy ? "Envoi…" : "Envoyer le message"}
            </button>
          </section>

          <section style={card}>
            <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Décision sur le litige</h2>
            <select value={choice} onChange={(e) => setChoice(e.target.value)} style={input}>
              <option value="refund_buyer">Rembourser l&apos;expéditeur</option>
              <option value="release_seller">Libérer au destinataire</option>
            </select>
            <textarea
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              placeholder="Décision et justification…"
              style={{ ...textarea, marginTop: 10 }}
            />
            <button
              onClick={resolve}
              disabled={
                busy ||
                !resolution.trim() ||
                ["resolved_buyer", "resolved_seller", "closed"].includes(d.status)
              }
              style={primary}
            >
              {busy ? "Traitement…" : "Valider la décision"}
            </button>
          </section>

          <section style={{ ...card, gridColumn: "1 / -1" }}>
            <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Historique des événements</h2>
            {events.length ? (
              <div>
                {events.map((ev: Row) => (
                  <div
                    key={ev.id}
                    style={{ padding: "11px 0", borderBottom: "1px solid rgba(148,163,184,.12)" }}
                  >
                    <b>{ev.event_type || "Événement"}</b>
                    <span style={{ float: "right", color: "#8fa6bf", fontSize: 12 }}>
                      {fmt(ev.created_at)}
                    </span>
                    <pre style={{ whiteSpace: "pre-wrap", color: "#a9bdd1", fontSize: 12 }}>
                      {JSON.stringify(ev.details || {}, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ color: "#8fa6bf", fontSize: 13 }}>Aucun événement supplémentaire.</p>
            )}
          </section>
        </div>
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

const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 10,
  padding: "11px 12px",
  fontSize: 13,
};

const textarea: React.CSSProperties = { ...input, minHeight: 110, resize: "vertical" };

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

function KV({ items }: { items: [string, unknown][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
      {items.map(([k, v]) => (
        <div key={k} style={{ padding: 10, borderRadius: 10, background: "#0b0d12", border: "1px solid rgba(243,244,246,.1)" }}>
          <small style={{ display: "block", color: "#9ca3af", fontSize: 11 }}>{k}</small>
          <strong style={{ display: "block", marginTop: 4, wordBreak: "break-word", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
            {v != null && v !== "" ? String(v) : "—"}
          </strong>
        </div>
      ))}
    </div>
  );
}

function Evidence({ ev }: { ev: Row }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    (async () => {
      const s = createClient();
      if (ev.file_url) {
        setUrl(ev.file_url);
        return;
      }
      const r = await s.storage.from("dispute-evidence").createSignedUrl(ev.file_path, 3600);
      if (!r.error) setUrl(r.data.signedUrl);
    })();
  }, [ev]);

  return (
    <div
      style={{
        borderRadius: 12,
        overflow: "hidden",
        background: "#0b0d12",
        border: "1px solid rgba(243,244,246,.12)",
      }}
    >
      {url ? (
        <img
          src={url}
          alt={ev.caption || "Preuve du litige"}
          style={{ width: "100%", height: 160, objectFit: "cover" }}
        />
      ) : (
        <div style={{ height: 160, display: "grid", placeItems: "center", color: "#9ca3af", fontSize: 13 }}>
          Chargement…
        </div>
      )}
      <div style={{ padding: 9, fontSize: 11, color: "#d1d5db" }}>
        {ev.caption || ev.media_type || "Preuve"}
        <br />
        {fmt(ev.created_at)}
      </div>
    </div>
  );
}
