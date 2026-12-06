"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  Bell,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  Send,
  User,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CardLineArtwork } from "@/components/ui/AmbientArtwork";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { PromoCarousel } from "@/components/ui/PromoCarousel";
import { createClient } from "@/lib/supabase/client";
import { useCyenooLanguage } from "@/lib/i18n";

type RecentTransaction = {
  id: string;
  description: string;
  amount: number | string;
  currency: string;
  status: string;
  created_at: string;
};

const statusLabels: Record<string, string> = {
  pending: "En attente",
  funded: "Payé & Bloqué",
  delivered: "Expédié",
  completed: "Libéré",
  disputed: "Litige",
  cancelled: "Remboursé",
};

const statusLabelsEn: Record<string, string> = {
  pending: "Pending",
  funded: "Paid & Locked",
  delivered: "Shipped",
  completed: "Released",
  disputed: "Dispute",
  cancelled: "Refunded",
};

function txTone(status: string) {
  if (status === "completed" || status === "delivered") return "green";
  if (status === "pending") return "amber";
  if (status === "disputed") return "rose";
  if (status === "cancelled") return "muted";
  return "";
}

function TxStatusIcon({ status }: { status: string }) {
  if (status === "completed" || status === "delivered") {
    return <CheckCircle2 size={19} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (status === "pending") {
    return <Clock size={19} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (status === "disputed") {
    return <AlertTriangle size={19} strokeWidth={2.2} aria-hidden="true" />;
  }
  return <ArrowLeftRight size={19} strokeWidth={2.2} aria-hidden="true" />;
}

function formatMoney(value: number, currency: string, en: boolean) {
  const formatted = new Intl.NumberFormat(en ? "en-US" : "fr-FR", {
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0));
  const code = (currency || "XOF").trim().toUpperCase();
  return code === "XOF" ? `${formatted} FCFA` : `${formatted} ${code}`;
}

export default function DashboardPage() {
  const router = useRouter();
  const { language } = useCyenooLanguage();
  const en = language === "en";

  const [wallet, setWallet] = useState<{ balance: number; locked_balance: number; currency: string } | null>(null);
  const [recent, setRecent] = useState<RecentTransaction[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [userName, setUserName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [error, setError] = useState("");
  const [loadingRecent, setLoadingRecent] = useState(true);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [selectedTx, setSelectedTx] = useState<RecentTransaction | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const supabase = createClient();
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !user) {
        setError(en ? "Session expired. Please sign in again." : "Session expirée. Reconnectez-vous.");
        setLoadingRecent(false);
        return;
      }

      const metadataName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
      setUserName(metadataName || (en ? "User" : "Utilisateur"));

      void Promise.resolve(supabase.rpc("check_auto_release_escrow")).catch(() => {});

      const [profileResult, walletResult, txResult, notifResult] = await Promise.all([
        supabase.rpc("get_my_profile"),
        supabase.rpc("get_my_wallet"),
        supabase
          .from("transactions")
          .select("id,description,amount,currency,status,created_at")
          .order("created_at", { ascending: false })
          .limit(3),
        supabase
          .from("notifications")
          .select("id,is_read")
          .eq("is_read", false),
      ]);

      if (!active) return;

      if (!profileResult.error) {
        const profile = Array.isArray(profileResult.data) ? profileResult.data[0] : profileResult.data;
        if (profile) {
          setUserName(profile.full_name || metadataName || (en ? "User" : "Utilisateur"));
          setAvatarUrl(profile.avatar_url || "");
        }
      }
      if (walletResult.error) setError(walletResult.error.message);
      else setWallet(walletResult.data);

      if (txResult.error) setError(txResult.error.message);
      else setRecent((txResult.data ?? []) as RecentTransaction[]);

      if (!notifResult.error && Array.isArray(notifResult.data)) {
        setUnreadCount(notifResult.data.length);
      }
      setLoadingRecent(false);
    };

    load();
    const onAvatarUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ url?: string }>;
      setAvatarUrl(custom.detail?.url || "");
    };
    const onStoreChanged = () => {
      if (active) void load();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cyenoo-test-mode-store-v1" && active) void load();
    };
    window.addEventListener("cyenoo-avatar-updated", onAvatarUpdated);
    window.addEventListener("safepay-avatar-updated", onAvatarUpdated);
    window.addEventListener("cyenoo-store-updated", onStoreChanged);
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.removeEventListener("cyenoo-avatar-updated", onAvatarUpdated);
      window.removeEventListener("safepay-avatar-updated", onAvatarUpdated);
      window.removeEventListener("cyenoo-store-updated", onStoreChanged);
      window.removeEventListener("storage", onStorage);
    };
  }, [en]);

  useEffect(() => {
    if (!selectedTx) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedTx(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedTx]);

  const currency = wallet?.currency || "XOF";

  async function toggleBalance() {
    setError("");
    if (balanceVisible) {
      setBalanceVisible(false);
      return;
    }
    setBiometricBusy(true);
    try {
      const supabase = createClient();
      const auth = supabase.auth as any;
      if (typeof auth.signInWithPasskey === "function") {
        const { error: passkeyError } = await auth.signInWithPasskey();
        if (passkeyError) throw passkeyError;
      }
      setBalanceVisible(true);
      try {
        sessionStorage.setItem("cyenoo-biometric-unlocked", "1");
      } catch {}
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : en
            ? "Biometric verification failed."
            : "La vérification biométrique a échoué."
      );
    } finally {
      setBiometricBusy(false);
    }
  }

  return (
    <AppShell>
      <section className="sp-page sp-page-home">
        <div className="sp-home-topbar">
          <div className="sp-dashboard-greeting">
            <div className="sp-dashboard-avatar">
              {avatarUrl ? (
                <img src={avatarUrl} alt={en ? "Profile photo" : "Photo de profil"} onError={() => setAvatarUrl("")} />
              ) : (
                <User size={18} strokeWidth={2.1} aria-hidden="true" />
              )}
            </div>
            <p className="sp-eyebrow" style={{ textTransform: "none", letterSpacing: 0 }}>
              {en ? "Hello" : "Bonjour"}
              {userName ? `, ${userName}` : ""}
            </p>
          </div>

          <button
            type="button"
            className="sp-notif-top-btn"
            onClick={() => router.push("/notifications")}
            aria-label={en ? "Notifications" : "Notifications"}
            title={en ? "Notifications" : "Notifications"}
          >
            <Bell size={20} strokeWidth={2.2} aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="sp-notif-badge" aria-label={`${unreadCount} non lues`}>
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>
        </div>

        <h1 className="sp-title">{en ? "Your money, made simple." : "Votre argent, simplement."}</h1>

        <div className="sp-home-layout">
          <div className="sp-home-primary">
            <section className="sp-balance-card" aria-label={en ? "Wallet balance" : "Solde du portefeuille"}>
              <CardLineArtwork />
              <div className="sp-balance-top">
                <span>{en ? "Total balance" : "Solde total"}</span>
                <button
                  type="button"
                  className="sp-eye"
                  aria-label={balanceVisible ? (en ? "Hide balance" : "Masquer le solde") : en ? "Show balance" : "Afficher le solde"}
                  aria-pressed={balanceVisible}
                  onClick={toggleBalance}
                  disabled={biometricBusy}
                >
                  {balanceVisible ? <Eye size={19} strokeWidth={2.2} /> : <EyeOff size={19} strokeWidth={2.2} />}
                </button>
              </div>
              <div className="sp-total tabular-nums">
                {balanceVisible
                  ? wallet
                    ? formatMoney(Number(wallet.balance) + Number(wallet.locked_balance), currency, en)
                    : "—"
                  : "••••••"}
              </div>
              <div className="sp-balance-meta">
                <div>
                  <span>{en ? "Available" : "Disponible"}</span>
                  <strong className="tabular-nums">
                    {balanceVisible ? (wallet ? formatMoney(Number(wallet.balance), currency, en) : "—") : "••••"}
                  </strong>
                </div>
                <div>
                  <span>{en ? "In escrow" : "Sécurisé"}</span>
                  <strong className="tabular-nums">
                    {balanceVisible ? (wallet ? formatMoney(Number(wallet.locked_balance), currency, en) : "—") : "••••"}
                  </strong>
                </div>
              </div>
            </section>

            <section className="sp-quick-actions" aria-label={en ? "Quick actions" : "Actions rapides"}>
              <button type="button" className="sp-action" onClick={() => router.push("/wallet/deposit")}>
                <span className="sp-action-icon green">
                  <Plus size={24} strokeWidth={2.5} aria-hidden="true" />
                </span>
                <span>{en ? "Top up" : "Recharger"}</span>
              </button>
              <button type="button" className="sp-action" onClick={() => router.push("/transactions/new")}>
                <span className="sp-action-icon blue">
                  <Send size={21} strokeWidth={2.4} aria-hidden="true" />
                </span>
                <span>{en ? "Send" : "Envoyer"}</span>
              </button>
              <button type="button" className="sp-action" onClick={() => router.push("/transactions")}>
                <span className="sp-action-icon violet">
                  <ArrowDownLeft size={24} strokeWidth={2.5} aria-hidden="true" />
                </span>
                <span>{en ? "Receive" : "Recevoir"}</span>
              </button>
              <button type="button" className="sp-action" onClick={() => router.push("/services")}>
                <span className="sp-action-icon orange">
                  <LayoutGrid size={21} strokeWidth={2.4} aria-hidden="true" />
                </span>
                <span>{en ? "Services" : "Services"}</span>
              </button>
            </section>
          </div>

          <div className="sp-home-secondary">
            <PromoCarousel en={en} />

            <section className="sp-recent-lower" aria-label={en ? "Recent activity" : "Activité récente"}>
              <div className="sp-section-head">
                <h2 className="sp-open-heading">{en ? "Recent activity" : "Activité récente"}</h2>
                <button
                  className="sp-section-add"
                  type="button"
                  onClick={() => router.push("/transactions/new")}
                  aria-label={en ? "New transfer" : "Nouvel envoi"}
                  title={en ? "New transfer" : "Nouvel envoi"}
                >
                  <Plus size={20} strokeWidth={2.6} aria-hidden="true" />
                </button>
              </div>
              {loadingRecent ? (
                <div className="sp-page-loading" style={{ minHeight: 88 }}>
                  <CyenooLoader size={46} />
                </div>
              ) : recent.length === 0 ? (
                <div className="sp-empty-state">
                  <div className="sp-empty-icon">
                    <Wallet size={22} strokeWidth={2.1} aria-hidden="true" />
                  </div>
                  <strong>{en ? "No activity yet" : "Aucune opération"}</strong>
                  <span>{en ? "Your transfers will appear here." : "Vos envois et réceptions apparaîtront ici."}</span>
                </div>
              ) : (
                <div className="sp-transaction-list">
                  {recent.map((tx) => {
                    const tone = txTone(tx.status);
                    return (
                      <button
                        type="button"
                        className="sp-transaction-row"
                        key={tx.id}
                        onClick={() => setSelectedTx(tx)}
                      >
                        <span className={`sp-tx-icon${tone ? ` ${tone}` : ""}`}>
                          <TxStatusIcon status={tx.status} />
                        </span>
                        <span className="sp-tx-main">
                          <strong>{tx.description}</strong>
                          <small>
                            {new Date(tx.created_at).toLocaleDateString(en ? "en-US" : "fr-FR", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </small>
                        </span>
                        <span className="sp-tx-side">
                          <strong className="tabular-nums">{formatMoney(Number(tx.amount), tx.currency, en)}</strong>
                          <small className={`sp-status sp-status-${tx.status}`}>
                            {en ? (statusLabelsEn[tx.status] ?? tx.status) : (statusLabels[tx.status] ?? tx.status)}
                          </small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>

        {error && (
          <p className="sp-error" role="alert">
            {error}
          </p>
        )}
      </section>

      {selectedTx && (
        <div
          className="sp-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={selectedTx.description}
          onClick={() => setSelectedTx(null)}
        >
          <div className="sp-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sp-sheet-handle" aria-hidden="true" />
            <div className="sp-sheet-head">
              <span className={`sp-tx-icon${txTone(selectedTx.status) ? ` ${txTone(selectedTx.status)}` : ""}`}>
                <TxStatusIcon status={selectedTx.status} />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3>{selectedTx.description}</h3>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
                  <span className={`sp-status sp-status-${selectedTx.status}`}>
                    {en ? (statusLabelsEn[selectedTx.status] ?? selectedTx.status) : (statusLabels[selectedTx.status] ?? selectedTx.status)}
                  </span>
                  <small className="sp-muted">
                    {new Date(selectedTx.created_at).toLocaleDateString(en ? "en-US" : "fr-FR", {
                      day: "2-digit",
                      month: "long",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </small>
                </div>
              </div>
            </div>

            <div className="sp-sheet-amount">
              <span>{en ? "Transaction amount" : "Montant"}</span>
              <strong className="tabular-nums">{formatMoney(Number(selectedTx.amount), selectedTx.currency, en)}</strong>
            </div>

            <div className="sp-sheet-actions">
              <button type="button" className="sp-secondary-button" onClick={() => setSelectedTx(null)}>
                {en ? "Close" : "Fermer"}
              </button>
              <button
                type="button"
                className="safepay-primary"
                onClick={() => {
                  const targetId = selectedTx.id;
                  setSelectedTx(null);
                  router.push(`/transactions/${targetId}`);
                }}
              >
                {en ? "View details" : "Voir les détails"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
