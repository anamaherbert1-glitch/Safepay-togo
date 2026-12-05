"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpFromLine,
  Bell,
  BookOpen,
  Eye,
  EyeOff,
  FileSearch,
  Image as ImageIcon,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  Menu,
  Percent,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sliders,
  Trash2,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AdminStyles from "./AdminStyles";
import FinanceCommission from "./FinanceCommission";
import AdminSettings from "./AdminSettings";
import AdminOverviewCharts from "./AdminOverviewCharts";
import { AmbientArtwork } from "@/components/ui/AmbientArtwork";
import {
  PromoBanner,
  addPromoBanner,
  deletePromoBanner,
  loadPromoBanners,
  togglePromoBanner,
} from "@/lib/promoBanners";

type Row = Record<string, any>;
type Module =
  | "overview"
  | "users"
  | "transactions"
  | "wallets"
  | "ledger"
  | "deposits"
  | "withdrawals"
  | "disputes"
  | "support"
  | "notifications"
  | "revenue"
  | "finance"
  | "banners"
  | "settings"
  | "features"
  | "security"
  | "admins"
  | "audit";

type Dialog =
  | { kind: "withdrawal"; row: Row }
  | { kind: "notify"; row: Row }
  | { kind: "user-status"; row: Row }
  | { kind: "dispute"; row: Row }
  | null;

const modules: { id: Module; label: string; subtitle: string; Icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Vue générale", subtitle: "Pilotage Cyenoo", Icon: LayoutDashboard },
  { id: "users", label: "Utilisateurs", subtitle: "Comptes & activité", Icon: Users },
  { id: "transactions", label: "Transactions", subtitle: "Flux financiers", Icon: ArrowLeftRight },
  { id: "wallets", label: "Wallets", subtitle: "Soldes", Icon: Wallet },
  { id: "ledger", label: "Ledger", subtitle: "Journal financier", Icon: BookOpen },
  { id: "deposits", label: "Dépôts", subtitle: "Recharges", Icon: ArrowDownToLine },
  { id: "withdrawals", label: "Retraits", subtitle: "Payouts", Icon: ArrowUpFromLine },
  { id: "disputes", label: "Litiges", subtitle: "Médiation", Icon: ShieldAlert },
  { id: "support", label: "Support", subtitle: "Tickets", Icon: LifeBuoy },
  { id: "notifications", label: "Notifications", subtitle: "Alertes", Icon: Bell },
  { id: "revenue", label: "Revenus", subtitle: "Performance", Icon: TrendingUp },
  { id: "finance", label: "Commissions", subtitle: "Frais & règles", Icon: Percent },
  { id: "banners", label: "Publicités", subtitle: "Bannières accueil", Icon: ImageIcon },
  { id: "settings", label: "Paramètres", subtitle: "Préférences", Icon: Settings },
  { id: "features", label: "Fonctionnalités", subtitle: "Activation", Icon: Sliders },
  { id: "security", label: "Sécurité", subtitle: "Contrôles", Icon: Lock },
  { id: "admins", label: "Administrateurs", subtitle: "Accès", Icon: UserCog },
  { id: "audit", label: "Audit logs", subtitle: "Traçabilité", Icon: FileSearch },
];

const DEFAULT_FLAGS = [
  { key: "deposits_enabled", label: "Dépôts", description: "Autoriser les recharges wallet" },
  { key: "withdrawals_enabled", label: "Retraits", description: "Autoriser les payouts" },
  { key: "transfers_enabled", label: "Transferts", description: "Paiements P2P protégés" },
  { key: "disputes_enabled", label: "Litiges", description: "Ouverture de litiges" },
  { key: "notifications_enabled", label: "Notifications", description: "Alertes in-app" },
  { key: "maintenance_mode", label: "Mode maintenance", description: "Suspendre les opérations" },
];

const money = (v: any) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
    maximumFractionDigits: 0,
  }).format(Number(v ?? 0));

const date = (v: any) =>
  v
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(v)
      )
    : "—";

function CyenooMark({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <ellipse
        cx="60"
        cy="68"
        rx="46"
        ry="16"
        fill="none"
        stroke="rgba(255,255,255,.35)"
        strokeWidth="3.5"
        transform="rotate(-26 60 68)"
      />
      <path
        d="M82 26c-20-12-48-8-60 12-13 20-9 46 12 58 18 11 42 9 56-4"
        fill="none"
        stroke="#fff"
        strokeWidth="15"
        strokeLinecap="round"
      />
      <rect x="46" y="58" width="10" height="20" rx="2.5" fill="#fff" />
      <rect x="59" y="48" width="10" height="30" rx="2.5" fill="#fff" />
      <rect x="72" y="38" width="10" height="40" rx="2.5" fill="#fff" />
      <rect x="85" y="28" width="10" height="50" rx="2.5" fill="#fff" />
    </svg>
  );
}

export default function AdminDashboardLegacy() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [module, setModule] = useState<Module>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [stats, setStats] = useState<Row>({});
  const [rows, setRows] = useState<Row[]>([]);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [choice, setChoice] = useState("completed");
  const [text, setText] = useState("");
  const [banners, setBanners] = useState<PromoBanner[]>([]);
  const [bannerTitle, setBannerTitle] = useState("");
  const [bannerSubtitle, setBannerSubtitle] = useState("");
  const [bannerImageUrl, setBannerImageUrl] = useState("");
  const [bannerHref, setBannerHref] = useState("/transactions/new");
  const supabase = useMemo(() => createClient(), []);

  const rpc = useCallback(
    async (name: string, args: Record<string, any> = {}) => {
      const r = await supabase.rpc(name, args);
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
    [supabase]
  );

  useEffect(() => {
    (async () => {
      try {
        setAllowed(!!(await rpc("is_admin")));
      } catch (e: any) {
        setError(e.message || "Accès refusé");
        setAllowed(false);
      } finally {
        setReady(true);
      }
    })();
  }, [rpc]);

  const loadFlags = useCallback(async () => {
    const { data, error: qErr } = await supabase.from("feature_flags").select("key,enabled");
    if (qErr) throw new Error(qErr.message);
    const map: Record<string, boolean> = {};
    DEFAULT_FLAGS.forEach((f) => {
      map[f.key] = false;
    });
    (data || []).forEach((row: any) => {
      map[row.key] = !!row.enabled;
    });
    setFlags(map);
  }, [supabase]);

  const load = useCallback(async () => {
    if (!allowed) return;
    setBusy(true);
    setError("");
    try {
      if (module === "overview" || module === "revenue") {
        setStats((await rpc("admin_dashboard_stats")) || {});
        setRows([]);
      } else if (module === "users") {
        const d = await rpc("admin_list_users", {
          p_search: search || null,
          p_limit: 100,
          p_offset: 0,
        });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "transactions") {
        const d = await rpc("admin_list_transactions", {
          p_status: null,
          p_limit: 100,
          p_offset: 0,
        });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "wallets") {
        const d = await rpc("admin_list_wallets", { p_limit: 100, p_offset: 0 });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "ledger") {
        const d = await rpc("admin_list_ledger", { p_limit: 100, p_offset: 0 });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "deposits") {
        const d = await rpc("admin_list_deposits", { p_status: null, p_limit: 100, p_offset: 0 });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "withdrawals") {
        const d = await rpc("admin_list_withdrawals", {
          p_status: null,
          p_limit: 100,
          p_offset: 0,
        });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "disputes") {
        const d = await rpc("admin_list_disputes", { p_status: null, p_limit: 100, p_offset: 0 });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "support") {
        const d = await rpc("admin_list_support_tickets", {
          p_status: null,
          p_limit: 100,
          p_offset: 0,
        });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "admins") {
        const d = await rpc("admin_list_admin_users");
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "audit") {
        const d = await rpc("admin_list_audit_logs", { p_limit: 100, p_offset: 0 });
        setRows(Array.isArray(d) ? d : d?.items || []);
      } else if (module === "features") {
        await loadFlags();
        setRows([]);
      } else if (module === "banners") {
        setBanners(loadPromoBanners(false));
        setRows([]);
      } else setRows([]);
    } catch (e: any) {
      setError(e.message || "Erreur de chargement");
      setRows([]);
    } finally {
      setBusy(false);
    }
  }, [allowed, module, rpc, search, loadFlags]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  async function toggleFlag(key: string, enabled: boolean) {
    setActionBusy(true);
    try {
      await rpc("admin_set_feature_flag", {
        p_key: key,
        p_enabled: enabled,
        p_reason: "Dashboard Admin Cyenoo",
      });
      setFlags((p) => ({ ...p, [key]: enabled }));
      setToast(`Option « ${key} » ${enabled ? "activée" : "désactivée"}.`);
    } catch (e: any) {
      setError(e.message || "Impossible de modifier ce paramètre");
    } finally {
      setActionBusy(false);
    }
  }

  async function runDialogAction() {
    if (!dialog) return;
    setActionBusy(true);
    try {
      if (dialog.kind === "withdrawal") {
        await rpc("admin_update_withdrawal_status", {
          p_withdrawal_id: dialog.row.id,
          p_status: choice,
          p_reason: text || "Admin Cyenoo",
        });
        setToast("Retrait mis à jour.");
      } else if (dialog.kind === "notify") {
        if (!text.trim()) throw new Error("Message requis");
        await rpc("admin_send_notification", {
          p_user_id: dialog.row.id,
          p_title: "Message Cyenoo",
          p_message: text.trim(),
        });
        setToast("Notification envoyée.");
      } else if (dialog.kind === "user-status") {
        const next = !(dialog.row.is_active ?? true);
        await rpc("admin_set_account_status", {
          p_user_id: dialog.row.id,
          p_is_active: next,
          p_reason: text || (next ? "Réactivation" : "Suspension"),
        });
        setToast(next ? "Compte réactivé." : "Compte suspendu.");
      } else if (dialog.kind === "dispute") {
        if (!text.trim()) throw new Error("Justification requise");
        await rpc("admin_resolve_dispute", {
          p_dispute_id: dialog.row.id,
          p_resolution: text.trim(),
          p_resolution_action: choice,
        });
        setToast("Litige résolu.");
      }
      setDialog(null);
      setText("");
      await load();
    } catch (e: any) {
      setError(e.message || "Action impossible");
    } finally {
      setActionBusy(false);
    }
  }

  if (!ready) {
    return (
      <main className="adm-app">
        <AdminStyles />
        <div className="adm-loading">Chargement Cyenoo Admin…</div>
      </main>
    );
  }

  if (!allowed) {
    return (
      <main className="adm-app">
        <AdminStyles />
        <div className="adm-loading" style={{ flexDirection: "column", gap: 12 }}>
          <div className="adm-logo" style={{ display: "grid", placeItems: "center" }}>
            <CyenooMark size={28} />
          </div>
          <h2 style={{ margin: 0 }}>Cyenoo Admin</h2>
          <p style={{ color: "#8398ad" }}>Connexion sécurisée au centre de pilotage.</p>
          <p className="adm-error">{error || "Accès administrateur requis."}</p>
          <button type="button" className="adm-primary" onClick={() => router.push("/dashboard")}>
            <ArrowLeft size={16} />
            <span>Retour à Cyenoo</span>
          </button>
        </div>
      </main>
    );
  }

  const active = modules.find((m) => m.id === module)!;
  const columns = rows.length ? Object.keys(rows[0]).slice(0, 7) : [];
  const showTable = ![
    "overview",
    "finance",
    "revenue",
    "banners",
    "settings",
    "features",
    "security",
  ].includes(module);
  const actionModules = ["withdrawals", "users", "disputes"].includes(module);

  return (
    <main className="adm-app">
      <AdminStyles />
      <AmbientArtwork variant="admin" />
      <aside className={`adm-sidebar${sidebarOpen ? " open" : ""}`}>
        <div className="adm-brand">
          <div className="adm-brand-mark" style={{ padding: 6 }}>
            <CyenooMark size={30} />
          </div>
          <div>
            <strong>Cyenoo</strong>
            <span>ADMIN</span>
          </div>
        </div>
        <nav>
          {modules.map(({ id, label, Icon }) => (
            <button
              type="button"
              key={id}
              className={module === id ? "active" : ""}
              onClick={() => {
                setModule(id);
                setSidebarOpen(false);
              }}
            >
              <Icon size={21} strokeWidth={module === id ? 2.65 : 2.35} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="adm-side-footer">
          <button type="button" className="adm-secondary" onClick={() => router.push("/dashboard")}>
            <ArrowLeft size={22} strokeWidth={2.5} />
            <span>Retour à Cyenoo</span>
          </button>
        </div>
      </aside>

      <section className="adm-main">
        <header className="adm-header">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="adm-mobile-toggle"
              aria-label="Menu"
              onClick={() => setSidebarOpen((v) => !v)}
            >
              {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div className="adm-heading">
              <span className="adm-eyebrow">{active.subtitle}</span>
              <h1>{active.label}</h1>
            </div>
          </div>
          <div className="adm-header-right">
            <button type="button" className="adm-refresh" onClick={() => void load()} disabled={busy}>
              <RefreshCw size={15} strokeWidth={2} />
              <span>Actualiser</span>
            </button>
          </div>
        </header>

        {toast && <div className="adm-toast">{toast}</div>}
        {error && <div className="adm-error">{error}</div>}

        {module === "overview" && (
          <div className="adm-hero">
            <AdminOverviewCharts />
            <div className="adm-quick">
              <button type="button" className="adm-primary" onClick={() => setModule("withdrawals")}>
                <ArrowUpFromLine size={16} />
                <span>Traiter les retraits</span>
              </button>
              <button type="button" className="adm-secondary" onClick={() => setModule("disputes")}>
                <ShieldAlert size={16} />
                <span>Voir les litiges</span>
              </button>
              <button type="button" className="adm-secondary" onClick={() => setModule("users")}>
                <Users size={16} />
                <span>Utilisateurs</span>
              </button>
              <button type="button" className="adm-secondary" onClick={() => setModule("features")}>
                <Sliders size={16} />
                <span>Fonctionnalités</span>
              </button>
            </div>
          </div>
        )}

        {module === "revenue" && (
          <div className="adm-hero">
            <div className="adm-heading" style={{ marginBottom: 16 }}>
              <h2>Revenus Cyenoo</h2>
            </div>
            <div className="adm-kpis">
              {[
                ["Volume total", stats.transactions_volume_total ?? stats.volume_total ?? stats.total_volume, true],
                ["Frais collectés", stats.commission_revenue_total ?? stats.fees_total ?? stats.total_fees, true],
                ["Portefeuilles bloqués", stats.wallets_total_locked, true],
              ].map(([label, value, isMoney]) => (
                <div className="adm-kpi" key={String(label)}>
                  <div className="adm-kpi-top">
                    <span>{label}</span>
                  </div>
                  <strong className="tabular-nums">
                    {isMoney ? money(value) : value ?? "—"}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {module === "finance" && (
          <div className="adm-hero">
            <FinanceCommission />
          </div>
        )}
        {module === "banners" && (
          <div className="adm-content">
            <div className="adm-panel" style={{ padding: 20, marginBottom: 18 }}>
              <div className="adm-panel-head" style={{ padding: "0 0 14px" }}>
                <div>
                  <span>NOUVELLE BANNIÈRE</span>
                  <h3>Ajouter une image publicitaire</h3>
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!bannerTitle.trim() || !bannerImageUrl.trim()) {
                    setError("Renseignez un titre et une image.");
                    return;
                  }
                  const updated = addPromoBanner({
                    title: bannerTitle,
                    subtitle: bannerSubtitle,
                    image_url: bannerImageUrl,
                    href: bannerHref,
                  });
                  setBanners(updated);
                  setBannerTitle("");
                  setBannerSubtitle("");
                  setBannerImageUrl("");
                  setToast("Image ajoutée au carrousel d'accueil.");
                }}
                style={{ display: "grid", gap: 12 }}
              >
                <div className="adm-settings-grid">
                  <label className="adm-modal-label" style={{ marginTop: 0 }}>
                    Titre
                    <input
                      value={bannerTitle}
                      onChange={(e) => setBannerTitle(e.target.value)}
                      placeholder="Ex. Paiements sans frais ce week-end"
                      required
                    />
                  </label>
                  <label className="adm-modal-label" style={{ marginTop: 0 }}>
                    Destination au clic
                    <select value={bannerHref} onChange={(e) => setBannerHref(e.target.value)}>
                      <option value="/transactions/new">Envoyer de l&apos;argent</option>
                      <option value="/wallet/deposit">Recharger le wallet</option>
                      <option value="/transactions">Transactions</option>
                      <option value="/services">Services</option>
                    </select>
                  </label>
                </div>
                <label className="adm-modal-label" style={{ marginTop: 0 }}>
                  Sous-titre (optionnel)
                  <input
                    value={bannerSubtitle}
                    onChange={(e) => setBannerSubtitle(e.target.value)}
                    placeholder="Courte description affichée sur la bannière"
                  />
                </label>
                <div className="adm-settings-grid">
                  <label className="adm-modal-label" style={{ marginTop: 0 }}>
                    URL de l&apos;image
                    <input
                      value={bannerImageUrl}
                      onChange={(e) => setBannerImageUrl(e.target.value)}
                      placeholder="https://... ou /banners/promo_instant.jpg"
                      required
                    />
                  </label>
                  <label className="adm-modal-label" style={{ marginTop: 0 }}>
                    Ou importer un fichier image
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === "string") setBannerImageUrl(reader.result);
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                </div>
                <div>
                  <button type="submit" className="adm-primary">
                    <Plus size={16} />
                    <span>Publier dans l&apos;accueil</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="adm-panel" style={{ padding: 20 }}>
              <div className="adm-panel-head" style={{ padding: "0 0 14px" }}>
                <div>
                  <span>CARROUSEL ACTIF ({banners.filter((b) => b.active).length})</span>
                  <h3>Images publicitaires</h3>
                </div>
              </div>
              <div style={{ display: "grid", gap: 12 }}>
                {banners.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "120px 1fr auto",
                      alignItems: "center",
                      gap: 14,
                      padding: 12,
                      borderRadius: 14,
                      background: "var(--adm-surface-2)",
                      border: "1px solid var(--adm-border)",
                      opacity: b.active ? 1 : 0.6,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={b.image_url}
                      alt={b.title}
                      referrerPolicy="no-referrer"
                      style={{
                        width: 120,
                        height: 68,
                        objectFit: "cover",
                        borderRadius: 10,
                        display: "block",
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: 14 }}>{b.title}</strong>
                      <small style={{ color: "var(--adm-muted)", display: "block", marginTop: 3 }}>
                        {b.subtitle || b.href || "—"}
                      </small>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="adm-secondary"
                        onClick={() => {
                          setBanners(togglePromoBanner(b.id));
                          setToast(b.active ? "Bannière masquée." : "Bannière activée.");
                        }}
                        title={b.active ? "Masquer" : "Afficher"}
                      >
                        {b.active ? <EyeOff size={15} /> : <Eye size={15} />}
                        <span>{b.active ? "Masquer" : "Activer"}</span>
                      </button>
                      <button
                        type="button"
                        className="adm-secondary"
                        style={{ color: "#fda4af" }}
                        onClick={() => {
                          setBanners(deletePromoBanner(b.id));
                          setToast("Bannière supprimée.");
                        }}
                        title="Supprimer"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
        {module === "settings" && (
          <div className="adm-hero">
            <AdminSettings />
          </div>
        )}

        {module === "features" && (
          <div className="adm-hero">
            <div className="adm-heading">
              <span className="adm-eyebrow">FONCTIONNALITÉS</span>
              <h2>Contrôle des services</h2>
            </div>
            <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
              {DEFAULT_FLAGS.map((f) => {
                const on = !!flags[f.key];
                return (
                  <div
                    key={f.key}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 16,
                      padding: "14px 16px",
                      borderRadius: 12,
                      border: "1px solid var(--adm-border)",
                      background: "var(--adm-surface-2)",
                    }}
                  >
                    <div>
                      <strong>{f.label}</strong>
                      <div style={{ color: "var(--adm-muted)", fontSize: 13 }}>{f.description}</div>
                    </div>
                    <button
                      type="button"
                      className={on ? "adm-primary" : "adm-secondary"}
                      disabled={actionBusy}
                      onClick={() => void toggleFlag(f.key, !on)}
                    >
                      {on ? "Activé" : "Désactivé"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {module === "security" && (
          <div className="adm-hero">
            <div className="adm-heading">
              <h2>Sécurité</h2>
              <p>Contrôles d&apos;accès et journaux d&apos;administration Cyenoo.</p>
            </div>
          </div>
        )}

        {module === "users" && (
          <div className="adm-data-toolbar">
            <input
              className="adm-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un utilisateur…"
            />
            <button type="button" className="adm-primary" onClick={() => void load()} disabled={busy}>
              Chercher
            </button>
          </div>
        )}

        {showTable && (
          <div className="adm-table-wrap">
            {busy ? (
              <div className="adm-empty">Chargement…</div>
            ) : rows.length === 0 ? (
              <div className="adm-empty">Aucune donnée.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c}>{c.replace(/_/g, " ")}</th>
                    ))}
                    {actionModules && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.id || r.user_id || i}>
                      {columns.map((c) => (
                        <td key={c}>
                          {/amount|balance|volume|fee/i.test(c)
                            ? money(r[c])
                            : /created_at|updated_at/i.test(c)
                              ? date(r[c])
                              : r[c] == null || r[c] === ""
                                ? "—"
                                : typeof r[c] === "object"
                                  ? JSON.stringify(r[c])
                                  : String(r[c])}
                        </td>
                      ))}
                      {module === "withdrawals" && (
                        <td>
                          <button
                            type="button"
                            className="adm-secondary"
                            onClick={() => {
                              setChoice("completed");
                              setText("");
                              setDialog({ kind: "withdrawal", row: r });
                            }}
                          >
                            Traiter
                          </button>
                        </td>
                      )}
                      {module === "disputes" && (
                        <td>
                          <button
                            type="button"
                            className="adm-secondary"
                            onClick={() => {
                              setChoice("refund_buyer");
                              setText("");
                              setDialog({ kind: "dispute", row: r });
                            }}
                          >
                            Résoudre
                          </button>
                        </td>
                      )}
                      {module === "users" && (
                        <td style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <button
                            type="button"
                            className="adm-secondary"
                            onClick={() => {
                              setText("");
                              setDialog({ kind: "notify", row: r });
                            }}
                          >
                            Notifier
                          </button>
                          <button
                            type="button"
                            className="adm-secondary"
                            onClick={() => {
                              setText("");
                              setDialog({ kind: "user-status", row: r });
                            }}
                          >
                            {(r.is_active ?? true) ? "Suspendre" : "Activer"}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      {dialog && (
        <div
          className="adm-modal-backdrop"
          onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}
        >
          <div className="adm-modal">
            <div className="adm-modal-head">
              <div>
                <span>ACTION ADMIN</span>
                <h3>
                  {dialog.kind === "withdrawal"
                    ? "Traitement du retrait"
                    : dialog.kind === "notify"
                      ? "Notifier"
                      : dialog.kind === "dispute"
                        ? "Résolution du litige"
                        : (dialog.row.is_active ?? true)
                          ? "Suspendre"
                          : "Réactiver"}
                </h3>
              </div>
              <button type="button" onClick={() => setDialog(null)} aria-label="Fermer">
                <X size={18} strokeWidth={2} />
              </button>
            </div>
            <div className="adm-modal-body">
              <div className="adm-modal-context">
                <b>{dialog.row.full_name || dialog.row.name || dialog.row.phone || dialog.row.id}</b>
                <small>{dialog.row.phone || dialog.row.status || dialog.row.id}</small>
              </div>
              {dialog.kind === "withdrawal" && (
                <label className="adm-modal-label">
                  Statut
                  <select value={choice} onChange={(e) => setChoice(e.target.value)}>
                    <option value="processing">En cours</option>
                    <option value="completed">Validé</option>
                    <option value="failed">Échoué</option>
                    <option value="cancelled">Annulé</option>
                  </select>
                </label>
              )}
              {dialog.kind === "dispute" && (
                <label className="adm-modal-label">
                  Décision
                  <select value={choice} onChange={(e) => setChoice(e.target.value)}>
                    <option value="refund_buyer">Rembourser l&apos;expéditeur</option>
                    <option value="release_seller">Libérer au destinataire</option>
                  </select>
                </label>
              )}
              <label className="adm-modal-label">
                {dialog.kind === "notify" ? "Message" : "Justification"}
                <textarea value={text} onChange={(e) => setText(e.target.value)} />
              </label>
            </div>
            <div className="adm-modal-foot">
              <button type="button" className="ghost" onClick={() => setDialog(null)}>
                Annuler
              </button>
              <button
                type="button"
                className="adm-primary"
                disabled={
                  actionBusy ||
                  ((dialog.kind === "notify" || dialog.kind === "dispute") && !text.trim())
                }
                onClick={() => void runDialogAction()}
              >
                {actionBusy ? "Traitement…" : "Confirmer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
