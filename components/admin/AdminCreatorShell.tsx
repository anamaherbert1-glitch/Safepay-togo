"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  LayoutDashboard,
  Lock,
  LogOut,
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
  AdminInfrastructureSummary,
  AdminLedgerItem,
  AdminNotificationItem,
  AdminOverviewStats,
  AdminQrTransferItem,
  AdminRechargeItem,
  AdminSection,
  AdminSupportTicket,
  AdminTxItem,
  AdminUserItem,
  AdminWebhookLogItem,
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

const DEFAULT_INFRA: AdminInfrastructureSummary = {
  rails: [
    {
      code: "moov_flooz_direct",
      label: "Moov Flooz Direct (Togo)",
      layer: "1_direct_operator",
      status: "active",
      countries: ["TG"],
      operators: ["Flooz (Moov)"],
      failover_target: "intouch_togo",
    },
    {
      code: "yas_mixx_direct",
      label: "Yas Mixx / T-Money Direct (Togo)",
      layer: "1_direct_operator",
      status: "active",
      countries: ["TG"],
      operators: ["Mixx by Yas (Togocel)"],
      failover_target: "intouch_togo",
    },
    {
      code: "intouch_togo",
      label: "InTouch Togo & UEMOA (Secours + Expansion)",
      layer: "2_licensed_aggregator",
      status: "active",
      countries: ["TG", "BJ", "CI", "SN"],
      operators: ["Flooz (Moov)", "Mixx by Yas (Togocel)", "MTN MoMo", "Moov Money", "Orange Money", "Wave"],
      failover_target: null,
    },
    {
      code: "partner_bank_escrow",
      label: "Banque Partenaire (Cantonnement Séquestre)",
      layer: "3_partner_bank",
      status: "active",
      countries: ["TG", "BJ", "CI", "SN"],
      operators: ["XOF Cantonment Trust"],
      failover_target: null,
    },
  ],
  bank_custody: {
    id: "cyenoo_cantonment_main",
    bank_name: "Banque Partenaire UEMOA (Séquestre BCEAO)",
    account_reference: "TG00-XXXX-ESCROW-001",
    bceao_zone: "UEMOA / XOF",
    cantonment_balance: 0,
    locked_escrow_total: 0,
    available_wallet_float: 0,
    settlement_status: "RECONCILED",
    last_reconciled_at: new Date().toISOString(),
  },
  enterprise_balance: 0,
  recent_movements: [],
};

const SECTION_TITLES: Record<AdminSection, string> = {
  overview: "Vue générale",
  operations: "Opérations",
  mediation: "Litiges & Support",
  growth: "Publicités & Annonces",
  system: "Système & Frais",
};

const VALID_SECTIONS = new Set<AdminSection>([
  "overview",
  "operations",
  "mediation",
  "growth",
  "system",
]);

export function AdminCreatorShell() {
  const router = useRouter();
  const isSupabaseMode = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const [section, setSection] = useState<AdminSection>("overview");
  const [subtabHint, setSubtabHint] = useState<string | undefined>(undefined);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Admin authentication & Studio Lock state (token kept strictly in React memory)
  const [creatorPin, setCreatorPin] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [adminLabel, setAdminLabel] = useState("");
  const [authMessage, setAuthMessage] = useState("Vérification de votre accès…");
  const [authError, setAuthError] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [previewPasscode, setPreviewPasscode] = useState("");
  const [previewSetupRequired, setPreviewSetupRequired] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);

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
  const [webhookLogs, setWebhookLogs] = useState<AdminWebhookLogItem[]>([]);
  const [qrTransfers, setQrTransfers] = useState<AdminQrTransferItem[]>([]);
  const [infrastructure, setInfrastructure] = useState<AdminInfrastructureSummary>(DEFAULT_INFRA);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);

  const notifyToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Honor ?section=...&tab=... URL query parameters for direct routing into Cyenoo Studio
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sec = params.get("section") as AdminSection | null;
    const tab = params.get("tab") || undefined;
    if (sec && VALID_SECTIONS.has(sec)) {
      setSection(sec);
    }
    if (tab) {
      setSubtabHint(tab);
    }
  }, []);

  const readLockStorage = useCallback(() => {
    try {
      const savedPin = window.localStorage.getItem(CREATOR_PIN_KEY);
      if (savedPin && /^\d{6}$/.test(savedPin)) setCreatorPin(savedPin);
      if (window.sessionStorage.getItem(CREATOR_LOCKED_KEY) === "1" && savedPin) setLocked(true);
    } catch {}
  }, []);

  useEffect(() => {
    let active = true;
    const s = createClient();

    const verifyAccess = async () => {
      if (isSupabaseMode) {
        const { data: sessionData, error: sessionError } = await s.auth.getSession();
        if (!active) return;

        if (sessionError || !sessionData.session) {
          setAuthorized(false);
          setAccessToken("");
          setAuthMessage("Connectez-vous avec votre compte administrateur Cyenoo.");
          setAuthReady(true);
          return;
        }
        const { data: isAdmin, error: adminError } = await s.rpc("is_admin");
        if (!active) return;
        if (adminError || isAdmin !== true) {
          setAuthorized(false);
          setAccessToken("");
          setAuthMessage("Ce compte ne dispose pas des droits administrateur.");
          setAuthReady(true);
          return;
        }
        setAccessToken(sessionData.session.access_token);
        setAdminLabel(
          sessionData.session.user.email ||
            sessionData.session.user.phone ||
            "Super Admin"
        );
        setAuthError("");
        setAuthorized(true);
        setAuthReady(true);
        readLockStorage();
        return;
      }

      // Preview mode: inspect session state without phone/OTP
      const res = await fetch("/api/admin/session").catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!active) return;
      const needsSetup = Boolean(j?.setup_required);
      setPreviewSetupRequired(needsSetup);
      setAuthorized(false);
      setAccessToken("");
      setAuthMessage(
        needsSetup
          ? "Définissez votre mot de passe d'accès Cyenoo Studio (sans téléphone ni OTP)."
          : "Entrez votre mot de passe d'accès Cyenoo Studio."
      );
      setAuthReady(true);
    };

    void verifyAccess();
    if (!isSupabaseMode) {
      return () => {
        active = false;
      };
    }
    const { data: authListener } = s.auth.onAuthStateChange(() => {
      void verifyAccess();
    });
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [isSupabaseMode, readLockStorage]);

  const adminFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      if (accessToken) {
        headers.set("Authorization", `Bearer ${accessToken}`);
      }
      const res = await fetch(url, { ...init, headers });
      if (res.status === 401 || res.status === 403) {
        setAuthorized(false);
        setAccessToken("");
        setAuthMessage("Session expirée. Veuillez vous reconnecter.");
      }
      return res;
    },
    [accessToken]
  );

  const refreshAll = useCallback(async () => {
    if (!authorized) return;
    setRefreshing(true);
    try {
      const s = createClient();
      const authHeaders: HeadersInit | undefined = accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : undefined;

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
        infraRes,
        qrRes,
        apiInfraRes,
        apiDataRes,
      ] = await Promise.all([
        s.rpc("admin_dashboard_stats"),
        s.rpc("admin_overview_timeseries", { p_days: days }),
        s.rpc("admin_list_users", { p_limit: 100, p_offset: 0 }),
        s.rpc("admin_list_transactions", { p_limit: 200, p_offset: 0 }),
        s.rpc("admin_list_rechargements", { p_limit: 100 }),
        s.rpc("admin_list_disbursements", { p_limit: 100 }),
        s.rpc("admin_enterprise_summary"),
        s.rpc("admin_list_ledger", { p_limit: 100, p_offset: 0 }),
        s.rpc("admin_list_disputes", { p_limit: 100, p_offset: 0 }),
        s.rpc("admin_list_support_tickets", { p_limit: 50, p_offset: 0 }),
        s.rpc("admin_list_notifications"),
        s.from("feature_flags").select("key,enabled"),
        s.from("safepay_fee_settings").select("*").limit(1),
        s.rpc("admin_list_audit_logs"),
        s.rpc("admin_infrastructure_summary"),
        s.rpc("admin_list_qr_transfers", { p_limit: 50 }),
        fetch("/api/admin/infrastructure", { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch("/api/admin/data", { headers: authHeaders })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const nextStats = (statsRes.data as AdminOverviewStats | null) ?? null;
      if (nextStats) setStats(nextStats);
      if (Array.isArray(seriesRes.data)) setSeries(seriesRes.data as TimeseriesPoint[]);

      if (apiDataRes?.mode === "supabase") {
        setUsers((apiDataRes.users || []) as AdminUserItem[]);
        setTransactions((apiDataRes.orders || []) as AdminTxItem[]);
        setRechargements((apiDataRes.rechargements || []) as AdminRechargeItem[]);
        setDisbursements((apiDataRes.payouts || []) as AdminDisbursementItem[]);
        setLedger((apiDataRes.ledger || []) as AdminLedgerItem[]);
        setDisputes((apiDataRes.disputes || []) as AdminDisputeItem[]);
        setWebhookLogs((apiDataRes.webhook_logs || []) as AdminWebhookLogItem[]);
        setAuditLogs(
          ((apiDataRes.audit_logs || []) as Array<Record<string, unknown>>).map((a) => ({
            id: String(a.id || ""),
            action: String(a.action || ""),
            actor: String(
              (a.details as Record<string, unknown> | undefined)?.admin_label ||
                a.admin_id ||
                "Super Admin"
            ),
            details:
              typeof a.details === "string"
                ? a.details
                : a.details
                  ? `${a.target_id ? `${String(a.target_id)} · ` : ""}${JSON.stringify(a.details)}`
                  : undefined,
            created_at: String(a.created_at || ""),
          }))
        );
      } else {
        // Preview / stub mode merged with authoritative server memory
        if (usersRes.data && Array.isArray((usersRes.data as { items?: AdminUserItem[] }).items)) {
          setUsers((usersRes.data as { items: AdminUserItem[] }).items);
        }
        if (txRes.data && Array.isArray((txRes.data as { items?: AdminTxItem[] }).items)) {
          setTransactions((txRes.data as { items: AdminTxItem[] }).items);
        }

        const stubRech: AdminRechargeItem[] =
          rechRes.data && Array.isArray((rechRes.data as { items?: AdminRechargeItem[] }).items)
            ? (rechRes.data as { items: AdminRechargeItem[] }).items
            : [];
        const memRech: AdminRechargeItem[] = Array.isArray(apiDataRes?.memory?.rechargements)
          ? apiDataRes.memory.rechargements
          : [];
        const rechMap = new Map<string, AdminRechargeItem>();
        for (const r of [...memRech, ...stubRech]) {
          const key = String(r.reference_operateur || r.id || "");
          if (key && !rechMap.has(key)) rechMap.set(key, r);
        }
        setRechargements(Array.from(rechMap.values()));

        const stubDisb: AdminDisbursementItem[] =
          disbRes.data && Array.isArray((disbRes.data as { items?: AdminDisbursementItem[] }).items)
            ? (disbRes.data as { items: AdminDisbursementItem[] }).items
            : [];
        const memDisbRaw: Array<Record<string, unknown>> = Array.isArray(apiDataRes?.memory?.disbursements)
          ? apiDataRes.memory.disbursements
          : [];
        const memDisb: AdminDisbursementItem[] = memDisbRaw.map((d) => ({
          id: String(d.payout_reference || d.commande_id || ""),
          commande_id: String(d.commande_id || ""),
          transaction_id: String(d.transaction_id || ""),
          vendeur_telephone: String(d.phone || d.vendeur_telephone || ""),
          vendeur_operateur: String(d.operator || d.vendeur_operateur || "Mixx by Yas (Togocel)"),
          montant_brut: Number(d.amount ?? d.montant_brut ?? 0),
          commission_cyenoo: Number(d.commission_cyenoo ?? 0),
          montant_vendeur: Number(d.amount ?? d.montant_vendeur ?? 0),
          payout_reference: String(d.payout_reference || ""),
          statut: String(d.status || d.statut || "ENVOYE"),
          status: String(d.status || d.statut || "ENVOYE"),
          failure_reason: d.failure_reason ? String(d.failure_reason) : null,
          manual_reference: d.manual_reference ? String(d.manual_reference) : null,
          rail_layer: d.rail_layer ? String(d.rail_layer) : undefined,
          provider_rail: d.provider_rail ? String(d.provider_rail) : undefined,
          bank_custody_ref: d.bank_custody_ref ? String(d.bank_custody_ref) : null,
          created_at: String(d.created_at || new Date().toISOString()),
        }));
        const disbMap = new Map<string, AdminDisbursementItem>();
        for (const d of [...memDisb, ...stubDisb]) {
          const key = String(d.commande_id || d.id || "");
          if (key && !disbMap.has(key)) disbMap.set(key, d);
        }
        setDisbursements(Array.from(disbMap.values()));

        if (ledgerRes.data && Array.isArray((ledgerRes.data as { items?: AdminLedgerItem[] }).items)) {
          setLedger((ledgerRes.data as { items: AdminLedgerItem[] }).items);
        }
        if (dispRes.data && Array.isArray((dispRes.data as { items?: AdminDisputeItem[] }).items)) {
          setDisputes((dispRes.data as { items: AdminDisputeItem[] }).items);
        }

        const stubAudit: AdminAuditLog[] =
          auditRes.data && Array.isArray((auditRes.data as { items?: AdminAuditLog[] }).items)
            ? (auditRes.data as { items: AdminAuditLog[] }).items
            : [];
        const memAuditRaw: Array<Record<string, unknown>> = Array.isArray(apiDataRes?.memory?.audit_logs)
          ? apiDataRes.memory.audit_logs
          : [];
        const memAudit: AdminAuditLog[] = memAuditRaw.map((a) => ({
          id: String(a.id || ""),
          action: String(a.action || ""),
          actor: String(a.admin_label || a.admin_id || "Super Admin"),
          details: `${a.target_id ? `${String(a.target_id)} · ` : ""}${String(a.details || "")}`,
          created_at: String(a.created_at || ""),
        }));
        const auditMap = new Map<string, AdminAuditLog>();
        for (const a of [...memAudit, ...stubAudit]) {
          if (a.id && !auditMap.has(a.id)) auditMap.set(a.id, a);
        }
        setAuditLogs(
          Array.from(auditMap.values()).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        );

        const memWebhooks: AdminWebhookLogItem[] = Array.isArray(apiDataRes?.memory?.webhook_logs)
          ? apiDataRes.memory.webhook_logs
          : [];
        setWebhookLogs(memWebhooks);
      }

      if (entRes.data && typeof (entRes.data as { solde?: number }).solde === "number") {
        setEnterpriseBalance(Number((entRes.data as { solde: number }).solde));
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

      // Merge QR transfers from Supabase + server memory
      const dbQr: AdminQrTransferItem[] =
        qrRes.data && Array.isArray((qrRes.data as { items?: AdminQrTransferItem[] }).items)
          ? (qrRes.data as { items: AdminQrTransferItem[] }).items
          : [];
      const memQr: AdminQrTransferItem[] = Array.isArray(apiInfraRes?.qr_transfers)
        ? apiInfraRes.qr_transfers
        : [];
      const qrMap = new Map<string, AdminQrTransferItem>();
      for (const q of [...memQr, ...dbQr]) {
        if (q?.id && !qrMap.has(q.id)) qrMap.set(q.id, q);
      }
      setQrTransfers(Array.from(qrMap.values()));

      // Merge 3-Layer Infrastructure summary
      const dbInfra =
        infraRes.data && Array.isArray((infraRes.data as AdminInfrastructureSummary).rails)
          ? (infraRes.data as AdminInfrastructureSummary)
          : null;
      const mergedRails =
        Array.isArray(apiInfraRes?.rails) && apiInfraRes.rails.length > 0
          ? apiInfraRes.rails
          : dbInfra?.rails || DEFAULT_INFRA.rails;
      const baseBank = dbInfra?.bank_custody || apiInfraRes?.bank_custody || DEFAULT_INFRA.bank_custody;
      const lockedTotal = Number(baseBank.locked_escrow_total || nextStats?.escrow_locked || 0);
      const availTotal = Number(baseBank.available_wallet_float || nextStats?.wallet_balance || 0);
      const recentMovements =
        dbInfra?.recent_movements && dbInfra.recent_movements.length > 0
          ? dbInfra.recent_movements
          : Array.isArray(apiInfraRes?.recent_movements)
            ? apiInfraRes.recent_movements
            : [];

      setInfrastructure({
        rails: mergedRails,
        bank_custody: {
          ...baseBank,
          locked_escrow_total: lockedTotal,
          available_wallet_float: availTotal,
          cantonment_balance: Number(baseBank.cantonment_balance || lockedTotal + availTotal),
        },
        enterprise_balance: Number(
          dbInfra?.enterprise_balance ??
            (entRes.data as { solde?: number } | null)?.solde ??
            0
        ),
        recent_movements: recentMovements,
      });
    } finally {
      setRefreshing(false);
    }
  }, [authorized, accessToken, days]);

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

  async function handleEmailLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    setLoginBusy(true);
    try {
      const s = createClient();
      const { data, error } = await s.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (error || !data.session) {
        setAuthError(error?.message || "Identifiants invalides.");
        return;
      }
      const { data: isAdmin } = await s.rpc("is_admin");
      if (isAdmin !== true) {
        setAuthError("Accès refusé : ce compte n'est pas Super Admin.");
        return;
      }
      setAccessToken(data.session.access_token);
      setAdminLabel(data.user?.email || "Super Admin");
      setAuthorized(true);
      readLockStorage();
    } finally {
      setLoginBusy(false);
    }
  }

  async function handlePreviewLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    setLoginBusy(true);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: previewSetupRequired ? "claim" : "login",
          passcode: previewPasscode.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.token) {
        if (json?.setup_required) setPreviewSetupRequired(true);
        setAuthError(json.error || "Échec d'accès à Cyenoo Studio.");
        return;
      }
      setAccessToken(String(json.token));
      setAdminLabel(String(json.admin_label || "Cyenoo Admin"));
      setPreviewPasscode("");
      setPreviewSetupRequired(false);
      setAuthError("");
      setAuthorized(true);
      readLockStorage();
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleAdminSignOut() {
    try {
      window.sessionStorage.removeItem(CREATOR_LOCKED_KEY);
    } catch {}
    if (isSupabaseMode) {
      const s = createClient();
      await s.auth.signOut().catch(() => {});
    } else {
      const res = await fetch("/api/admin/session").catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      setPreviewSetupRequired(Boolean(j?.setup_required));
    }
    setAccessToken("");
    setAdminLabel("");
    setAuthorized(false);
    setAuthMessage("Déconnecté de Cyenoo Studio.");
  }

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
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("section", next);
      if (tab) url.searchParams.set("tab", tab);
      else url.searchParams.delete("tab");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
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
    return (
      <main className="cs-lock-screen">
        <section className="cs-lock-card">
          <div className="cs-brand-mark" style={{ margin: "0 auto" }}>C</div>
          <strong>Cyenoo Studio</strong>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--cs-muted)" }}>{authMessage}</p>
        </section>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="cs-lock-screen">
        <section className="cs-lock-card" style={{ textAlign: "left" }}>
          <div style={{ display: "grid", justifyItems: "center", textAlign: "center", gap: 8 }}>
            <div className="cs-brand-mark" style={{ width: 44, height: 44, fontSize: 18 }}>C</div>
            <div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--cs-text)" }}>
                Cyenoo Studio
              </h1>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--cs-muted)" }}>
                {authMessage}
              </p>
            </div>
          </div>

          {isSupabaseMode ? (
            <form onSubmit={handleEmailLogin} style={{ display: "grid", gap: 12 }}>
              <label className="cs-field">
                <span>Email administrateur</span>
                <input
                  className="cs-input"
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  required
                />
              </label>
              <label className="cs-field">
                <span>Mot de passe</span>
                <input
                  className="cs-input"
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                />
              </label>
              {authError && (
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--cs-red)", fontWeight: 600 }}>
                  {authError}
                </p>
              )}
              <button type="submit" className="cs-btn cs-btn-primary" disabled={loginBusy}>
                {loginBusy ? "Vérification…" : "Ouvrir Cyenoo Studio"}
              </button>
            </form>
          ) : (
            <form onSubmit={handlePreviewLogin} style={{ display: "grid", gap: 12 }}>
              <label className="cs-field">
                <span>
                  {previewSetupRequired
                    ? "Créer le mot de passe d'accès (6 caractères min.)"
                    : "Mot de passe administrateur"}
                </span>
                <input
                  className="cs-input"
                  type="password"
                  minLength={6}
                  value={previewPasscode}
                  onChange={(e) => setPreviewPasscode(e.target.value)}
                  placeholder="••••••"
                  autoFocus
                  required
                />
              </label>
              {authError && (
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--cs-red)", fontWeight: 600 }}>
                  {authError}
                </p>
              )}
              <button type="submit" className="cs-btn cs-btn-primary" disabled={loginBusy}>
                {loginBusy
                  ? "Vérification…"
                  : previewSetupRequired
                    ? "Configurer et ouvrir Cyenoo Studio"
                    : "Ouvrir Cyenoo Studio"}
              </button>
            </form>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingTop: 6, borderTop: "1px solid var(--cs-border)" }}>
            <button
              type="button"
              className="cs-btn cs-btn-secondary cs-btn-sm"
              onClick={() => router.push("/login?next=/admin")}
            >
              Connexion compte
            </button>
            <button
              type="button"
              className="cs-btn cs-btn-secondary cs-btn-sm"
              onClick={() => router.push("/dashboard")}
            >
              Retour application
            </button>
          </div>
        </section>
      </main>
    );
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
            <span title={adminLabel || undefined}>Espace créateur</span>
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
                onClick={() => goSection("operations", "transactions")}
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
          <button
            type="button"
            className="cs-lock-btn"
            onClick={() => router.push("/dashboard")}
          >
            <ArrowLeft size={15} />
            <span>Retour application</span>
          </button>
          {creatorPin && (
            <button type="button" className="cs-lock-btn" onClick={handleLock}>
              <Lock size={15} />
              <span>Verrouiller Studio</span>
            </button>
          )}
          <button
            type="button"
            className="cs-lock-btn"
            style={{ color: "var(--cs-red)" }}
            onClick={() => void handleAdminSignOut()}
          >
            <LogOut size={15} />
            <span>Déconnexion Admin</span>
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
              infrastructure={infrastructure}
              qrTransfers={qrTransfers}
              disbursements={disbursements}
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
              qrTransfers={qrTransfers}
              ledger={ledger}
              isSupabaseMode={isSupabaseMode}
              adminFetch={adminFetch}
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
              isSupabaseMode={isSupabaseMode}
              adminFetch={adminFetch}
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
              webhookLogs={webhookLogs}
              infrastructure={infrastructure}
              enterpriseBalance={enterpriseBalance}
              creatorPin={creatorPin}
              adminFetch={adminFetch}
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
