"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  LayoutDashboard,
  Lock,
  Megaphone,
  Menu,
  RefreshCw,
  Settings,
  ShieldAlert,
  Unlock,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AdminGrowthSection } from "./AdminGrowthSection";
import { AdminMediationSection } from "./AdminMediationSection";
import { AdminOperationsSection } from "./AdminOperationsSection";
import { AdminOverviewSection } from "./AdminOverviewSection";
import { AdminSystemSection } from "./AdminSystemSection";
import type {
  AdminAuditLog,
  AdminDisbursementItem,
  AdminDisputeItem,
  AdminFeatureFlag,
  AdminFeeSettings,
  AdminLedgerItem,
  AdminNotificationItem,
  AdminOverviewStats,
  AdminRechargeItem,
  AdminSection,
  AdminSupportTicket,
  AdminTxItem,
  AdminUserItem,
  TimeseriesPoint,
} from "./types";

const CREATOR_PIN_KEY = "cyenoo-creator-pin";
const CREATOR_LOCKED_KEY = "cyenoo-creator-locked";

const EMPTY_STATS: AdminOverviewStats = {
  users_count: 0,
  transactions_count: 0,
  open_disputes: 0,
  open_tickets: 0,
  pending_withdrawals: 0,
  volume_total: 0,
  commissions_total: 0,
  escrow_locked: 0,
  wallet_balance: 0,
};

const EMPTY_FEES: AdminFeeSettings = {
  commission_percent: 3,
  commission_fixed: 0,
  fee_payer: "seller",
  minimum_fee: 0,
  maximum_fee: null,
  version: 2,
};

const SECTION_TITLES: Record<AdminSection, string> = {
  overview: "Vue générale",
  operations: "Opérations",
  mediation: "Litiges & Support",
  growth: "Publicités & Annonces",
  system: "Système & Frais",
};

export function AdminCreatorShell() {
  const [section, setSection] = useState<AdminSection>("overview");
  const [subtabHint, setSubtabHint] = useState<string | undefined>(undefined);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Creator Studio Lock state
  const [creatorPin, setCreatorPin] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [authMessage, setAuthMessage] = useState("Vérification de votre accès administrateur…");
  const [locked, setLocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");

  // Live data state
  const [days, setDays] = useState(14);
  const [stats, setStats] = useState<AdminOverviewStats>(EMPTY_STATS);
  const [series, setSeries] = useState<TimeseriesPoint[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [transactions, setTransactions] = useState<AdminTxItem[]>([]);
  const [rechargements, setRechargements] = useState<AdminRechargeItem[]>([]);
  const [disbursements, setDisbursements] = useState<AdminDisbursementItem[]>([]);
  const [enterpriseBalance, setEnterpriseBalance] = useState(0);
  const [ledger, setLedger] = useState<AdminLedgerItem[]>([]);
  const [disputes, setDisputes] = useState<AdminDisputeItem[]>([]);
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [flags, setFlags] = useState<AdminFeatureFlag[]>([]);
  const [feeSettings, setFeeSettings] = useState<AdminFeeSettings>(EMPTY_FEES);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);

  const notifyToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
  }, []);

  useEffect(() => {
    let active = true;
    const s = createClient();
    const verifyAccess = async () => {
      const { data: sessionData, error: sessionError } = await s.auth.getSession();
      if (!active) return;
      if (sessionError || !sessionData.session) {
        setAuthMessage("Connectez-vous avec un compte administrateur Cyenoo.");
        setAuthReady(true);
        return;
      }
      const { data: isAdmin, error: adminError } = await s.rpc("is_admin");
      if (!active) return;
      if (adminError || isAdmin !== true) {
        setAuthMessage("Ce compte ne dispose pas des droits administrateur.");
        setAuthReady(true);
        return;
      }
      setAuthorized(true);
      setAuthReady(true);
      try {
        const savedPin = window.localStorage.getItem(CREATOR_PIN_KEY);
        if (savedPin && /^\d{6}$/.test(savedPin)) setCreatorPin(savedPin);
        if (window.sessionStorage.getItem(CREATOR_LOCKED_KEY) === "1" && savedPin) setLocked(true);
      } catch {}
    };
    void verifyAccess();
    const { data: authListener } = s.auth.onAuthStateChange(() => { void verifyAccess(); });
    return () => { active = false; authListener.subscription.unsubscribe(); };
  }, []);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const s = createClient();
      const [
        statsRes,
        seriesRes,
        usersRes,
        txRes,
        rechRes,
        disbRes,
        entRes,
        ledgerRes,
        dispRes,
        tickRes,
        notifRes,
        flagsRes,
        feeRes,
        auditRes,
      ] = await Promise.all([
        s.rpc("admin_dashboard_stats"),
        s.rpc("admin_overview_timeseries", { p_days: days }),
        s.rpc("admin_list_users", { p_limit: 50, p_offset: 0 }),
        s.rpc("admin_list_transactions", { p_limit: 100, p_offset: 0 }),
        s.rpc("admin_list_rechargements", { p_limit: 50 }),
        s.rpc("admin_list_disbursements", { p_limit: 50 }),
        s.rpc("admin_enterprise_summary"),
        s.rpc("admin_list_ledger", { p_limit: 50, p_offset: 0 }),
        s.rpc("admin_list_disputes", { p_limit: 50, p_offset: 0 }),
        s.rpc("admin_list_support_tickets", { p_limit: 50, p_offset: 0 }),
        s.rpc("admin_list_notifications"),
        s.from("feature_flags").select("key,enabled"),
        s.from("safepay_fee_settings").select("*").limit(1),
        s.rpc("admin_list_audit_logs"),
      ]);

      if (statsRes.data) setStats(statsRes.data as AdminOverviewStats);
      if (Array.isArray(seriesRes.data)) setSeries(seriesRes.data as TimeseriesPoint[]);
      if (usersRes.data && Array.isArray((usersRes.data as { items?: AdminUserItem[] }).items)) {
        setUsers((usersRes.data as { items: AdminUserItem[] }).items);
      }
      if (txRes.data && Array.isArray((txRes.data as { items?: AdminTxItem[] }).items)) {
        setTransactions((txRes.data as { items: AdminTxItem[] }).items);
      }
      if (rechRes.data && Array.isArray((rechRes.data as { items?: AdminRechargeItem[] }).items)) {
        setRechargements((rechRes.data as { items: AdminRechargeItem[] }).items);
      }
      if (disbRes.data && Array.isArray((disbRes.data as { items?: AdminDisbursementItem[] }).items)) {
        setDisbursements((disbRes.data as { items: AdminDisbursementItem[] }).items);
      }
      if (entRes.data && typeof (entRes.data as { solde?: number }).solde === "number") {
        setEnterpriseBalance(Number((entRes.data as { solde: number }).solde));
      }
      if (ledgerRes.data && Array.isArray((ledgerRes.data as { items?: AdminLedgerItem[] }).items)) {
        setLedger((ledgerRes.data as { items: AdminLedgerItem[] }).items);
      }
      if (dispRes.data && Array.isArray((dispRes.data as { items?: AdminDisputeItem[] }).items)) {
        setDisputes((dispRes.data as { items: AdminDisputeItem[] }).items);
      }
      if (tickRes.data && Array.isArray((tickRes.data as { items?: AdminSupportTicket[] }).items)) {
        setTickets((tickRes.data as { items: AdminSupportTicket[] }).items);
      }
      if (notifRes.data && Array.isArray((notifRes.data as { items?: AdminNotificationItem[] }).items)) {
        setNotifications((notifRes.data as { items: AdminNotificationItem[] }).items);
      }
      if (Array.isArray(flagsRes.data)) {
        setFlags(flagsRes.data as AdminFeatureFlag[]);
      }
      if (Array.isArray(feeRes.data) && feeRes.data[0]) {
        setFeeSettings(feeRes.data[0] as AdminFeeSettings);
      }
      if (auditRes.data && Array.isArray((auditRes.data as { items?: AdminAuditLog[] }).items)) {
        setAuditLogs((auditRes.data as { items: AdminAuditLog[] }).items);
      }
    } finally {
      setRefreshing(false);
    }
  }, [days]);

  useEffect(() => {
    if (!authorized) return;
    void refreshAll();
    const onStore = () => void refreshAll();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "cyenoo-test-mode-store-v1") void refreshAll();
    };
    window.addEventListener("cyenoo-store-updated", onStore);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("cyenoo-store-updated", onStore);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshAll, authorized]);

  const openDisputes = useMemo(
    () => disputes.filter((d) => d.status === "open" || d.status === "under_review"),
    [disputes]
  );
  const openTickets = useMemo(
    () => tickets.filter((t) => t.status === "open" || t.status === "in_progress"),
    [tickets]
  );
  const pendingRechargements = useMemo(
    () => rechargements.filter((r) => r.statut === "EN_ATTENTE"),
    [rechargements]
  );
  const maintenanceMode = Boolean(flags.find((f) => f.key === "maintenance_mode")?.enabled);

  function goSection(next: AdminSection, tab?: string) {
    setSubtabHint(tab);
    setSection(next);
    setMobileOpen(false);
  }

  function handleLock() {
    try {
      window.sessionStorage.setItem(CREATOR_LOCKED_KEY, "1");
    } catch {}
    setPinInput("");
    setPinError("");
    setLocked(true);
  }

  function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (pinInput !== creatorPin) {
      setPinError("Code créateur incorrect.");
      return;
    }
    try {
      window.sessionStorage.removeItem(CREATOR_LOCKED_KEY);
    } catch {}
    setPinInput("");
    setPinError("");
    setLocked(false);
  }

  function updateCreatorPin(nextPin: string) {
    setCreatorPin(nextPin);
    try {
      window.localStorage.setItem(CREATOR_PIN_KEY, nextPin);
    } catch {}
  }

  if (!authReady) {
    return <main className="cs-lock-screen"><section className="cs-lock-card"><strong>Cyenoo Studio</strong><p>{authMessage}</p></section></main>;
  }

  if (!authorized) {
    return <main className="cs-lock-screen"><section className="cs-lock-card"><div className="cs-brand-mark">C</div><h1>Accès administrateur</h1><p>{authMessage}</p><button type="button" className="cs-btn cs-btn-primary" onClick={() => window.location.assign("/login")}>Se connecter</button></section></main>;
  }

  if (locked) {
    return (
      <div className="cs-lock-screen">
        <form className="cs-lock-card" onSubmit={handleUnlock}>
          <div style={{ display: "grid", justifyItems: "center", gap: 10 }}>
            <div className="cs-brand-mark" style={{ width: 46, height: 46, fontSize: 20 }}>
              C
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--cs-text)" }}>
                Cyenoo Studio
              </h1>
              <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--cs-muted)" }}>
                Espace de contrôle créateur verrouillé
              </p>
            </div>
          </div>

          <input
            className="cs-input tabular-nums"
            style={{ textAlign: "center", fontSize: 18, letterSpacing: "0.28em", fontWeight: 700 }}
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6));
              setPinError("");
            }}
            placeholder="••••••"
            autoFocus
          />

          {pinError && (
            <p style={{ margin: 0, fontSize: 13, color: "var(--cs-red)", fontWeight: 600 }}>
              {pinError}
            </p>
          )}

          <button type="submit" className="cs-btn cs-btn-primary">
            <Unlock size={16} />
            <span>Déverrouiller l&apos;espace</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="cs-shell">
      {mobileOpen && (
        <div
          className="cs-side-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`cs-sidebar${mobileOpen ? " open" : ""}`} aria-label="Menu créateur">
        <div className="cs-brand">
          <div className="cs-brand-mark">C</div>
          <div className="cs-brand-text">
            <strong>Cyenoo Studio</strong>
            <span>Console créateur</span>
          </div>
          {mobileOpen && (
            <button
              type="button"
              className="cs-btn cs-btn-secondary cs-btn-sm"
              style={{ marginLeft: "auto" }}
              onClick={() => setMobileOpen(false)}
              aria-label="Fermer le menu"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="cs-nav-scroll">
          <div>
            <div className="cs-nav-group-label">Pilotage</div>
            <div className="cs-nav-list">
              <button
                type="button"
                className={`cs-nav-btn${section === "overview" ? " active" : ""}`}
                onClick={() => goSection("overview")}
              >
                <span className="cs-nav-btn-main">
                  <LayoutDashboard size={18} />
                  <span>Vue générale</span>
                </span>
              </button>
            </div>
          </div>

          <div>
            <div className="cs-nav-group-label">Activité &amp; Comptes</div>
            <div className="cs-nav-list">
              <button
                type="button"
                className={`cs-nav-btn${section === "operations" ? " active" : ""}`}
                onClick={() => goSection("operations", "users")}
              >
                <span className="cs-nav-btn-main">
                  <ArrowLeftRight size={18} />
                  <span>Opérations</span>
                </span>
                {pendingRechargements.length > 0 && (
                  <span className="cs-nav-count">{pendingRechargements.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`cs-nav-btn${section === "mediation" ? " active" : ""}`}
                onClick={() => goSection("mediation", "disputes")}
              >
                <span className="cs-nav-btn-main">
                  <ShieldAlert size={18} />
                  <span>Litiges &amp; Support</span>
                </span>
                {openDisputes.length + openTickets.length > 0 && (
                  <span className="cs-nav-count">
                    {openDisputes.length + openTickets.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div>
            <div className="cs-nav-group-label">Croissance</div>
            <div className="cs-nav-list">
              <button
                type="button"
                className={`cs-nav-btn${section === "growth" ? " active" : ""}`}
                onClick={() => goSection("growth", "banners")}
              >
                <span className="cs-nav-btn-main">
                  <Megaphone size={18} />
                  <span>Publicités &amp; Annonces</span>
                </span>
              </button>
            </div>
          </div>

          <div>
            <div className="cs-nav-group-label">Configuration</div>
            <div className="cs-nav-list">
              <button
                type="button"
                className={`cs-nav-btn${section === "system" ? " active" : ""}`}
                onClick={() => goSection("system", "fees")}
              >
                <span className="cs-nav-btn-main">
                  <Settings size={18} />
                  <span>Système &amp; Frais</span>
                </span>
              </button>
            </div>
          </div>
        </div>

        <div className="cs-side-footer">
          <button type="button" className="cs-lock-btn" onClick={handleLock}>
            <Lock size={15} />
            <span>Verrouiller Studio</span>
          </button>
        </div>
      </aside>

      <div className="cs-main">
        <header className="cs-topbar">
          <div className="cs-topbar-left">
            <button
              type="button"
              className="cs-mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={20} />
            </button>
            <div className="cs-breadcrumb">
              <span className="cs-breadcrumb-root">Cyenoo Studio</span>
              <span className="cs-breadcrumb-sep" aria-hidden="true">/</span>
              <strong className="cs-breadcrumb-current">{SECTION_TITLES[section]}</strong>
            </div>
          </div>

          <div className="cs-topbar-actions">
            <button
              type="button"
              className="cs-btn cs-btn-secondary cs-btn-sm"
              disabled={refreshing}
              onClick={() => void refreshAll()}
            >
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
              <span>Actualiser</span>
            </button>
          </div>
        </header>

        <main className="cs-content">
          {section === "overview" && (
            <AdminOverviewSection
              stats={stats}
              enterpriseBalance={enterpriseBalance}
              series={series}
              days={days}
              onChangeDays={setDays}
              recentTx={transactions}
              openDisputes={openDisputes}
              openTickets={openTickets}
              pendingRechargements={pendingRechargements}
              maintenanceMode={maintenanceMode}
              onNavigate={goSection}
            />
          )}

          {section === "operations" && (
            <AdminOperationsSection
              key={subtabHint || "ops"}
              initialTab={subtabHint}
              users={users}
              transactions={transactions}
              rechargements={rechargements}
              disbursements={disbursements}
              ledger={ledger}
              onRefresh={refreshAll}
              notifyToast={notifyToast}
            />
          )}

          {section === "mediation" && (
            <AdminMediationSection
              key={subtabHint || "med"}
              initialTab={subtabHint}
              disputes={disputes}
              tickets={tickets}
              transactions={transactions}
              onRefresh={refreshAll}
              notifyToast={notifyToast}
            />
          )}

          {section === "growth" && (
            <AdminGrowthSection
              key={subtabHint || "growth"}
              initialTab={subtabHint}
              notifications={notifications}
              onRefresh={refreshAll}
              notifyToast={notifyToast}
            />
          )}

          {section === "system" && (
            <AdminSystemSection
              key={subtabHint || "sys"}
              initialTab={subtabHint}
              feeSettings={feeSettings}
              flags={flags}
              auditLogs={auditLogs}
              creatorPin={creatorPin}
              onUpdateCreatorPin={updateCreatorPin}
              onRefresh={refreshAll}
              notifyToast={notifyToast}
            />
          )}
        </main>
      </div>

      {toast && (
        <div className={`cs-toast${toast.isError ? " error" : ""}`} role="status">
          <CheckCircle2 size={16} />
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
