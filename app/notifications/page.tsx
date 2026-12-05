"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { createClient } from "@/lib/supabase/client";

type NotificationItem = {
  id: string;
  title: string;
  message: string | null;
  is_read: boolean;
  created_at: string;
};

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const sync = async () => {
      const s = createClient();
      const {
        data: { user },
      } = await s.auth.getUser();
      if (!active) return;
      if (!user) {
        setError("Session expirée. Reconnectez-vous.");
        setLoading(false);
        return;
      }
      const { data, error: e } = await s
        .from("notifications")
        .select("id,title,message,is_read,created_at")
        .order("created_at", { ascending: false })
        .limit(50);
      if (!active) return;
      if (e) setError(e.message);
      else setItems((data ?? []) as NotificationItem[]);
      setLoading(false);
    };
    void sync();
    const onStore = () => void sync();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cyenoo-test-mode-store-v1") void sync();
    };
    window.addEventListener("cyenoo-store-updated", onStore);
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.removeEventListener("cyenoo-store-updated", onStore);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  async function markRead(id: string) {
    const s = createClient();
    const { error: e } = await s.rpc("mark_notification_read", { p_notification_id: id });
    if (e) {
      setError(e.message);
      return;
    }
    setItems((x) => x.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Notifications</h1>
          </div>
        </div>

        {loading ? (
          <div className="sp-page-loading">
            <CyenooLoader size={52} />
          </div>
        ) : error ? (
          <section className="sp-section-card">
            <p className="sp-form-error">{error}</p>
          </section>
        ) : items.length === 0 ? (
          <section className="sp-section-card sp-empty-list">
            <div className="sp-empty-icon">
              <Bell size={22} strokeWidth={1.8} />
            </div>
            <strong>Aucune notification</strong>
            <span>Vos alertes apparaîtront ici.</span>
          </section>
        ) : (
          <section className="sp-notification-list">
            {items.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`sp-notification-row${item.is_read ? " read" : ""}`}
                onClick={() => !item.is_read && markRead(item.id)}
              >
                <span className={`sp-tx-icon${item.is_read ? " muted" : ""}`}>
                  {item.is_read ? (
                    <Bell size={18} strokeWidth={2} />
                  ) : (
                    <BellRing size={18} strokeWidth={2.3} />
                  )}
                </span>
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.message ?? ""}</small>
                  <small>{new Date(item.created_at).toLocaleString("fr-FR")}</small>
                </span>
              </button>
            ))}
          </section>
        )}
      </section>
    </AppShell>
  );
}
