"use client";

import { ChangeEvent, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  BellRing,
  Eye,
  EyeOff,
  ImagePlus,
  Megaphone,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  PROMO_BANNERS_EVENT,
  PROMO_BANNERS_STORAGE_KEY,
  type PromoBanner,
  addPromoBanner,
  deletePromoBanner,
  loadPromoBanners,
  movePromoBanner,
  togglePromoBanner,
} from "@/lib/promoBanners";
import { createClient } from "@/lib/supabase/client";
import { type AdminNotificationItem, formatDateTime } from "./types";

type Props = {
  initialTab?: string;
  notifications: AdminNotificationItem[];
  onRefresh: () => Promise<void>;
  notifyToast: (msg: string, isError?: boolean) => void;
};

export function AdminGrowthSection({
  initialTab = "banners",
  notifications,
  onRefresh,
  notifyToast,
}: Props) {
  const [subtab, setSubtab] = useState<"banners" | "notifications">(
    initialTab === "notifications" ? "notifications" : "banners"
  );

  // Promo banners state
  const [banners, setBanners] = useState<PromoBanner[]>(() => loadPromoBanners(false));
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [href, setHref] = useState("/transactions/new");

  // Broadcast notification state
  const [notifTitle, setNotifTitle] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sync = () => setBanners(loadPromoBanners(false));
    sync();
    const onStorage = (e: StorageEvent) => {
      if (e.key === PROMO_BANNERS_STORAGE_KEY) sync();
    };
    window.addEventListener(PROMO_BANNERS_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PROMO_BANNERS_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      notifyToast("Image trop lourde (max 2,5 Mo).", true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImageUrl(reader.result);
        notifyToast("Image chargée dans le formulaire.");
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAddBanner() {
    if (!title.trim() || !imageUrl.trim()) {
      notifyToast("Ajoutez un titre et une image (fichier ou lien URL).", true);
      return;
    }
    const next = addPromoBanner({
      title: title.trim(),
      subtitle: subtitle.trim(),
      image_url: imageUrl.trim(),
      href: href.trim() || "/transactions/new",
    });
    setBanners(next);
    setTitle("");
    setSubtitle("");
    setImageUrl("");
    notifyToast("Bannière ajoutée au carrousel d'accueil.");
  }

  async function sendBroadcast() {
    if (!notifTitle.trim() || !notifMessage.trim()) {
      notifyToast("Renseignez un titre et un message.", true);
      return;
    }
    setBusy(true);
    const s = createClient();
    const { error } = await s.rpc("admin_send_notification", {
      p_title: notifTitle.trim(),
      p_message: notifMessage.trim(),
    });
    setBusy(false);
    if (error) {
      notifyToast(error.message, true);
      return;
    }
    setNotifTitle("");
    setNotifMessage("");
    notifyToast("Notification diffusée sur l'application.");
    await onRefresh();
  }

  const activeBanners = banners.filter((b) => b.active);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="cs-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "banners"}
          className={`cs-tab${subtab === "banners" ? " active" : ""}`}
          onClick={() => setSubtab("banners")}
        >
          Publicités Accueil ({activeBanners.length} actives)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "notifications"}
          className={`cs-tab${subtab === "notifications" ? " active" : ""}`}
          onClick={() => setSubtab("notifications")}
        >
          Notifications &amp; Annonces ({notifications.length})
        </button>
      </div>

      {subtab === "banners" && (
        <div className="cs-grid-2">
          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Publier une image publicitaire</h2>
                <p className="cs-card-sub">
                  Apparaît immédiatement au centre de l&apos;accueil entre les actions et Services
                </p>
              </div>
            </div>

            <label className="cs-field">
              <span>Titre affiché sur la carte</span>
              <input
                className="cs-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Zéro frais ce week-end"
              />
            </label>

            <label className="cs-field">
              <span>Sous-titre (optionnel)</span>
              <input
                className="cs-input"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Ex. Profitez des transferts sans frais vers Mixx by Yas"
              />
            </label>

            <div style={{ display: "grid", gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: "#334155" }}>
                Image (fichier local ou lien URL)
              </span>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <label className="cs-btn cs-btn-secondary cs-btn-sm" style={{ cursor: "pointer" }}>
                  <ImagePlus size={15} />
                  <span>Importer une image</span>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={handleFileUpload}
                  />
                </label>
                <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>ou collez un lien ci-dessous</span>
              </div>
              <input
                className="cs-input"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="/banners/promo_instant.jpg ou https://..."
              />
            </div>

            <label className="cs-field">
              <span>Action au clic</span>
              <select className="cs-select" value={href} onChange={(e) => setHref(e.target.value)}>
                <option value="/transactions/new">Ouvrir Envoyer de l&apos;argent</option>
                <option value="/wallet/deposit">Ouvrir Recharger mon wallet</option>
                <option value="/transactions">Ouvrir Transactions</option>
                <option value="/services">Ouvrir Services</option>
              </select>
            </label>

            <button type="button" className="cs-btn cs-btn-primary" onClick={handleAddBanner}>
              <Megaphone size={16} />
              <span>Publier dans le carrousel</span>
            </button>
          </section>

          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Bannières actives et ordre</h2>
                <p className="cs-card-sub">
                  {activeBanners.length} visible{activeBanners.length > 1 ? "s" : ""} sur l&apos;accueil · {banners.length} au total
                </p>
              </div>
            </div>

            {banners.length === 0 ? (
              <p style={{ color: "var(--cs-muted)", fontSize: 13.5, textAlign: "center", padding: 24 }}>
                Aucune bannière configurée.
              </p>
            ) : (
              <div className="cs-banner-list">
                {banners.map((b, i) => (
                  <div key={b.id} className="cs-banner-row" style={{ opacity: b.active ? 1 : 0.6 }}>
                    <div className="cs-banner-thumb">
                      {b.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={b.image_url} alt={b.title} referrerPolicy="no-referrer" />
                      ) : (
                        <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", color: "#fff" }}>
                          <Sparkles size={24} />
                        </div>
                      )}
                    </div>

                    <div style={{ minWidth: 0, display: "grid", gap: 4 }}>
                      <strong style={{ fontSize: 14, color: "var(--cs-text)" }}>{b.title}</strong>
                      {b.subtitle && (
                        <span style={{ fontSize: 12.5, color: "var(--cs-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {b.subtitle}
                        </span>
                      )}
                      <span className={`cs-status ${b.active ? "success" : "muted"}`} style={{ fontSize: 12 }}>
                        {b.active ? "Affichée sur l'accueil" : "Masquée"}
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="cs-btn cs-btn-secondary cs-btn-sm"
                        disabled={i === 0}
                        aria-label="Monter"
                        onClick={() => setBanners(movePromoBanner(b.id, "up"))}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="cs-btn cs-btn-secondary cs-btn-sm"
                        disabled={i === banners.length - 1}
                        aria-label="Descendre"
                        onClick={() => setBanners(movePromoBanner(b.id, "down"))}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="cs-btn cs-btn-secondary cs-btn-sm"
                        onClick={() => setBanners(togglePromoBanner(b.id))}
                      >
                        {b.active ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        type="button"
                        className="cs-btn cs-btn-danger cs-btn-sm"
                        aria-label="Supprimer"
                        onClick={() => {
                          setBanners(deletePromoBanner(b.id));
                          notifyToast("Bannière supprimée.");
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {subtab === "notifications" && (
        <div className="cs-grid-2">
          <section className="cs-card" style={{ display: "grid", gap: 14 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Diffuser une notification</h2>
                <p className="cs-card-sub">
                  S&apos;affiche instantanément sur la cloche d&apos;accueil et dans l&apos;historique utilisateur
                </p>
              </div>
            </div>

            <label className="cs-field">
              <span>Titre</span>
              <input
                className="cs-input"
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="Ex. Nouvelle mise à jour Cyenoo"
              />
            </label>

            <label className="cs-field">
              <span>Message</span>
              <textarea
                className="cs-textarea"
                value={notifMessage}
                onChange={(e) => setNotifMessage(e.target.value)}
                placeholder="Contenu de l'annonce destinée aux utilisateurs…"
              />
            </label>

            <button
              type="button"
              className="cs-btn cs-btn-primary"
              disabled={busy}
              onClick={() => void sendBroadcast()}
            >
              <Send size={16} />
              <span>Diffuser maintenant</span>
            </button>
          </section>

          <section className="cs-card" style={{ display: "grid", gap: 12 }}>
            <div className="cs-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="cs-card-title">Notifications récentes</h2>
                <p className="cs-card-sub">Suivi des alertes envoyées dans l&apos;application</p>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8, maxHeight: 380, overflowY: "auto" }}>
              {notifications.length === 0 ? (
                <p style={{ color: "var(--cs-muted)", fontSize: 13.5, textAlign: "center", padding: 24 }}>
                  Aucune notification envoyée.
                </p>
              ) : (
                notifications.slice(0, 20).map((n) => (
                  <div
                    key={n.id}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      padding: "10px 12px",
                      border: "1px solid var(--cs-border)",
                      borderRadius: 10,
                    }}
                  >
                    {n.is_read ? (
                      <Bell size={16} color="#64748b" style={{ marginTop: 2, flexShrink: 0 }} />
                    ) : (
                      <BellRing size={16} color="#0284c7" style={{ marginTop: 2, flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ display: "block", fontSize: 13.5 }}>{n.title}</strong>
                      <p style={{ margin: "2px 0 4px", fontSize: 12.5, color: "var(--cs-muted)" }}>
                        {n.message}
                      </p>
                      <span style={{ fontSize: 11.5, color: "var(--cs-muted)" }}>
                        {n.is_read ? "Lue" : "Non lue"} · {formatDateTime(n.created_at)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
