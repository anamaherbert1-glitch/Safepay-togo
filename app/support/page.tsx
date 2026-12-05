"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  HelpCircle,
  Headphones,
  MessageSquare,
  Scale,
  Send,
  ShieldAlert,
  Star,
  User as UserIcon,
  X,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { createClient } from "@/lib/supabase/client";
import { SAFE_PAY_COUNTRIES } from "@/lib/phone";

type Ticket = {
  id: string;
  message: string;
  status: string;
  created_at: string;
  updated_at: string;
};

type SupportMessage = {
  id: string;
  sender_id: string;
  sender_type: string;
  message: string;
  created_at: string;
};

type ActivePanel = "none" | "new" | "tickets" | "faq" | "legal";

const statusLabel: Record<string, string> = {
  open: "Ouvert",
  pending: "En attente",
  in_progress: "En cours",
  resolved: "Résolu",
  closed: "Fermé",
};

const FAQ_ITEMS = [
  {
    q: "Comment fonctionne la protection des fonds Cyenoo ?",
    a: "Votre portefeuille prépayé bloque le montant lors de la commande. L'argent n'est transféré vers le numéro Flooz ou Mixx by Yas du vendeur qu'après confirmation de réception (ou validation automatique à 72h).",
  },
  {
    q: "Comment recharger et recevoir mes paiements vendeur ?",
    a: "Utilisez Recharger mon portefeuille via Flooz (Moov) ou Mixx by Yas (Togocel) — confirmé par webhook. En tant que vendeur, renseignez votre numéro de retrait dans Profil pour recevoir directement les versements.",
  },
  {
    q: "Que faire en cas de colis non reçu ou défectueux ?",
    a: "Ouvrez la commande concernée et cliquez sur le bouton rouge Signaler un problème, sélectionnez la rubrique et ajoutez une photo preuve pour bloquer les fonds jusqu'à décision.",
  },
];

export default function SupportPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [panel, setPanel] = useState<ActivePanel>("none");
  const [newTicket, setNewTicket] = useState("");
  const [reply, setReply] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [countryCode, setCountryCode] = useState("TG");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function loadTickets() {
    const supabase = createClient();
    const [profRes, ticketsRes] = await Promise.all([
      supabase.rpc("get_my_profile"),
      supabase
        .from("support_tickets")
        .select("id,message,status,created_at,updated_at")
        .order("updated_at", { ascending: false }),
    ]);

    const prof = Array.isArray(profRes.data) ? profRes.data[0] : profRes.data;
    if (prof?.avatar_url) setAvatarUrl(prof.avatar_url);
    if (prof?.country) setCountryCode(prof.country);

    if (ticketsRes.error) setError(ticketsRes.error.message);
    else setTickets((ticketsRes.data ?? []) as Ticket[]);
    setLoading(false);
  }

  async function loadMessages(ticketId: string) {
    const supabase = createClient();
    const { data, error: queryError } = await supabase
      .from("support_messages")
      .select("id,sender_id,sender_type,message,created_at")
      .eq("ticket_id", ticketId)
      .order("created_at", { ascending: true });
    if (queryError) setError(queryError.message);
    else setMessages((data ?? []) as SupportMessage[]);
  }

  useEffect(() => {
    void loadTickets();
    const onSync = () => {
      void loadTickets();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cyenoo-test-mode-store-v1") void loadTickets();
    };
    window.addEventListener("cyenoo-store-updated", onSync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("cyenoo-store-updated", onSync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!selected) {
      setMessages([]);
      return;
    }
    void loadMessages(selected.id);
    const onSync = () => void loadMessages(selected.id);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cyenoo-test-mode-store-v1") void loadMessages(selected.id);
    };
    window.addEventListener("cyenoo-store-updated", onSync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("cyenoo-store-updated", onSync);
      window.removeEventListener("storage", onStorage);
    };
  }, [selected]);

  async function createTicket() {
    const text = newTicket.trim();
    if (!text) return setError("Décrivez votre demande.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setError("Session expirée. Reconnectez-vous.");
      setBusy(false);
      return;
    }
    const { data: ticket, error: ticketError } = await supabase
      .from("support_tickets")
      .insert({ user_id: user.id, message: text })
      .select("id,message,status,created_at,updated_at")
      .single();
    if (ticketError || !ticket) {
      setError(ticketError?.message ?? "Impossible de créer le ticket.");
      setBusy(false);
      return;
    }
    await supabase
      .from("support_messages")
      .insert({ ticket_id: ticket.id, sender_id: user.id, sender_type: "user", message: text });
    setNewTicket("");
    await loadTickets();
    setPanel("tickets");
    setSelected(ticket as Ticket);
    setBusy(false);
  }

  async function sendReply() {
    if (!selected || !reply.trim()) return;
    setBusy(true);
    setError("");
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setError("Session expirée. Reconnectez-vous.");
      setBusy(false);
      return;
    }
    const { error: sendError } = await supabase.from("support_messages").insert({
      ticket_id: selected.id,
      sender_id: user.id,
      sender_type: "user",
      message: reply.trim(),
    });
    if (sendError) setError(sendError.message);
    else {
      setReply("");
      await loadMessages(selected.id);
    }
    setBusy(false);
  }

  const flag = SAFE_PAY_COUNTRIES.find((c) => c.code === countryCode)?.flag || "🇹🇬";

  return (
    <AppShell>
      <section className="cy-profile-page">
        <header className="cy-support-topbar">
          <button
            type="button"
            className="cy-support-avatar-btn"
            onClick={() => router.push("/profile")}
            aria-label="Profil"
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" />
            ) : (
              <UserIcon size={18} strokeWidth={2.2} />
            )}
          </button>
          <h1>Support &amp; Aide</h1>
          <span className="cy-support-flag" aria-label={countryCode}>
            {flag}
          </span>
        </header>

        <div className="cy-menu-list">
          <button
            type="button"
            className="cy-menu-row"
            onClick={() => setPanel((p) => (p === "new" ? "none" : "new"))}
          >
            <span className="cy-menu-row-icon">
              <Headphones size={21} strokeWidth={2} />
            </span>
            <span className="cy-menu-row-text">
              <strong>Contacter le support</strong>
              <small>Ouvrir une nouvelle demande d&apos;assistance</small>
            </span>
            <span className="cy-menu-chevron">
              <ChevronRight size={18} strokeWidth={2.2} />
            </span>
          </button>

          <button
            type="button"
            className="cy-menu-row"
            onClick={() => setPanel((p) => (p === "tickets" ? "none" : "tickets"))}
          >
            <span className="cy-menu-row-icon green">
              <MessageSquare size={21} strokeWidth={2} />
            </span>
            <span className="cy-menu-row-text">
              <strong>Mes demandes</strong>
              <small>
                {loading
                  ? "Chargement…"
                  : tickets.length === 0
                    ? "Aucun ticket en cours"
                    : `${tickets.length} échange${tickets.length > 1 ? "s" : ""}`}
              </small>
            </span>
            <span className="cy-menu-chevron">
              <ChevronRight size={18} strokeWidth={2.2} />
            </span>
          </button>

          <button
            type="button"
            className="cy-menu-row"
            onClick={() => setPanel((p) => (p === "faq" ? "none" : "faq"))}
          >
            <span className="cy-menu-row-icon">
              <HelpCircle size={21} strokeWidth={2} />
            </span>
            <span className="cy-menu-row-text">
              <strong>Questions fréquentes</strong>
              <small>Escrow, Mobile Money et sécurité</small>
            </span>
            <span className="cy-menu-chevron">
              <ChevronRight size={18} strokeWidth={2.2} />
            </span>
          </button>

          <button
            type="button"
            className="cy-menu-row"
            onClick={() => router.push("/disputes")}
          >
            <span className="cy-menu-row-icon rose">
              <ShieldAlert size={21} strokeWidth={2} />
            </span>
            <span className="cy-menu-row-text">
              <strong>Litiges &amp; médiation</strong>
              <small>Suivre un dossier signalé</small>
            </span>
            <span className="cy-menu-chevron">
              <ChevronRight size={18} strokeWidth={2.2} />
            </span>
          </button>

          <button
            type="button"
            className="cy-menu-row"
            onClick={() => router.push("/feedback")}
          >
            <span className="cy-menu-row-icon amber">
              <Star size={21} strokeWidth={2} />
            </span>
            <span className="cy-menu-row-text">
              <strong>Donner mon avis</strong>
              <small>Améliorer l&apos;expérience Cyenoo</small>
            </span>
            <span className="cy-menu-chevron">
              <ChevronRight size={18} strokeWidth={2.2} />
            </span>
          </button>

          <button
            type="button"
            className="cy-menu-row"
            onClick={() => setPanel((p) => (p === "legal" ? "none" : "legal"))}
            style={{ borderBottom: 0 }}
          >
            <span className="cy-menu-row-icon">
              <Scale size={21} strokeWidth={2} />
            </span>
            <span className="cy-menu-row-text">
              <strong>Mentions légales</strong>
              <small>Protection des fonds et confidentialité</small>
            </span>
            <span className="cy-menu-chevron">
              <ChevronRight size={18} strokeWidth={2.2} />
            </span>
          </button>
        </div>

        {panel === "new" && (
          <section className="cy-support-drawer-card">
            <div className="sp-section-head" style={{ marginBottom: 0 }}>
              <h2>Nouvelle demande</h2>
              <button
                type="button"
                className="sp-secondary-button"
                style={{ minHeight: 34, padding: "4px 10px" }}
                onClick={() => setPanel("none")}
              >
                <X size={15} />
              </button>
            </div>
            <div className="sp-form">
              <textarea
                rows={3}
                value={newTicket}
                onChange={(e) => setNewTicket(e.target.value)}
                placeholder="Décrivez votre question…"
              />
              <button
                type="button"
                className="safepay-primary cyenoo-primary"
                disabled={busy}
                onClick={() => void createTicket()}
              >
                <Send size={17} strokeWidth={2.2} />
                <span>{busy ? "Envoi…" : "Envoyer au support"}</span>
              </button>
            </div>
          </section>
        )}

        {panel === "tickets" && (
          <section className="cy-support-drawer-card">
            <div className="sp-section-head" style={{ marginBottom: 0 }}>
              <h2>Mes demandes</h2>
              <button
                type="button"
                className="sp-secondary-button"
                style={{ minHeight: 34, padding: "4px 10px" }}
                onClick={() => setPanel("none")}
              >
                <X size={15} />
              </button>
            </div>
            {loading ? (
              <div className="sp-page-loading" style={{ minHeight: 90 }}>
                <CyenooLoader size={44} />
              </div>
            ) : tickets.length === 0 ? (
              <p className="sp-muted">Aucune demande pour le moment.</p>
            ) : (
              <div className="sp-notification-list">
                {tickets.map((ticket) => (
                  <button
                    type="button"
                    key={ticket.id}
                    className={`sp-notification-row${selected?.id === ticket.id ? " read" : ""}`}
                    onClick={() => setSelected(ticket)}
                  >
                    <span className="sp-tx-icon">
                      <MessageSquare size={18} strokeWidth={2} />
                    </span>
                    <span>
                      <strong>{ticket.message}</strong>
                      <small>
                        {statusLabel[ticket.status] ?? ticket.status} ·{" "}
                        {new Date(ticket.updated_at).toLocaleDateString("fr-FR")}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {selected && (
          <section className="cy-support-drawer-card">
            <div className="sp-section-head" style={{ marginBottom: 0 }}>
              <h2>Conversation</h2>
              <button
                type="button"
                className="sp-secondary-button"
                style={{ minHeight: 34, padding: "4px 10px" }}
                onClick={() => setSelected(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="sp-notification-list">
              {messages.map((message) => (
                <div key={message.id} className="sp-notification-row" style={{ cursor: "default" }}>
                  <span className="sp-tx-icon">
                    <MessageSquare size={17} strokeWidth={2} />
                  </span>
                  <span>
                    <strong>{message.sender_type === "admin" ? "Cyenoo" : "Vous"}</strong>
                    <small>{message.message}</small>
                    <small>{new Date(message.created_at).toLocaleString("fr-FR")}</small>
                  </span>
                </div>
              ))}
            </div>
            <div className="sp-form">
              <textarea
                rows={2}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Votre réponse…"
              />
              <button
                type="button"
                className="safepay-primary cyenoo-primary"
                disabled={busy || !reply.trim()}
                onClick={() => void sendReply()}
              >
                <Send size={17} strokeWidth={2.2} />
                <span>Répondre</span>
              </button>
            </div>
          </section>
        )}

        {panel === "faq" && (
          <section className="cy-support-drawer-card">
            <div className="sp-section-head" style={{ marginBottom: 0 }}>
              <h2>Questions fréquentes</h2>
              <button
                type="button"
                className="sp-secondary-button"
                style={{ minHeight: 34, padding: "4px 10px" }}
                onClick={() => setPanel("none")}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              {FAQ_ITEMS.map((item) => (
                <div key={item.q} style={{ borderBottom: "1px solid var(--sp-line)", paddingBottom: 10 }}>
                  <strong style={{ display: "block", fontSize: 13.5, marginBottom: 4 }}>{item.q}</strong>
                  <p className="sp-muted">{item.a}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {panel === "legal" && (
          <section className="cy-support-drawer-card">
            <div className="sp-section-head" style={{ marginBottom: 0 }}>
              <h2>Mentions légales Cyenoo</h2>
              <button
                type="button"
                className="sp-secondary-button"
                style={{ minHeight: 34, padding: "4px 10px" }}
                onClick={() => setPanel("none")}
              >
                <X size={15} />
              </button>
            </div>
            <p className="sp-muted">
              Cyenoo protège vos transferts entre expéditeur et destinataire grâce au séquestre
              numérique et à la validation biométrique obligatoire.
            </p>
          </section>
        )}

        {error && (
          <div style={{ padding: "0 16px" }}>
            <p className="sp-form-error" role="alert">
              {error}
            </p>
          </div>
        )}
      </section>
    </AppShell>
  );
}
