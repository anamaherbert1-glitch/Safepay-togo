import type { SupabaseClient } from "@supabase/supabase-js";
import { deriveCyenooAccountCode } from "@/lib/qrEscrow";

export const STORE_KEY = "cyenoo-test-mode-store-v1";
export const CYENOO_STORE_EVENT = "cyenoo-store-updated";

type Row = Record<string, any>;

export type EscrowStatut = "BLOQUE" | "EXPEDIE" | "LIBERE" | "LITIGE" | "REMBOURSE";

export type TestStore = {
  schema_version: number;
  order_seq: number;
  session: {
    access_token: string;
    refresh_token: string;
    user: {
      id: string;
      phone: string;
      user_metadata: {
        full_name?: string;
        country?: string;
        role?: string;
        payout_operator?: string;
        payout_phone?: string;
      };
    };
  } | null;
  profile: {
    id: string;
    full_name: string | null;
    phone: string;
    country: string;
    role: string;
    phone_verified: boolean;
    avatar_url: string;
    kyc_status: string;
    payout_operator: "Flooz (Moov)" | "Mixx by Yas (Togocel)";
    payout_phone: string;
    qr_code?: string;
    created_at: string;
    updated_at: string;
  } | null;
  account: {
    id: string;
    user_id: string;
    phone: string;
    name: string;
    country: string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  } | null;
  wallet: {
    id: string;
    user_id: string;
    account_id: string;
    balance: number;
    solde: number;
    locked_balance: number;
    withdrawal_reserved: number;
    currency: string;
    created_at: string;
    updated_at: string;
  };
  enterprise_account: {
    id: string;
    solde: number;
    commissions_count: number;
    currency: string;
    updated_at: string;
  };
  security: {
    user_id: string;
    biometric_enabled: boolean;
    pin_hash: string | null;
  };
  rechargements: Row[];
  transactions_escrow: Row[];
  disbursements: Row[];
  transactions: Row[];
  transaction_status_history: Row[];
  transaction_fee_snapshots: Row[];
  wallet_ledger: Row[];
  notifications: Row[];
  disputes: Row[];
  dispute_events: Row[];
  dispute_evidence: Row[];
  invoices: Row[];
  support_tickets: Row[];
  support_messages: Row[];
  feedback: Row[];
  feature_flags: Row[];
  fee_settings: Row;
  providers: Row[];
  methods: Row[];
  extra_users: Row[];
  withdrawals: Row[];
  audit_logs: Row[];
  payment_rails?: Row[];
  partner_bank_custody?: Row;
  bank_escrow_movements?: Row[];
  qr_transfers?: Row[];
};

const listeners = new Set<(event: string, session: any) => void>();

function uuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function nowIso(offsetMs = 0) {
  return new Date(Date.now() + offsetMs).toISOString();
}

export function normalizeEscrowOperator(raw: string | null | undefined): "Flooz (Moov)" | "Mixx by Yas (Togocel)" {
  const s = String(raw || "").toLowerCase();
  if (s.includes("flooz") || s.includes("moov")) return "Flooz (Moov)";
  return "Mixx by Yas (Togocel)";
}

export function normalizePhone(raw: string | null | undefined): string {
  const s = String(raw || "").replace(/[^\d+]/g, "");
  if (!s) return "";
  if (s.startsWith("+")) return s;
  if (s.startsWith("228") && s.length >= 11) return `+${s}`;
  if (s.length === 8) return `+228${s}`;
  return `+${s}`;
}

export function statusToLegacyTx(statut: EscrowStatut): string {
  switch (statut) {
    case "BLOQUE":
      return "funded";
    case "EXPEDIE":
      return "delivered";
    case "LIBERE":
      return "completed";
    case "LITIGE":
      return "disputed";
    case "REMBOURSE":
      return "cancelled";
  }
}

function defaultStore(): TestStore {
  const userId = "11111111-1111-4111-8111-111111111111";
  const accountId = "22222222-2222-4222-8222-222222222222";
  const walletId = "33333333-3333-4333-8333-333333333333";

  return {
    schema_version: 2,
    order_seq: 100,
    session: null,
    profile: null,
    account: null,
    wallet: {
      id: walletId,
      user_id: userId,
      account_id: accountId,
      balance: 0,
      solde: 0,
      locked_balance: 0,
      withdrawal_reserved: 0,
      currency: "XOF",
      created_at: nowIso(0),
      updated_at: nowIso(0),
    },
    enterprise_account: {
      id: "cyenoo_main",
      solde: 0,
      commissions_count: 0,
      currency: "XOF",
      updated_at: nowIso(0),
    },
    security: {
      user_id: userId,
      biometric_enabled: false,
      pin_hash: "123456",
    },
    rechargements: [],
    transactions_escrow: [],
    disbursements: [],
    transactions: [],
    transaction_status_history: [],
    transaction_fee_snapshots: [],
    wallet_ledger: [],
    notifications: [],
    disputes: [],
    dispute_events: [],
    dispute_evidence: [],
    invoices: [],
    support_tickets: [],
    support_messages: [],
    feedback: [],
    feature_flags: [
      { key: "deposits_enabled", enabled: true },
      { key: "transfers_enabled", enabled: true },
      { key: "disputes_enabled", enabled: true },
      { key: "notifications_enabled", enabled: true },
      { key: "maintenance_mode", enabled: false },
    ],
    fee_settings: {
      commission_percent: 3,
      commission_fixed: 0,
      fee_payer: "seller",
      minimum_fee: 0,
      maximum_fee: null,
      currency: "XOF",
      version: 2,
      active: true,
    },
    providers: [
      { id: "prov-cinetpay", name: "CinetPay / FedaPay", code: "cinetpay", active: true },
    ],
    methods: [
      {
        id: "meth-mixx",
        provider_id: "prov-cinetpay",
        name: "Mixx by Yas (Togocel)",
        code: "TMONEY",
        country: "TG",
        currency: "XOF",
        collection_enabled: true,
        payout_enabled: true,
        active: true,
      },
      {
        id: "meth-moov",
        provider_id: "prov-cinetpay",
        name: "Flooz (Moov)",
        code: "FLOOZ",
        country: "TG",
        currency: "XOF",
        collection_enabled: true,
        payout_enabled: true,
        active: true,
      },
    ],
    extra_users: [
      {
        id: "u-demo-2",
        full_name: "Kofi Mensah",
        email: null,
        phone: "+22890112233",
        payout_operator: "Mixx by Yas (Togocel)",
        payout_phone: "+22890112233",
        qr_code: deriveCyenooAccountCode("u-demo-2", "+22890112233"),
        country: "TG",
        role: "user",
        phone_verified: true,
        kyc_status: "verified",
        created_at: nowIso(-7 * 86400000),
        is_active: true,
        is_admin: false,
        wallet_balance: 0,
        locked_balance: 0,
      },
      {
        id: "u-demo-3",
        full_name: "Amina Diallo",
        email: null,
        phone: "+22898445566",
        payout_operator: "Flooz (Moov)",
        payout_phone: "+22898445566",
        qr_code: deriveCyenooAccountCode("u-demo-3", "+22898445566"),
        country: "TG",
        role: "user",
        phone_verified: true,
        kyc_status: "verified",
        created_at: nowIso(-3 * 86400000),
        is_active: true,
        is_admin: false,
        wallet_balance: 0,
        locked_balance: 0,
      },
    ],
    withdrawals: [],
    audit_logs: [
      {
        id: uuid(),
        action: "escrow_v2_initialized",
        actor: "Cyenoo Escrow Engine",
        details: "Architecture 3 Couches (Direct + Secours InTouch + Banque Partenaire) initialisée",
        created_at: nowIso(0),
      },
    ],
    payment_rails: [
      {
        code: "moov_flooz_direct",
        label: "Moov Flooz Direct (Togo)",
        layer: "1_direct_operator",
        status: "active",
        countries: ["TG"],
        operators: ["Flooz (Moov)"],
        failover_target: "intouch_togo",
        last_error: null,
        updated_at: nowIso(0),
      },
      {
        code: "yas_mixx_direct",
        label: "Yas Mixx / T-Money Direct (Togo)",
        layer: "1_direct_operator",
        status: "active",
        countries: ["TG"],
        operators: ["Mixx by Yas (Togocel)"],
        failover_target: "intouch_togo",
        last_error: null,
        updated_at: nowIso(0),
      },
      {
        code: "intouch_togo",
        label: "InTouch Togo & UEMOA (Secours + Expansion)",
        layer: "2_licensed_aggregator",
        status: "active",
        countries: ["TG", "BJ", "CI", "SN", "BF", "ML", "NE"],
        operators: ["Flooz (Moov)", "Mixx by Yas (Togocel)", "MTN MoMo", "Moov Money", "Orange Money", "Wave", "Free Money"],
        failover_target: null,
        last_error: null,
        updated_at: nowIso(0),
      },
      {
        code: "partner_bank_escrow",
        label: "Banque Partenaire (Cantonnement Séquestre)",
        layer: "3_partner_bank",
        status: "active",
        countries: ["TG", "BJ", "CI", "SN"],
        operators: ["XOF Cantonment Trust"],
        failover_target: null,
        last_error: null,
        updated_at: nowIso(0),
      },
    ],
    partner_bank_custody: {
      id: "cyenoo_cantonment_main",
      bank_name: "Banque Partenaire UEMOA (Séquestre BCEAO)",
      account_reference: "TG00-XXXX-ESCROW-001",
      bceao_zone: "UEMOA / XOF",
      cantonment_balance: 0,
      locked_escrow_total: 0,
      available_wallet_float: 0,
      settlement_status: "RECONCILED",
      last_reconciled_at: nowIso(0),
    },
    bank_escrow_movements: [],
    qr_transfers: [],
  };
}

let memoryStore: TestStore | null = null;

function loadStore(): TestStore {
  if (typeof window === "undefined") {
    if (!memoryStore) memoryStore = defaultStore();
    return memoryStore;
  }
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TestStore>;
      if (parsed.schema_version !== 2) {
        const fresh = defaultStore();
        // Preserve active user login & PIN when upgrading to Escrow V2
        if (parsed.session) fresh.session = parsed.session;
        if (parsed.profile) {
          fresh.profile = {
            ...parsed.profile,
            payout_operator: normalizeEscrowOperator(parsed.profile.payout_operator),
            payout_phone: parsed.profile.payout_phone || parsed.profile.phone || "+22890000000",
          };
        }
        if (parsed.account) fresh.account = parsed.account;
        if (parsed.security) fresh.security = parsed.security;
        saveStore(fresh);
        return fresh;
      }
      return parsed as TestStore;
    }
  } catch {
    // ignore storage parse failures
  }
  const initial = defaultStore();
  saveStore(initial);
  return initial;
}

function saveStore(store: TestStore) {
  store.wallet.solde = store.wallet.balance;
  memoryStore = store;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
      window.dispatchEvent(new CustomEvent(CYENOO_STORE_EVENT));
    } catch {
      // ignore storage quota errors
    }
  }
}

function isFlagEnabled(store: TestStore, key: string, defaultValue = true): boolean {
  const row = store.feature_flags.find((f) => f.key === key);
  return row ? Boolean(row.enabled) : defaultValue;
}

function pushAudit(store: TestStore, action: string, details: string, actor = "Système Cyenoo") {
  store.audit_logs.unshift({
    id: uuid(),
    action,
    actor,
    details,
    created_at: nowIso(0),
  });
  if (store.audit_logs.length > 120) {
    store.audit_logs = store.audit_logs.slice(0, 120);
  }
}

function emitAuth(event: string, session: any) {
  listeners.forEach((cb) => {
    try {
      cb(event, session);
    } catch {
      // ignore listener errors
    }
  });
}

function calcFees(amount: number, settings: Row) {
  const pct = Number(settings.commission_percent ?? 3);
  const fixed = Number(settings.commission_fixed ?? 0);
  const minFee = Number(settings.minimum_fee ?? 0);
  const maxFee = settings.maximum_fee != null ? Number(settings.maximum_fee) : null;
  let commission = Math.round((amount * pct) / 100 + fixed);
  if (commission < minFee) commission = minFee;
  if (maxFee !== null && commission > maxFee) commission = maxFee;
  const sellerNet = Math.max(0, amount - commission);

  return {
    gross_amount: amount,
    provider_collection_fee: 0,
    safepay_fee: commission,
    payout_fee: 0,
    total_customer_fee: commission,
    buyer_total: amount,
    escrow_amount: amount,
    seller_net: sellerNet,
    provider_revenue: 0,
    safepay_revenue: commission,
    fee_payer: "seller" as const,
    commission_percent: pct,
    commission_fixed: fixed,
    minimum_fee: minFee,
    maximum_fee: maxFee,
    payment_method: "Portefeuille prépayé Cyenoo",
  };
}

function resolveSellerPayoutTarget(store: TestStore, tx: Row): { phone: string; operator: "Flooz (Moov)" | "Mixx by Yas (Togocel)" } {
  const txPhone = normalizePhone(tx.seller_phone);
  const registeredSeller = store.extra_users.find((u) => normalizePhone(u.phone) === txPhone);
  if (registeredSeller?.payout_phone) {
    return {
      phone: normalizePhone(registeredSeller.payout_phone),
      operator: normalizeEscrowOperator(registeredSeller.payout_operator || tx.recipient_operator),
    };
  }
  return {
    phone: txPhone,
    operator: normalizeEscrowOperator(tx.recipient_operator),
  };
}

async function settleReleaseToSeller(
  store: TestStore,
  tx: Row,
  reason: string,
  userId: string,
  externalPayoutRef?: string
) {
  const esc = store.transactions_escrow.find((e) => e.commande_id === tx.commande_id || e.transaction_id === tx.id);
  const prev = tx.status;
  const escrowAmount = Number(tx.escrow_amount ?? tx.amount ?? 0);
  const commission = Number(tx.commission ?? esc?.commission ?? Math.round((escrowAmount * Number(store.fee_settings.commission_percent ?? 3)) / 100));
  const sellerNet = Math.max(0, escrowAmount - commission);
  const target = resolveSellerPayoutTarget(store, tx);
  const payoutRef = externalPayoutRef || `DISB-${Date.now().toString().slice(-6)}`;

  // 1. Debit escrow locked balance (NEVER goes to buyer wallet; goes to Cyenoo + Seller Mobile Money)
  const lockedBefore = store.wallet.locked_balance;
  if (store.wallet.locked_balance >= escrowAmount) {
    store.wallet.locked_balance -= escrowAmount;
  }
  store.wallet.updated_at = nowIso(0);

  // 2. Take Cyenoo commission into Enterprise account
  store.enterprise_account.solde = Number(store.enterprise_account.solde || 0) + commission;
  store.enterprise_account.commissions_count = Number(store.enterprise_account.commissions_count || 0) + 1;
  store.enterprise_account.updated_at = nowIso(0);

  // 3. Record disbursement directly to seller's Flooz or Mixx by Yas withdrawal number
  store.disbursements.unshift({
    id: uuid(),
    commande_id: tx.commande_id,
    transaction_id: tx.id,
    vendeur_telephone: target.phone,
    vendeur_operateur: target.operator,
    montant_brut: escrowAmount,
    commission_cyenoo: commission,
    montant_vendeur: sellerNet,
    payout_reference: payoutRef,
    statut: "ENVOYE",
    reason,
    created_at: nowIso(0),
  });

  // 4. Update transactions_escrow & transactions
  tx.status = "completed";
  tx.escrow_statut = "LIBERE";
  tx.funding_status = "released";
  tx.commission = commission;
  tx.seller_net = sellerNet;
  tx.payout_reference = payoutRef;
  tx.payout_status = "ENVOYE";
  tx.payout_phone = target.phone;
  tx.payout_operator = target.operator;
  tx.updated_at = nowIso(0);

  if (esc) {
    esc.statut = "LIBERE";
    esc.commission = commission;
    esc.montant_vendeur = sellerNet;
    esc.payout_reference = payoutRef;
    esc.payout_status = "ENVOYE";
    esc.updated_at = nowIso(0);
  }

  store.wallet_ledger.unshift({
    id: uuid(),
    wallet_id: store.wallet.id,
    entry_type: "release",
    amount: escrowAmount,
    balance_before: store.wallet.balance,
    balance_after: store.wallet.balance,
    locked_before: lockedBefore,
    locked_after: store.wallet.locked_balance,
    description: `Escrow libéré (${tx.commande_id}) → ${target.operator} ${target.phone} (${sellerNet.toLocaleString("fr-FR")} F · Comm. ${commission.toLocaleString("fr-FR")} F)`,
    created_at: nowIso(0),
  });

  store.transaction_status_history.push({
    id: uuid(),
    transaction_id: tx.id,
    from_status: prev,
    to_status: "completed",
    reason,
    created_at: nowIso(0),
  });

  store.notifications.unshift({
    id: uuid(),
    user_id: userId,
    title: "Paiement libéré vers vendeur",
    message: `${sellerNet.toLocaleString("fr-FR")} F transférés directement vers ${target.operator} (${target.phone}) pour commande ${tx.commande_id}. Commission Cyenoo : ${commission.toLocaleString("fr-FR")} F.`,
    is_read: false,
    created_at: nowIso(0),
  });

  store.invoices.unshift({
    id: uuid(),
    transaction_id: tx.id,
    buyer_id: userId,
    seller_id: tx.seller_id || null,
    invoice_number: `CY-${tx.commande_id.replace("#", "")}`,
    currency: "XOF",
    gross_amount: escrowAmount,
    safepay_fee: commission,
    provider_fee: 0,
    payout_fee: 0,
    buyer_total: escrowAmount,
    seller_net: sellerNet,
    status: "paid",
    issued_at: nowIso(0),
  });

  pushAudit(
    store,
    "escrow_released_disbursed",
    `Commande ${tx.commande_id} libérée : ${sellerNet} F → ${target.operator} ${target.phone} (Comm. Cyenoo : ${commission} F)`
  );
}

function runAutoReleaseCheck(store: TestStore, userId: string): number {
  const nowMs = Date.now();
  let count = 0;
  for (const tx of store.transactions) {
    if (tx.escrow_statut === "EXPEDIE" && tx.auto_release_at) {
      const dueMs = new Date(tx.auto_release_at).getTime();
      if (Number.isFinite(dueMs) && nowMs >= dueMs) {
        void settleReleaseToSeller(
          store,
          tx,
          "Validation automatique après expiration du délai de 72h",
          userId,
          `AUTO72H-${Date.now().toString().slice(-6)}`
        );
        count++;
      }
    }
  }
  if (count > 0) {
    saveStore(store);
  }
  return count;
}

function getTableRows(store: TestStore, table: string): Row[] {
  switch (table) {
    case "transactions":
      return store.transactions;
    case "transactions_escrow":
      return store.transactions_escrow;
    case "rechargements":
      return store.rechargements;
    case "disbursements":
      return store.disbursements;
    case "transaction_status_history":
      return store.transaction_status_history;
    case "transaction_fee_snapshots":
      return store.transaction_fee_snapshots;
    case "wallet_ledger":
      return store.wallet_ledger;
    case "notifications":
      return store.notifications;
    case "disputes":
      return store.disputes;
    case "dispute_events":
      return store.dispute_events;
    case "dispute_evidence":
      return store.dispute_evidence;
    case "invoices":
      return store.invoices;
    case "support_tickets":
      return store.support_tickets;
    case "support_messages":
      return store.support_messages;
    case "feedback":
      return store.feedback;
    case "feature_flags":
      return store.feature_flags;
    case "safepay_fee_settings":
      return [store.fee_settings];
    case "payment_providers":
      return store.providers;
    case "payment_provider_methods":
      return store.methods;
    case "platform_fees":
      return store.disbursements.map((d) => ({
        id: `fee-${d.id}`,
        amount: d.commission_cyenoo ?? 0,
        currency: "XOF",
        reason: `Commission Cyenoo — ${d.commande_id}`,
        transaction_id: d.transaction_id,
        created_at: d.created_at,
      }));
    case "user_security":
      return [store.security];
    case "profiles":
      return store.profile ? [store.profile] : [];
    case "accounts":
      return store.account ? [store.account] : [];
    case "wallets":
      return [store.wallet];
    default:
      return [];
  }
}

function setTableRows(store: TestStore, table: string, rows: Row[]) {
  switch (table) {
    case "transactions":
      store.transactions = rows;
      break;
    case "transactions_escrow":
      store.transactions_escrow = rows;
      break;
    case "rechargements":
      store.rechargements = rows;
      break;
    case "notifications":
      store.notifications = rows;
      break;
    case "support_tickets":
      store.support_tickets = rows;
      break;
    case "support_messages":
      store.support_messages = rows;
      break;
    case "feedback":
      store.feedback = rows;
      break;
    case "disputes":
      store.disputes = rows;
      break;
    case "feature_flags":
      store.feature_flags = rows;
      break;
    case "profiles":
      if (rows[0]) store.profile = rows[0] as TestStore["profile"];
      break;
    case "accounts":
      if (rows[0]) store.account = rows[0] as TestStore["account"];
      break;
    case "user_security":
      if (rows[0]) store.security = rows[0] as TestStore["security"];
      break;
  }
}

function createQueryBuilder(table: string) {
  let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  let payload: any = null;
  const filters: Array<(row: Row) => boolean> = [];
  let orderBy: { col: string; ascending: boolean } | null = null;
  let maxRows: number | null = null;
  let singleMode: "none" | "single" | "maybeSingle" = "none";

  const execute = () => {
    const store = loadStore();
    if (table === "transactions" || table === "transactions_escrow") {
      runAutoReleaseCheck(store, store.session?.user?.id || "11111111-1111-4111-8111-111111111111");
    }
    const rows = getTableRows(store, table);

    if (op === "insert" || op === "upsert") {
      const items = Array.isArray(payload) ? payload : [payload];
      const inserted = items.map((item) => {
        const record: Row = {
          id: item.id || uuid(),
          created_at: item.created_at || nowIso(0),
          updated_at: item.updated_at || nowIso(0),
          ...item,
        };
        if (table === "support_tickets" && !record.status) record.status = "open";
        return record;
      });
      if (table === "user_security") {
        store.security = { ...store.security, ...inserted[0] };
        saveStore(store);
        return { data: singleMode === "none" ? [store.security] : store.security, error: null };
      }
      const next = [...inserted, ...rows];
      setTableRows(store, table, next);
      saveStore(store);
      const out = singleMode !== "none" ? inserted[0] ?? null : inserted;
      return { data: out, error: null };
    }

    if (op === "update") {
      const updated: Row[] = [];
      const next = rows.map((row) => {
        if (filters.every((fn) => fn(row))) {
          const merged = { ...row, ...payload, updated_at: nowIso(0) };
          updated.push(merged);
          return merged;
        }
        return row;
      });
      setTableRows(store, table, next);
      saveStore(store);
      return { data: singleMode !== "none" ? updated[0] ?? null : updated, error: null };
    }

    if (op === "delete") {
      const next = rows.filter((row) => !filters.every((fn) => fn(row)));
      setTableRows(store, table, next);
      saveStore(store);
      return { data: null, error: null };
    }

    let result = rows.filter((row) => filters.every((fn) => fn(row)));
    if (orderBy) {
      const { col, ascending } = orderBy;
      result = [...result].sort((a, b) => {
        const av = a[col] ?? "";
        const bv = b[col] ?? "";
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * (ascending ? 1 : -1);
      });
    }
    if (maxRows !== null) {
      result = result.slice(0, maxRows);
    }

    if (singleMode === "single" || singleMode === "maybeSingle") {
      return { data: result[0] ?? null, error: null };
    }
    return { data: result, error: null };
  };

  const chain: any = {
    select: () => chain,
    insert: (data: any) => {
      op = "insert";
      payload = data;
      return chain;
    },
    update: (data: any) => {
      op = "update";
      payload = data;
      return chain;
    },
    upsert: (data: any) => {
      op = "upsert";
      payload = data;
      return chain;
    },
    delete: () => {
      op = "delete";
      return chain;
    },
    eq: (col: string, val: any) => {
      filters.push((row) => row[col] === val);
      return chain;
    },
    neq: (col: string, val: any) => {
      filters.push((row) => row[col] !== val);
      return chain;
    },
    or: () => chain,
    in: (col: string, vals: any[]) => {
      filters.push((row) => vals.includes(row[col]));
      return chain;
    },
    order: (col: string, opts?: { ascending?: boolean }) => {
      orderBy = { col, ascending: opts?.ascending ?? true };
      return chain;
    },
    limit: (n: number) => {
      maxRows = n;
      return chain;
    },
    range: (from: number, to: number) => {
      maxRows = to - from + 1;
      return chain;
    },
    single: () => {
      singleMode = "single";
      return Promise.resolve(execute());
    },
    maybeSingle: () => {
      singleMode = "maybeSingle";
      return Promise.resolve(execute());
    },
    then: (resolve: (v: any) => any, reject?: (e: any) => any) =>
      Promise.resolve(execute()).then(resolve, reject),
  };

  return chain;
}

function makeTimeseries(store: TestStore, days = 14) {
  const count = Math.max(7, Math.min(31, Number(days || 14)));
  const out: Row[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const dayTx = store.transactions.filter((t) => String(t.created_at).slice(0, 10) === date);
    const vol = dayTx.reduce((s, t) => s + Number(t.amount || 0), 0);
    const rev = dayTx
      .filter((t) => t.escrow_statut === "LIBERE")
      .reduce((s, t) => s + Number(t.commission || 0), 0);
    out.push({
      date,
      bucket: date,
      new_users: i === 0 && store.profile ? 1 : 0,
      transactions: dayTx.length,
      transaction_volume: vol,
      revenue: rev,
      safepay_revenue: rev,
      deposits: store.rechargements
        .filter((r) => r.statut === "CONFIRME" && String(r.created_at).slice(0, 10) === date)
        .reduce((s, r) => s + Number(r.montant || 0), 0),
      withdrawals: 0,
      active_users: dayTx.length,
      traffic: dayTx.length,
    });
  }
  return out;
}

export function createStubSupabaseClient(): SupabaseClient {
  return {
    auth: {
      getSession: async () => {
        const store = loadStore();
        return { data: { session: store.session }, error: null };
      },
      getUser: async () => {
        const store = loadStore();
        return { data: { user: store.session?.user ?? null }, error: null };
      },
      signInWithOtp: async ({ phone }: { phone: string }) => {
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem("cyenoo-test-pending-phone", phone);
          } catch {}
        }
        return { data: { user: null, session: null }, error: null };
      },
      verifyOtp: async ({ phone, token }: { phone?: string; token: string }) => {
        if (!/^\d{6}$/.test(token)) {
          return {
            data: { user: null, session: null },
            error: { message: "Entrez un code OTP à 6 chiffres (mode test : ex. 123456)." },
          };
        }
        const store = loadStore();
        const userId = store.profile?.id || "11111111-1111-4111-8111-111111111111";
        const resolvedPhone = normalizePhone(
          phone ||
            (typeof window !== "undefined" ? window.localStorage.getItem("cyenoo-test-pending-phone") : null) ||
            "+22890000000"
        );

        const session = {
          access_token: "test-access-token",
          refresh_token: "test-refresh-token",
          user: {
            id: userId,
            phone: resolvedPhone,
            user_metadata: {
              full_name: store.profile?.full_name || "Utilisateur Cyenoo",
              country: store.profile?.country || "TG",
              role: store.profile?.role || "user",
              payout_operator: store.profile?.payout_operator || "Mixx by Yas (Togocel)",
              payout_phone: store.profile?.payout_phone || resolvedPhone,
            },
          },
        };
        store.session = session;
        if (store.profile) {
          store.profile.phone = resolvedPhone;
          store.profile.phone_verified = true;
          if (!store.profile.payout_phone) store.profile.payout_phone = resolvedPhone;
        }
        saveStore(store);
        emitAuth("SIGNED_IN", session);
        return { data: { user: session.user, session }, error: null };
      },
      setSession: async ({ access_token, refresh_token }: { access_token: string; refresh_token: string }) => {
        const store = loadStore();
        if (store.session) {
          store.session.access_token = access_token;
          store.session.refresh_token = refresh_token;
          saveStore(store);
        }
        return { data: { user: store.session?.user ?? null, session: store.session }, error: null };
      },
      signOut: async () => {
        const store = loadStore();
        store.session = null;
        saveStore(store);
        emitAuth("SIGNED_OUT", null);
        return { error: null };
      },
      updateUser: async ({ data }: { data?: Row }) => {
        const store = loadStore();
        if (!store.session) {
          return { data: { user: null }, error: { message: "Session expirée." } };
        }
        store.session.user.user_metadata = {
          ...store.session.user.user_metadata,
          ...(data || {}),
        };
        if (store.profile) {
          store.profile = {
            ...store.profile,
            full_name: data?.full_name ?? store.profile.full_name,
            country: data?.country ?? store.profile.country,
            role: data?.role ?? store.profile.role,
            payout_operator: data?.payout_operator
              ? normalizeEscrowOperator(data.payout_operator)
              : store.profile.payout_operator,
            payout_phone: data?.payout_phone ? normalizePhone(data.payout_phone) : store.profile.payout_phone,
            updated_at: nowIso(0),
          };
        }
        saveStore(store);
        return { data: { user: store.session.user }, error: null };
      },
      exchangeCodeForSession: async () => {
        const store = loadStore();
        return { data: { user: store.session?.user ?? null, session: store.session }, error: null };
      },
      onAuthStateChange: (cb: (event: string, session: any) => void) => {
        listeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                listeners.delete(cb);
              },
            },
          },
        };
      },
      passkey: {
        list: async () => {
          const store = loadStore();
          return { data: store.security.biometric_enabled ? [{ id: "test-passkey-1" }] : [], error: null };
        },
        delete: async () => ({ error: null }),
      },
      registerPasskey: async () => {
        const store = loadStore();
        store.security.biometric_enabled = true;
        saveStore(store);
        return { data: { id: "test-passkey-1" }, error: null };
      },
      signInWithPasskey: async () => ({ data: { verified: true }, error: null }),
    },

    channel: () => {
      const ch: any = {
        on: () => ch,
        subscribe: () => ch,
      };
      return ch;
    },
    removeChannel: async () => "ok",

    rpc: async (fn: string, args: Row = {}) => {
      const store = loadStore();
      const userId = store.session?.user.id || "11111111-1111-4111-8111-111111111111";

      switch (fn) {
        case "is_admin":
          return { data: Boolean(store.session), error: null };

        case "get_my_profile": {
          if (!store.session) return { data: null, error: null };
          if (!store.profile) {
            const pPhone = store.session.user.phone || "+22890000000";
            return {
              data: {
                id: userId,
                full_name: null,
                phone: pPhone,
                country: store.session.user.user_metadata.country || "TG",
                role: store.session.user.user_metadata.role || "user",
                phone_verified: true,
                avatar_url: "",
                kyc_status: "verified",
                payout_operator: "Mixx by Yas (Togocel)",
                payout_phone: pPhone,
                qr_code: deriveCyenooAccountCode(userId, pPhone),
              },
              error: null,
            };
          }
          if (!store.profile.qr_code) {
            store.profile.qr_code = deriveCyenooAccountCode(store.profile.id, store.profile.phone);
            saveStore(store);
          }
          return { data: store.profile, error: null };
        }

        case "bootstrap_user_account": {
          if (!store.session) return { data: null, error: { message: "Session non trouvée." } };
          const fullName =
            store.session.user.user_metadata.full_name || store.profile?.full_name || "Utilisateur Cyenoo";
          const country = store.session.user.user_metadata.country || store.profile?.country || "TG";
          const role = args.p_role || store.session.user.user_metadata.role || store.profile?.role || "user";
          const phone = normalizePhone(store.session.user.phone || "+22890000000");
          const payoutOperator = normalizeEscrowOperator(
            args.p_payout_operator || store.session.user.user_metadata.payout_operator || store.profile?.payout_operator
          );
          const payoutPhone = normalizePhone(
            args.p_payout_phone || store.session.user.user_metadata.payout_phone || store.profile?.payout_phone || phone
          );
          const qrCode = store.profile?.qr_code || deriveCyenooAccountCode(userId, phone);

          store.profile = {
            id: userId,
            full_name: fullName,
            phone,
            country,
            role,
            phone_verified: true,
            avatar_url: store.profile?.avatar_url || "",
            kyc_status: "verified",
            payout_operator: payoutOperator,
            payout_phone: payoutPhone,
            qr_code: qrCode,
            created_at: store.profile?.created_at || nowIso(0),
            updated_at: nowIso(0),
          };
          store.account = {
            id: store.wallet.account_id,
            user_id: userId,
            phone,
            name: fullName,
            country,
            is_active: true,
            created_at: store.account?.created_at || nowIso(0),
            updated_at: nowIso(0),
          };
          saveStore(store);
          return { data: { onboarding_complete: true, profile: store.profile }, error: null };
        }

        case "update_seller_payout": {
          if (!store.profile) return { data: null, error: { message: "Profil introuvable." } };
          const payoutPhone = normalizePhone(args.p_payout_phone);
          if (!/^\+\d{8,15}$/.test(payoutPhone)) {
            return { data: null, error: { message: "Numéro de retrait invalide." } };
          }
          const payoutOperator = normalizeEscrowOperator(args.p_payout_operator);
          store.profile.payout_operator = payoutOperator;
          store.profile.payout_phone = payoutPhone;
          store.profile.updated_at = nowIso(0);
          pushAudit(store, "seller_payout_updated", `Numéro de retrait mis à jour : ${payoutOperator} ${payoutPhone}`);
          saveStore(store);
          return { data: store.profile, error: null };
        }

        case "get_my_account":
          return { data: store.account, error: null };

        case "get_my_wallet": {
          runAutoReleaseCheck(store, userId);
          return { data: store.wallet, error: null };
        }

        case "get_my_security":
          return { data: { biometric_enabled: store.security.biometric_enabled }, error: null };

        case "set_my_biometric":
          store.security.biometric_enabled = !!args.p_enabled;
          saveStore(store);
          return { data: true, error: null };

        case "verify_my_pin":
          return {
            data: !store.security.pin_hash || store.security.pin_hash === String(args.p_pin || ""),
            error: null,
          };

        case "set_my_pin":
          store.security.pin_hash = String(args.p_pin || "");
          saveStore(store);
          return { data: true, error: null };

        case "calculate_transaction_fees":
          return { data: calcFees(Number(args.p_amount || 0), store.fee_settings), error: null };

        case "check_auto_release_escrow": {
          const released = runAutoReleaseCheck(store, userId);
          return { data: { released_count: released }, error: null };
        }

        // ---- Recharge Intent (EN_ATTENTE only, never adds money directly) ----
        case "create_recharge_intent": {
          if (isFlagEnabled(store, "maintenance_mode", false)) {
            return { data: null, error: { message: "Plateforme en maintenance temporaire." } };
          }
          if (!isFlagEnabled(store, "deposits_enabled", true)) {
            return { data: null, error: { message: "Les recharges sont temporairement désactivées." } };
          }
          if (!store.profile?.phone_verified) {
            return { data: null, error: { message: "Vérifiez votre numéro par OTP avant d'utiliser le portefeuille." } };
          }
          const montant = Math.round(Number(args.p_montant || 0));
          const operateur = normalizeEscrowOperator(args.p_operateur);
          const telephone = normalizePhone(args.p_telephone);
          const ref = String(args.p_reference_operateur || `RCH-${Date.now()}`);
          const rec = {
            id: uuid(),
            user_id: userId,
            account_id: store.wallet.account_id,
            montant,
            operateur,
            telephone,
            statut: "EN_ATTENTE",
            reference_operateur: ref,
            aggregateur: String(args.p_aggregateur || "sandbox_ussd"),
            created_at: nowIso(0),
            confirmed_at: null,
          };
          store.rechargements.unshift(rec);
          pushAudit(store, "recharge_initiated", `${montant} F via ${operateur} (${ref}) — EN_ATTENTE`);
          saveStore(store);
          return { data: rec, error: null };
        }

        // ---- Recharge Confirmation (STRICTLY via verified /api/webhooks/payment response) ----
        case "confirm_recharge_by_webhook": {
          const ref = String(args.p_reference_operateur || "").trim();
          const amount = Math.round(Number(args.p_montant || 0));
          const operateur = normalizeEscrowOperator(args.p_operateur);
          if (!ref || amount <= 0) {
            return { data: null, error: { message: "Payload webhook invalide." } };
          }
          let rec = store.rechargements.find((r) => r.reference_operateur === ref);
          if (rec && rec.statut === "CONFIRME") {
            return { data: { already_confirmed: true, wallet: store.wallet }, error: null };
          }
          const before = store.wallet.balance;
          store.wallet.balance = before + amount;
          store.wallet.solde = store.wallet.balance;
          store.wallet.updated_at = nowIso(0);

          if (!rec) {
            rec = {
              id: uuid(),
              user_id: userId,
              account_id: store.wallet.account_id,
              montant: amount,
              operateur,
              telephone: normalizePhone(args.p_telephone || store.profile?.phone),
              statut: "CONFIRME",
              reference_operateur: ref,
              aggregateur: "webhook",
              created_at: nowIso(0),
              confirmed_at: nowIso(0),
            };
            store.rechargements.unshift(rec);
          } else {
            rec.statut = "CONFIRME";
            rec.confirmed_at = nowIso(0);
          }

          store.wallet_ledger.unshift({
            id: uuid(),
            wallet_id: store.wallet.id,
            entry_type: "deposit",
            amount,
            balance_before: before,
            balance_after: store.wallet.balance,
            locked_before: store.wallet.locked_balance,
            locked_after: store.wallet.locked_balance,
            description: `Rechargement ${operateur} confirmé par webhook (${ref})`,
            created_at: nowIso(0),
          });

          const notifMsg = `Votre portefeuille a été rechargé de ${amount.toLocaleString("fr-FR")} F. Nouveau solde : ${store.wallet.balance.toLocaleString("fr-FR")} F.`;
          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: "Portefeuille rechargé",
            message: notifMsg,
            is_read: false,
            created_at: nowIso(0),
          });
          pushAudit(store, "recharge_webhook_confirmed", `${ref} (+${amount} F) → Nouveau solde ${store.wallet.balance} F`);
          saveStore(store);
          return { data: { confirmed: true, wallet: store.wallet, message: notifMsg }, error: null };
        }

        // ---- Order Creation + Atomic Wallet Debit -> PAYE_BLOQUE ----
        case "create_cyenoo_transaction": {
          if (isFlagEnabled(store, "maintenance_mode", false)) {
            return { data: null, error: { message: "Plateforme en maintenance temporaire." } };
          }
          if (!isFlagEnabled(store, "transfers_enabled", true)) {
            return { data: null, error: { message: "Les commandes sont temporairement désactivées." } };
          }
          if (store.account && store.account.is_active === false) {
            return { data: null, error: { message: "Votre compte est temporairement suspendu." } };
          }
          if (!store.profile?.phone_verified) {
            return {
              data: null,
              error: { message: "Votre numéro doit être vérifié par OTP avant d'utiliser votre portefeuille." },
            };
          }
          if (args.p_payment_source === "direct_mm") {
            return {
              data: null,
              error: { message: "Le paiement direct lors de la commande est désactivé. Utilisez votre portefeuille prépayé." },
            };
          }

          const amount = Math.round(Number(args.p_amount || 0));
          const sellerPhone = normalizePhone(args.p_recipient_phone);
          const myPhone = normalizePhone(store.profile?.phone || store.session?.user?.phone);

          if (!Number.isFinite(amount) || amount <= 0) {
            return { data: null, error: { message: "Montant invalide." } };
          }
          if (!sellerPhone || sellerPhone.length < 8) {
            return { data: null, error: { message: "Numéro du vendeur invalide." } };
          }
          // Rule 4: Cannot order own product
          if (myPhone && sellerPhone === myPhone) {
            return { data: null, error: { message: "Vous ne pouvez pas commander votre propre produit." } };
          }
          // Rule C: Check wallet balance >= order amount BEFORE creating anything
          if (store.wallet.balance < amount) {
            return {
              data: null,
              error: {
                message: `Solde insuffisant (${store.wallet.balance.toLocaleString("fr-FR")} F disponibles). Veuillez recharger votre portefeuille.`,
              },
            };
          }

          const fees = calcFees(amount, store.fee_settings);
          const id = uuid();
          store.order_seq = Number(store.order_seq || 100) + 1;
          const commandeId = `#${store.order_seq}`;
          const recipientOperator = normalizeEscrowOperator(args.p_recipient_operator);
          const sellerProfile = store.extra_users.find((u) => normalizePhone(u.phone) === sellerPhone);

          // Atomic wallet debit -> locked escrow
          const balBefore = store.wallet.balance;
          const lockedBefore = store.wallet.locked_balance;
          store.wallet.balance = balBefore - amount;
          store.wallet.solde = store.wallet.balance;
          store.wallet.locked_balance = lockedBefore + amount;
          store.wallet.updated_at = nowIso(0);

          const tx = {
            id,
            commande_id: commandeId,
            account_id: store.wallet.account_id,
            buyer_phone: myPhone,
            seller_id: sellerProfile?.id || null,
            seller_phone: sellerPhone,
            seller_country: args.p_corridor_country || "TG",
            description: String(args.p_description || "").trim(),
            amount,
            commission: fees.safepay_fee,
            currency: "XOF",
            status: "funded",
            escrow_statut: "BLOQUE" as EscrowStatut,
            delivery_delay: args.p_delivery_delay || null,
            conditions: args.p_conditions || null,
            expedie_at: null,
            auto_release_at: null,
            payout_reference: null,
            payout_status: null,
            created_at: nowIso(0),
            updated_at: nowIso(0),
            buyer_total: amount,
            escrow_amount: amount,
            seller_net: fees.seller_net,
            provider_code: "wallet",
            payment_method: "Portefeuille prépayé Cyenoo",
            payment_source: "wallet",
            recipient_operator: recipientOperator,
            buyer_operator: null,
            funding_status: "funded",
            corridor_country: args.p_corridor_country || "TG",
          };

          const escrowRow = {
            id: uuid(),
            commande_id: commandeId,
            transaction_id: id,
            acheteur_id: userId,
            vendeur_id: sellerProfile?.id || null,
            vendeur_telephone: sellerPhone,
            vendeur_operateur: sellerProfile?.payout_operator || recipientOperator,
            description: tx.description,
            montant_total: amount,
            montant_bloque: amount,
            commission: fees.safepay_fee,
            montant_vendeur: fees.seller_net,
            statut: "BLOQUE" as EscrowStatut,
            expedie_at: null,
            auto_release_at: null,
            payout_reference: null,
            payout_status: null,
            created_at: nowIso(0),
            updated_at: nowIso(0),
          };

          store.transactions.unshift(tx);
          store.transactions_escrow.unshift(escrowRow);

          store.wallet_ledger.unshift({
            id: uuid(),
            wallet_id: store.wallet.id,
            entry_type: "lock",
            amount,
            balance_before: balBefore,
            balance_after: store.wallet.balance,
            locked_before: lockedBefore,
            locked_after: store.wallet.locked_balance,
            description: `Commande ${commandeId} bloquée — ${tx.description}`,
            created_at: nowIso(0),
          });

          store.transaction_status_history.push({
            id: uuid(),
            transaction_id: id,
            from_status: null,
            to_status: "BLOQUE",
            reason: `Paiement de ${amount.toLocaleString("fr-FR")} F bloqué depuis le portefeuille`,
            created_at: nowIso(0),
          });

          store.transaction_fee_snapshots.push({
            id: uuid(),
            transaction_id: id,
            configuration_version: store.fee_settings.version || 2,
            ...fees,
            provider_code: "wallet",
            currency: "XOF",
          });

          // Mandatory notifications (Buyer + Seller)
          store.notifications.unshift(
            {
              id: uuid(),
              user_id: userId,
              title: `Commande ${commandeId} — Fonds bloqués`,
              message: `${amount.toLocaleString("fr-FR")} F bloqués depuis votre portefeuille pour commande ${commandeId}.`,
              is_read: false,
              created_at: nowIso(0),
            },
            {
              id: uuid(),
              user_id: sellerProfile?.id || userId,
              title: `Notification vendeur (${sellerPhone})`,
              message: `Paiement de ${amount.toLocaleString("fr-FR")} F bloqué pour commande ${commandeId}. Vous pouvez expédier.`,
              is_read: false,
              created_at: nowIso(0),
            }
          );

          pushAudit(
            store,
            "escrow_order_blocked",
            `Commande ${commandeId} (${amount} F) bloquée pour vendeur ${sellerPhone} (${recipientOperator})`
          );
          saveStore(store);
          return { data: id, error: null };
        }

        // Prevent repaying any blocked order
        case "fund_transaction_from_wallet": {
          const tx = store.transactions.find((t) => t.id === args.p_transaction_id);
          if (!tx) return { data: null, error: { message: "Commande introuvable." } };
          if (tx.escrow_statut !== "UNFUNDED" && tx.status !== "pending") {
            return {
              data: null,
              error: { message: "Cette commande est déjà payée et bloquée en escrow." },
            };
          }
          return { data: true, error: null };
        }

        // ---- Seller marks shipped -> EXPEDIE + 72h auto-release timer ----
        case "mark_escrow_shipped": {
          const tx = store.transactions.find(
            (t) => t.id === args.p_transaction_id || t.commande_id === args.p_commande_id
          );
          if (!tx) return { data: null, error: { message: "Commande introuvable." } };
          if (tx.escrow_statut !== "BLOQUE") {
            return {
              data: null,
              error: { message: "Seule une commande PAYE_BLOQUE peut être marquée expédiée." },
            };
          }
          const shippedAt = nowIso(0);
          const autoReleaseAt = nowIso(72 * 3600 * 1000);
          tx.status = "delivered";
          tx.escrow_statut = "EXPEDIE";
          tx.expedie_at = shippedAt;
          tx.auto_release_at = autoReleaseAt;
          tx.updated_at = shippedAt;

          const esc = store.transactions_escrow.find((e) => e.transaction_id === tx.id);
          if (esc) {
            esc.statut = "EXPEDIE";
            esc.expedie_at = shippedAt;
            esc.auto_release_at = autoReleaseAt;
            esc.updated_at = shippedAt;
          }

          store.transaction_status_history.push({
            id: uuid(),
            transaction_id: tx.id,
            from_status: "BLOQUE",
            to_status: "EXPEDIE",
            reason: "Colis marqué comme expédié par le vendeur",
            created_at: shippedAt,
          });

          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: `Colis expédié — ${tx.commande_id}`,
            message: `Votre commande ${tx.commande_id} (${tx.description}) a été expédiée. Confirmez la réception dès livraison (validation auto sous 72 h).`,
            is_read: false,
            created_at: shippedAt,
          });

          pushAudit(store, "escrow_shipped", `Commande ${tx.commande_id} marquée expédiée (auto-libération 72h)`);
          saveStore(store);
          return { data: tx, error: null };
        }

        // ---- Buyer validates receipt -> 3% Cyenoo commission + Direct Seller Payout ----
        case "release_escrow_payment": {
          const tx = store.transactions.find((t) => t.id === args.p_transaction_id);
          if (!tx) return { data: null, error: { message: "Commande introuvable." } };
          if (tx.escrow_statut === "LIBERE" || tx.escrow_statut === "REMBOURSE") {
            return { data: null, error: { message: "Cette commande a déjà été clôturée." } };
          }
          if (tx.escrow_statut === "LITIGE") {
            return {
              data: null,
              error: { message: "Commande en litige : seul l'administrateur peut trancher." },
            };
          }
          await settleReleaseToSeller(
            store,
            tx,
            "Réception confirmée par l'acheteur",
            userId,
            args.p_payout_reference
          );
          saveStore(store);
          return { data: tx, error: null };
        }

        // ---- Buyer opens dispute with Category + Text + Image ----
        case "open_escrow_dispute": {
          if (!isFlagEnabled(store, "disputes_enabled", true)) {
            return { data: null, error: { message: "L'ouverture de litige est temporairement désactivée." } };
          }
          const tx = store.transactions.find((t) => t.id === args.p_transaction_id);
          if (!tx) return { data: null, error: { message: "Commande introuvable." } };
          if (tx.escrow_statut === "LIBERE" || tx.escrow_statut === "REMBOURSE") {
            return { data: null, error: { message: "Impossible d'ouvrir un litige sur une commande clôturée." } };
          }
          const category = String(args.p_category || "").trim();
          const description = String(args.p_description || "").trim();
          const evidenceUrl = args.p_evidence_url ? String(args.p_evidence_url) : null;
          if (!category || !description) {
            return { data: null, error: { message: "Choisissez une rubrique et expliquez brièvement le problème." } };
          }

          tx.status = "disputed";
          tx.escrow_statut = "LITIGE";
          tx.updated_at = nowIso(0);

          const esc = store.transactions_escrow.find((e) => e.transaction_id === tx.id);
          if (esc) {
            esc.statut = "LITIGE";
            esc.updated_at = nowIso(0);
          }

          const dispute = {
            id: uuid(),
            transaction_id: tx.id,
            commande_id: tx.commande_id,
            opened_by: userId,
            opened_by_name: store.profile?.full_name || "Acheteur",
            opened_by_phone: store.profile?.phone || "+22890000000",
            category,
            reason: category,
            description,
            evidence_url: evidenceUrl,
            status: "open",
            resolution: null,
            created_at: nowIso(0),
          };
          store.disputes.unshift(dispute);

          store.transaction_status_history.push({
            id: uuid(),
            transaction_id: tx.id,
            from_status: "BLOQUE",
            to_status: "LITIGE",
            reason: `${category} — ${description}`,
            created_at: nowIso(0),
          });

          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: `Litige ouvert — ${tx.commande_id}`,
            message: `${category} : les ${Number(tx.amount).toLocaleString("fr-FR")} F restent bloqués en attente de décision de l'administrateur.`,
            is_read: false,
            created_at: nowIso(0),
          });

          pushAudit(store, "escrow_dispute_opened", `Litige ouvert sur ${tx.commande_id} (${category})`);
          saveStore(store);
          return { data: dispute, error: null };
        }

        case "create_transaction_mm_collect_intent":
          return {
            data: null,
            error: { message: "Le paiement direct lors de la commande est désactivé. Rechargez votre portefeuille." },
          };

        case "confirm_direct_qr_transfer": {
          const amount = Math.round(Number(args.p_montant || 0));
          const transferCode = String(args.p_transfer_code || `QRT-${Date.now()}`);
          const phone = normalizePhone(args.p_recipient_phone);
          const operator = normalizeEscrowOperator(args.p_recipient_operator);
          const desc = String(args.p_description || "Envoi direct QR");
          const payoutRef = String(args.p_payout_reference || `QRDIR-${Date.now()}`);
          if (!Number.isFinite(amount) || amount <= 0) {
            return { data: null, error: { message: "Montant invalide." } };
          }
          if (store.wallet.balance < amount) {
            return { data: null, error: { message: "Solde insuffisant pour cet envoi direct." } };
          }
          if (store.disbursements.some((d) => d.commande_id === transferCode)) {
            return { data: { already_sent: true, wallet: store.wallet }, error: null };
          }
          const balBefore = store.wallet.balance;
          store.wallet.balance = balBefore - amount;
          store.wallet.solde = store.wallet.balance;
          store.wallet.updated_at = nowIso(0);

          const matchedRecipient = store.extra_users.find((u) => normalizePhone(u.phone) === phone);
          if (matchedRecipient) {
            matchedRecipient.wallet_balance = Number(matchedRecipient.wallet_balance || 0) + amount;
          }

          store.wallet_ledger.unshift({
            id: uuid(),
            wallet_id: store.wallet.id,
            entry_type: "direct_qr_send",
            amount,
            balance_before: balBefore,
            balance_after: store.wallet.balance,
            locked_before: store.wallet.locked_balance,
            locked_after: store.wallet.locked_balance,
            description: `Envoi direct QR (${transferCode}) → ${matchedRecipient?.full_name || phone} (${operator})`,
            created_at: nowIso(0),
          });

          const txId = uuid();
          store.transactions.unshift({
            id: txId,
            commande_id: transferCode,
            account_id: store.wallet.account_id,
            buyer_phone: normalizePhone(store.profile?.phone || store.session?.user?.phone),
            seller_id: matchedRecipient?.id || null,
            seller_phone: phone,
            seller_country: "TG",
            description: `${desc} (Direct QR)`,
            amount,
            commission: 0,
            currency: "XOF",
            status: "completed",
            escrow_statut: "LIBERE",
            delivery_delay: null,
            conditions: null,
            expedie_at: nowIso(0),
            auto_release_at: null,
            payout_reference: payoutRef,
            payout_status: "ENVOYE_DIRECT",
            created_at: nowIso(0),
            updated_at: nowIso(0),
            buyer_total: amount,
            escrow_amount: 0,
            seller_net: amount,
            provider_code: "wallet",
            payment_method: "QR Direct sans escrow",
            payment_source: "wallet",
            recipient_operator: operator,
            buyer_operator: null,
            funding_status: "funded",
            corridor_country: "TG",
          });

          store.disbursements.unshift({
            id: uuid(),
            commande_id: transferCode,
            payout_reference: payoutRef,
            amount,
            phone,
            operator,
            status: "ENVOYE_DIRECT",
            created_at: nowIso(0),
          });

          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: "Envoi QR direct effectué",
            message: `${amount.toLocaleString("fr-FR")} F envoyés directement vers ${matchedRecipient?.full_name || phone} (${operator}) sans escrow. Réf : ${payoutRef}`,
            is_read: false,
            created_at: nowIso(0),
          });
          pushAudit(store, "direct_qr_transfer_sent", `${transferCode}: ${amount} F → ${phone} (${operator})`);
          saveStore(store);
          return { data: { success: true, payout_reference: payoutRef, wallet: store.wallet }, error: null };
        }

        case "mark_notification_read": {
          const n = store.notifications.find((x) => x.id === args.p_notification_id);
          if (n) n.is_read = true;
          saveStore(store);
          return { data: true, error: null };
        }

        // ---- Admin RPCs ----
        case "admin_dashboard_stats": {
          runAutoReleaseCheck(store, userId);
          const allUsersCount = (store.profile ? 1 : 0) + store.extra_users.length;
          return {
            data: {
              users_count: allUsersCount,
              total_users: allUsersCount,
              wallets_count: allUsersCount,
              transactions_count: store.transactions.length,
              total_transactions: store.transactions.length,
              open_disputes: store.disputes.filter((d) => d.status === "open" || d.status === "under_review").length,
              open_tickets: store.support_tickets.filter((t) => t.status === "open" || t.status === "in_progress").length,
              pending_withdrawals: store.rechargements.filter((r) => r.statut === "EN_ATTENTE").length,
              volume_total: store.transactions.reduce((a, t) => a + Number(t.amount || 0), 0),
              fees_total: store.enterprise_account.solde,
              commissions_total: store.enterprise_account.solde,
              escrow_locked: store.wallet.locked_balance,
              wallet_balance: store.wallet.balance,
              rechargements_count: store.rechargements.length,
              disbursements_count: store.disbursements.length,
            },
            error: null,
          };
        }

        case "admin_overview_timeseries":
        case "admin_analytics_timeseries":
          return { data: makeTimeseries(store, args.p_days || 14), error: null };

        case "admin_list_rechargements":
          return { data: { items: store.rechargements }, error: null };

        case "admin_list_disbursements":
          return { data: { items: store.disbursements }, error: null };

        case "admin_enterprise_summary":
          return { data: store.enterprise_account, error: null };

        case "admin_list_users": {
          const activeUser = store.profile
            ? [
                {
                  ...store.profile,
                  email: null,
                  is_active: store.account?.is_active ?? true,
                  is_admin: false,
                  is_primary_session: true,
                  wallet_balance: store.wallet.balance,
                  locked_balance: store.wallet.locked_balance,
                },
              ]
            : [
                {
                  id: "11111111-1111-4111-8111-111111111111",
                  full_name: "Compte Principal",
                  email: null,
                  phone: "+22890000000",
                  payout_operator: "Mixx by Yas (Togocel)",
                  payout_phone: "+22890000000",
                  country: "TG",
                  role: "user",
                  phone_verified: true,
                  kyc_status: "verified",
                  created_at: nowIso(0),
                  is_active: store.account?.is_active ?? true,
                  is_admin: false,
                  is_primary_session: true,
                  wallet_balance: store.wallet.balance,
                  locked_balance: store.wallet.locked_balance,
                },
              ];
          const items = [...activeUser, ...store.extra_users];
          return { data: { items, total: items.length, limit: 50, offset: 0, has_more: false }, error: null };
        }

        case "admin_set_account_status": {
          const targetId = String(args.p_user_id || "");
          const nextActive = Boolean(args.p_is_active);
          if (targetId === store.profile?.id || targetId === "11111111-1111-4111-8111-111111111111") {
            if (store.account) store.account.is_active = nextActive;
            store.notifications.unshift({
              id: uuid(),
              user_id: userId,
              title: nextActive ? "Compte réactivé" : "Compte suspendu",
              message: nextActive
                ? "Votre compte Cyenoo est de nouveau actif."
                : "Votre compte a été temporairement suspendu par l'administration.",
              is_read: false,
              created_at: nowIso(0),
            });
          } else {
            const extra = store.extra_users.find((u) => u.id === targetId);
            if (extra) extra.is_active = nextActive;
          }
          pushAudit(store, "account_status_changed", `Utilisateur ${targetId} → ${nextActive ? "actif" : "suspendu"}`);
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_set_kyc_status": {
          const targetId = String(args.p_user_id || "");
          const nextKyc = String(args.p_kyc_status || "verified");
          if (store.profile && (targetId === store.profile.id || targetId === "11111111-1111-4111-8111-111111111111")) {
            store.profile.kyc_status = nextKyc;
          } else {
            const extra = store.extra_users.find((u) => u.id === targetId);
            if (extra) extra.kyc_status = nextKyc;
          }
          pushAudit(store, "kyc_updated", `KYC utilisateur ${targetId} → ${nextKyc}`);
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_adjust_wallet": {
          const targetId = String(args.p_user_id || "");
          const delta = Number(args.p_amount || 0);
          const reason = String(args.p_reason || "Ajustement administrateur");
          if (!Number.isFinite(delta) || delta === 0) {
            return { data: null, error: { message: "Montant invalide." } };
          }
          if (!targetId || targetId === store.profile?.id || targetId === "11111111-1111-4111-8111-111111111111") {
            const before = store.wallet.balance;
            const nextBal = Math.max(0, before + delta);
            store.wallet.balance = nextBal;
            store.wallet.solde = nextBal;
            store.wallet.updated_at = nowIso(0);
            store.wallet_ledger.unshift({
              id: uuid(),
              wallet_id: store.wallet.id,
              entry_type: delta >= 0 ? "admin_credit" : "admin_debit",
              amount: Math.abs(delta),
              balance_before: before,
              balance_after: nextBal,
              locked_before: store.wallet.locked_balance,
              locked_after: store.wallet.locked_balance,
              description: reason,
              created_at: nowIso(0),
            });
            store.notifications.unshift({
              id: uuid(),
              user_id: userId,
              title: delta >= 0 ? "Portefeuille crédité" : "Ajustement de solde",
              message: `${delta >= 0 ? "+" : "-"}${Math.abs(delta).toLocaleString("fr-FR")} F · ${reason}`,
              is_read: false,
              created_at: nowIso(0),
            });
          } else {
            const extra = store.extra_users.find((u) => u.id === targetId);
            if (extra) {
              extra.wallet_balance = Math.max(0, Number(extra.wallet_balance || 0) + delta);
            }
          }
          pushAudit(store, "wallet_adjusted", `${delta >= 0 ? "+" : ""}${delta} FCFA (${reason})`);
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_list_transactions": {
          runAutoReleaseCheck(store, userId);
          return { data: { items: store.transactions }, error: null };
        }

        case "admin_transaction_action": {
          const tx = store.transactions.find((t) => t.id === args.p_transaction_id);
          if (!tx) return { data: null, error: { message: "Commande introuvable." } };
          const action = String(args.p_action || "");
          const prev = tx.status;
          const escrow = Number(tx.escrow_amount ?? tx.amount ?? 0);
          const actor = store.profile?.phone || store.session?.user?.phone || "Super Admin";

          if (action === "open_dispute" || action === "dispute") {
            if (tx.escrow_statut === "LIBERE" || tx.escrow_statut === "REMBOURSE" || tx.status === "completed" || tx.status === "cancelled") {
              return { data: null, error: { message: "Impossible d'ouvrir un litige sur une commande déjà clôturée." } };
            }
            const motif = String(args.p_reason || "Litige ouvert par Super Admin").trim();
            tx.status = "disputed";
            tx.escrow_statut = "LITIGE";
            tx.updated_at = nowIso(0);
            const esc = store.transactions_escrow.find((e) => e.transaction_id === tx.id);
            if (esc) {
              esc.statut = "LITIGE";
              esc.updated_at = nowIso(0);
            }
            const dispute = {
              id: uuid(),
              transaction_id: tx.id,
              commande_id: tx.commande_id,
              opened_by: userId,
              opened_by_name: "Super Admin",
              opened_by_phone: actor,
              category: motif,
              reason: motif,
              description: motif,
              seller_response: null,
              buyer_evidence_urls: [],
              seller_evidence_urls: [],
              status: "open",
              resolution: null,
              created_at: nowIso(0),
            };
            store.disputes.unshift(dispute);
            pushAudit(store, "admin_open_dispute", `Litige ouvert pour ${tx.commande_id} — ${motif}`, actor);
          } else if (action === "ship" || action === "EXPEDIE") {
            const shippedAt = nowIso(0);
            const autoReleaseAt = nowIso(72 * 3600 * 1000);
            tx.status = "delivered";
            tx.escrow_statut = "EXPEDIE";
            tx.expedie_at = shippedAt;
            tx.auto_release_at = autoReleaseAt;
            tx.updated_at = shippedAt;
            const esc = store.transactions_escrow.find((e) => e.transaction_id === tx.id);
            if (esc) {
              esc.statut = "EXPEDIE";
              esc.expedie_at = shippedAt;
              esc.auto_release_at = autoReleaseAt;
            }
            pushAudit(store, "tx_marked_shipped", `Commande ${tx.commande_id} marquée EN_LIVRAISON`, actor);
          } else if (action === "completed" || action === "release" || action === "release_seller") {
            if (tx.escrow_statut === "LIBERE" || tx.escrow_statut === "REMBOURSE" || tx.status === "completed" || tx.status === "cancelled") {
              return { data: null, error: { message: "Double paiement bloqué : commande déjà clôturée." } };
            }
            const alreadyPaid = store.disbursements.some(
              (d) =>
                (d.transaction_id === tx.id || d.commande_id === tx.commande_id) &&
                ["ENVOYE", "ENVOYE_DIRECT", "ENVOYE_MANUEL"].includes(String(d.statut || d.status || ""))
            );
            if (alreadyPaid) {
              return { data: null, error: { message: "Double paiement bloqué : payout déjà effectué." } };
            }
            if (store.wallet.locked_balance < escrow) {
              return { data: null, error: { message: "Solde bloqué en escrow insuffisant." } };
            }
            await settleReleaseToSeller(
              store,
              tx,
              "Fonds libérés vers le numéro vendeur par Super Admin",
              userId,
              args.p_payout_reference
            );
            pushAudit(store, "admin_release_seller", `Payout vendeur pour ${tx.commande_id} (${escrow} F)`, actor);
          } else if (action === "cancelled" || action === "refund" || action === "refund_buyer") {
            if (tx.escrow_statut === "LIBERE" || tx.escrow_statut === "REMBOURSE" || tx.status === "completed" || tx.status === "cancelled") {
              return { data: null, error: { message: "Double opération bloquée : commande déjà clôturée." } };
            }
            if (store.wallet.locked_balance < escrow) {
              return { data: null, error: { message: "Solde bloqué en escrow insuffisant pour rembourser." } };
            }
            tx.status = "cancelled";
            tx.escrow_statut = "REMBOURSE";
            tx.funding_status = "refunded";
            tx.updated_at = nowIso(0);
            const esc = store.transactions_escrow.find((e) => e.transaction_id === tx.id);
            if (esc) {
              esc.statut = "REMBOURSE";
              esc.montant_bloque = 0;
            }
            const before = store.wallet.balance;
            const lockedBefore = store.wallet.locked_balance;
            store.wallet.locked_balance -= escrow;
            store.wallet.balance += escrow;
            store.wallet.solde = store.wallet.balance;
            store.wallet_ledger.unshift({
              id: uuid(),
              wallet_id: store.wallet.id,
              entry_type: "refund",
              amount: escrow,
              balance_before: before,
              balance_after: store.wallet.balance,
              locked_before: lockedBefore,
              locked_after: store.wallet.locked_balance,
              description: `Remboursement admin vers portefeuille — ${tx.commande_id}`,
              created_at: nowIso(0),
            });
            store.transaction_status_history.push({
              id: uuid(),
              transaction_id: tx.id,
              from_status: prev,
              to_status: "REMBOURSE",
              reason: "Remboursée vers le portefeuille acheteur par Super Admin",
              created_at: nowIso(0),
            });
            store.notifications.unshift({
              id: uuid(),
              user_id: userId,
              title: `Remboursement — ${tx.commande_id}`,
              message: `${escrow.toLocaleString("fr-FR")} F recrédités dans votre portefeuille.`,
              is_read: false,
              created_at: nowIso(0),
            });
            pushAudit(store, "admin_refund_buyer", `Remboursement acheteur pour ${tx.commande_id} (${escrow} F)`, actor);
          }
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_payout_action": {
          const cmdId = String(args.p_commande_id || "").trim();
          const pAction = String(args.p_action || "").trim();
          const disb = store.disbursements.find((d) => d.commande_id === cmdId);
          const actor = store.profile?.phone || store.session?.user?.phone || "Super Admin";
          if (!disb) return { data: null, error: { message: "Payout introuvable." } };
          if (["ENVOYE", "ENVOYE_DIRECT", "ENVOYE_MANUEL"].includes(String(disb.statut || disb.status || ""))) {
            return { data: null, error: { message: "Double paiement bloqué : ce payout est déjà envoyé." } };
          }
          if (pAction === "mark_manual") {
            const ref = String(args.p_manual_reference || "").trim();
            if (ref.length < 3) return { data: null, error: { message: "Référence manuelle invalide." } };
            disb.statut = "ENVOYE_MANUEL";
            disb.status = "ENVOYE_MANUEL";
            disb.manual_reference = ref;
            disb.payout_reference = ref;
            disb.updated_at = nowIso(0);
            pushAudit(store, "payout_mark_manual", `Payout manuel ${cmdId} — Réf : ${ref}`, actor);
          } else {
            const ref = String(args.p_payout_reference || `RTRY-${Date.now().toString().slice(-6)}`);
            disb.statut = "ENVOYE";
            disb.status = "ENVOYE";
            disb.payout_reference = ref;
            disb.reason = null;
            disb.failure_reason = null;
            disb.updated_at = nowIso(0);
            pushAudit(store, `payout_${pAction}`, `Payout ${cmdId} envoyé — Réf : ${ref}`, actor);
          }
          saveStore(store);
          return { data: disb, error: null };
        }

        case "admin_log_action": {
          const actor = store.profile?.phone || store.session?.user?.phone || "Super Admin";
          pushAudit(store, String(args.p_action || "admin_action"), String(args.p_details || ""), actor);
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_list_wallets":
          return { data: { items: [store.wallet] }, error: null };

        case "admin_list_ledger":
          return { data: { items: store.wallet_ledger }, error: null };

        case "admin_list_deposits":
          return { data: { items: store.rechargements }, error: null };

        case "admin_list_withdrawals":
          return { data: { items: store.disbursements }, error: null };

        case "admin_list_disputes":
          return { data: { items: store.disputes }, error: null };

        case "admin_list_support_tickets":
          return { data: { items: store.support_tickets }, error: null };

        case "admin_get_support_ticket_detail": {
          const ticket = store.support_tickets.find((t) => t.id === args.p_ticket_id) || store.support_tickets[0];
          const messages = store.support_messages.filter((m) => m.ticket_id === ticket?.id);
          return { data: { ticket, user: store.profile, messages }, error: null };
        }

        case "admin_send_support_message": {
          const ticket = store.support_tickets.find((t) => t.id === args.p_ticket_id);
          store.support_messages.push({
            id: uuid(),
            ticket_id: args.p_ticket_id,
            sender_id: "admin",
            sender_type: "admin",
            message: args.p_message,
            created_at: nowIso(0),
          });
          if (ticket) {
            ticket.updated_at = nowIso(0);
            if (ticket.status === "open") ticket.status = "in_progress";
          }
          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: "Réponse du support Cyenoo",
            message: String(args.p_message || "").slice(0, 120),
            is_read: false,
            created_at: nowIso(0),
          });
          pushAudit(store, "support_replied", `Réponse envoyée au ticket ${args.p_ticket_id}`);
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_update_support_status": {
          const ticket = store.support_tickets.find((t) => t.id === args.p_ticket_id);
          if (ticket) {
            ticket.status = String(args.p_status || "resolved");
            ticket.updated_at = nowIso(0);
            pushAudit(store, "support_status_updated", `Ticket ${ticket.id} → ${ticket.status}`);
            saveStore(store);
          }
          return { data: true, error: null };
        }

        case "admin_get_dispute_detail": {
          const d = store.disputes.find((x) => x.id === args.p_dispute_id) || store.disputes[0];
          const t = store.transactions.find((x) => x.id === d?.transaction_id) || store.transactions[0];
          return { data: { dispute: d, user: store.profile, transaction: t, evidence: [], events: [] }, error: null };
        }

        case "admin_resolve_dispute": {
          const d = store.disputes.find((x) => x.id === args.p_dispute_id);
          if (!d) return { data: null, error: { message: "Litige introuvable." } };
          if (d.status !== "open" && d.status !== "under_review") {
            return { data: null, error: { message: "Ce litige est déjà clôturé." } };
          }
          const tx = store.transactions.find((t) => t.id === d.transaction_id);
          if (!tx) return { data: null, error: { message: "Commande liée introuvable." } };
          if (tx.escrow_statut === "LIBERE" || tx.escrow_statut === "REMBOURSE" || tx.status === "completed" || tx.status === "cancelled") {
            return { data: null, error: { message: "Double règlement bloqué : commande déjà clôturée." } };
          }

          const escrow = Number(tx.escrow_amount ?? tx.amount ?? 0);
          if (store.wallet.locked_balance < escrow) {
            return { data: null, error: { message: "Solde bloqué en escrow insuffisant." } };
          }

          const actor = store.profile?.phone || store.session?.user?.phone || "Super Admin";
          const action = String(args.p_resolution_action || "");
          const prev = tx.status;

          if (action === "release_seller") {
            const alreadyPaid = store.disbursements.some(
              (item) =>
                (item.transaction_id === tx.id || item.commande_id === tx.commande_id) &&
                ["ENVOYE", "ENVOYE_DIRECT", "ENVOYE_MANUEL"].includes(String(item.statut || item.status || ""))
            );
            if (alreadyPaid) {
              return { data: null, error: { message: "Double paiement bloqué : payout déjà envoyé." } };
            }
            d.status = "resolved_seller";
            d.resolution = args.p_resolution || "Fonds transférés au vendeur après décision Super Admin.";
            await settleReleaseToSeller(store, tx, d.resolution, userId, args.p_payout_reference);
            pushAudit(store, "dispute_pay_seller", `Litige ${tx.commande_id} → Payer vendeur`, actor);
          } else if (action === "split") {
            const buyerAmt = Math.round(Number(args.p_buyer_amount ?? 0));
            const sellerAmt = Math.round(Number(args.p_seller_amount ?? 0));
            const motif = String(args.p_resolution || "").trim();
            if (!motif || buyerAmt < 0 || sellerAmt < 0 || buyerAmt + sellerAmt <= 0 || buyerAmt + sellerAmt > escrow) {
              return { data: null, error: { message: "Montants de partage ou motif invalides." } };
            }
            const lockedBefore = store.wallet.locked_balance;
            const before = store.wallet.balance;
            store.wallet.locked_balance -= escrow;
            store.wallet.balance += buyerAmt;
            store.wallet.solde = store.wallet.balance;

            if (buyerAmt > 0) {
              store.wallet_ledger.unshift({
                id: uuid(),
                wallet_id: store.wallet.id,
                entry_type: "dispute_refund",
                amount: buyerAmt,
                balance_before: before,
                balance_after: store.wallet.balance,
                locked_before: lockedBefore,
                locked_after: store.wallet.locked_balance,
                description: `Partage litige (part acheteur) — ${tx.commande_id}`,
                created_at: nowIso(0),
              });
            }

            const remainderComm = Math.max(0, escrow - buyerAmt - sellerAmt);
            if (remainderComm > 0) {
              store.enterprise_account.solde = Number(store.enterprise_account.solde || 0) + remainderComm;
            }

            const target = resolveSellerPayoutTarget(store, tx);
            const payoutRef = args.p_payout_reference || `SPL-${Date.now().toString().slice(-6)}`;
            if (sellerAmt > 0) {
              store.disbursements.unshift({
                id: uuid(),
                commande_id: tx.commande_id,
                transaction_id: tx.id,
                vendeur_telephone: target.phone,
                vendeur_operateur: target.operator,
                montant_brut: escrow,
                commission_cyenoo: remainderComm,
                montant_vendeur: sellerAmt,
                payout_reference: payoutRef,
                statut: "ENVOYE",
                reason: motif,
                created_at: nowIso(0),
              });
            }

            tx.status = "completed";
            tx.escrow_statut = "LIBERE";
            tx.payout_reference = sellerAmt > 0 ? payoutRef : null;
            tx.payout_status = sellerAmt > 0 ? "ENVOYE" : "REMBOURSE";
            tx.updated_at = nowIso(0);
            const esc = store.transactions_escrow.find((e) => e.transaction_id === tx.id);
            if (esc) {
              esc.statut = "LIBERE";
              esc.montant_bloque = 0;
              esc.payout_reference = tx.payout_reference;
              esc.payout_status = tx.payout_status;
            }

            d.status = "resolved_split";
            d.split_buyer_amount = buyerAmt;
            d.split_seller_amount = sellerAmt;
            d.resolution = `Partage : ${buyerAmt} F acheteur / ${sellerAmt} F vendeur — ${motif}`;
            pushAudit(store, "dispute_split", `Litige ${tx.commande_id} partagé (${buyerAmt} F / ${sellerAmt} F) — ${motif}`, actor);
          } else {
            d.status = "resolved_buyer";
            d.resolution = args.p_resolution || "Montant remboursé vers le portefeuille de l'acheteur.";
            tx.status = "cancelled";
            tx.escrow_statut = "REMBOURSE";
            tx.funding_status = "refunded";
            const esc = store.transactions_escrow.find((e) => e.transaction_id === tx.id);
            if (esc) {
              esc.statut = "REMBOURSE";
              esc.montant_bloque = 0;
            }
            const before = store.wallet.balance;
            const lockedBefore = store.wallet.locked_balance;
            store.wallet.locked_balance -= escrow;
            store.wallet.balance += escrow;
            store.wallet.solde = store.wallet.balance;
            store.wallet_ledger.unshift({
              id: uuid(),
              wallet_id: store.wallet.id,
              entry_type: "dispute_refund",
              amount: escrow,
              balance_before: before,
              balance_after: store.wallet.balance,
              locked_before: lockedBefore,
              locked_after: store.wallet.locked_balance,
              description: `Litige résolu (remboursement acheteur) — ${tx.commande_id}`,
              created_at: nowIso(0),
            });
            tx.updated_at = nowIso(0);
            store.transaction_status_history.push({
              id: uuid(),
              transaction_id: tx.id,
              from_status: prev,
              to_status: "REMBOURSE",
              reason: d.resolution,
              created_at: nowIso(0),
            });
            pushAudit(store, "dispute_refund_buyer", `Litige ${tx.commande_id} → Rembourser acheteur (${escrow} F)`, actor);
          }
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_list_notifications":
          return { data: { items: store.notifications }, error: null };

        case "admin_send_notification": {
          const title = String(args.p_title || "Information Cyenoo").trim();
          const message = String(args.p_message || "").trim();
          if (!title || !message) {
            return { data: null, error: { message: "Titre et message requis." } };
          }
          const notif = {
            id: uuid(),
            user_id: args.p_user_id || userId,
            title,
            message,
            is_read: false,
            created_at: nowIso(0),
          };
          store.notifications.unshift(notif);
          pushAudit(store, "notification_sent", `${title} : ${message}`);
          saveStore(store);
          return { data: notif, error: null };
        }

        case "admin_list_admin_users":
          return {
            data: [
              {
                user_id: userId,
                name: "Créateur Cyenoo",
                phone: store.profile?.phone || "+22890000000",
                role: "creator",
              },
            ],
            error: null,
          };

        case "admin_list_audit_logs":
          return { data: { items: store.audit_logs }, error: null };

        case "admin_list_platform_fees":
          return { data: { items: getTableRows(store, "platform_fees") }, error: null };

        case "admin_list_revenue_ledger":
          return { data: { items: store.wallet_ledger }, error: null };

        case "admin_list_payment_providers":
          return {
            data: store.providers.map((p) => ({
              ...p,
              methods: store.methods.filter((m) => m.provider_id === p.id),
            })),
            error: null,
          };

        case "admin_set_feature_flag": {
          const f = store.feature_flags.find((x) => x.key === args.p_key);
          if (f) f.enabled = !!args.p_enabled;
          else store.feature_flags.push({ key: args.p_key, enabled: !!args.p_enabled });
          pushAudit(store, "feature_flag_updated", `${args.p_key} → ${args.p_enabled ? "activé" : "désactivé"}`);
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_update_financial_settings":
          store.fee_settings = {
            ...store.fee_settings,
            commission_percent: args.p_commission_percent ?? store.fee_settings.commission_percent,
            commission_fixed: args.p_commission_fixed ?? store.fee_settings.commission_fixed,
            fee_payer: "seller",
            minimum_fee: args.p_minimum_fee ?? store.fee_settings.minimum_fee,
            maximum_fee: args.p_maximum_fee ?? null,
            version: Number(store.fee_settings.version || 2) + 1,
          };
          pushAudit(
            store,
            "fee_settings_updated",
            `Commission escrow ${store.fee_settings.commission_percent}% (prélevée à la libération)`
          );
          saveStore(store);
          return { data: store.fee_settings, error: null };

        case "admin_security_status":
          return {
            data: {
              all_sensitive_tables_rls: true,
              admin_rpc_anon_locked: true,
              service_role_exposed_to_client: false,
              admin_rpc_security_definer_count: 16,
              admin_rpc_anon_execute_count: 0,
              admin_rpc_authenticated_execute_count: 16,
              sensitive_tables_rls: {
                wallets: true,
                rechargements: true,
                transactions_escrow: true,
                wallet_ledger: true,
              },
              note: "Escrow strict & Portefeuille prépayé actifs.",
            },
            error: null,
          };

        case "admin_infrastructure_summary": {
          const def = defaultStore();
          const rails = store.payment_rails?.length ? store.payment_rails : def.payment_rails!;
          const avail = Number(store.wallet.balance || 0);
          const locked = Number(store.wallet.locked_balance || 0);
          const bank = {
            ...(store.partner_bank_custody || def.partner_bank_custody!),
            available_wallet_float: avail,
            locked_escrow_total: locked,
            cantonment_balance: avail + locked,
            last_reconciled_at: nowIso(0),
          };
          return {
            data: {
              rails,
              bank_custody: bank,
              enterprise_balance: Number(store.enterprise_account.solde || 0),
              recent_movements: store.bank_escrow_movements || [],
            },
            error: null,
          };
        }

        case "admin_set_payment_rail_status": {
          const def = defaultStore();
          if (!store.payment_rails?.length) store.payment_rails = def.payment_rails!;
          const r = store.payment_rails.find((x) => x.code === args.p_code);
          if (!r) return { data: null, error: { message: "payment_rail_not_found" } };
          r.status = args.p_status;
          r.last_error = args.p_status === "active" ? null : args.p_reason || null;
          r.updated_at = nowIso(0);
          pushAudit(store, "payment_rail_status_updated", `${r.code} → ${r.status}`);
          saveStore(store);
          return { data: r, error: null };
        }

        case "admin_update_partner_bank": {
          const def = defaultStore();
          const bank = store.partner_bank_custody || def.partner_bank_custody!;
          bank.bank_name = String(args.p_bank_name || bank.bank_name).trim();
          bank.account_reference = String(args.p_account_reference || bank.account_reference).trim();
          bank.last_reconciled_at = nowIso(0);
          store.partner_bank_custody = bank;
          pushAudit(store, "partner_bank_updated", `${bank.bank_name} (${bank.account_reference})`);
          saveStore(store);
          return { data: bank, error: null };
        }

        case "admin_list_qr_transfers":
          return { data: { items: store.qr_transfers || [] }, error: null };

        case "admin_cancel_qr_transfer": {
          const list = store.qr_transfers || [];
          const row = list.find((q) => q.id === args.p_transfer_id);
          if (row && row.statut !== "ENVOYE_DIRECT") {
            row.statut = "ANNULE";
            row.ussd_message = args.p_reason || "Annulé par administration Cyenoo";
            pushAudit(store, "admin_cancel_qr_transfer", `${row.transfer_code}`);
            saveStore(store);
          }
          return { data: row || { statut: "ANNULE" }, error: null };
        }

        case "get_public_settings":
          return { data: { mode: "escrow_v2", currency: "XOF" }, error: null };

        default:
          return { data: null, error: null };
      }
    },

    from: (table: string) => createQueryBuilder(table),

    functions: {
      invoke: async (name: string, opts?: { body?: Row }) => {
        const store = loadStore();
        const body = opts?.body || {};
        const userId = store.session?.user.id || "11111111-1111-4111-8111-111111111111";

        if (name === "cinetpay-withdraw") {
          return {
            data: {
              success: false,
              message:
                "Retrait manuel désactivé. Les fonds sont transférés automatiquement au numéro Flooz ou Mixx by Yas du vendeur après validation de l'acheteur.",
            },
            error: {
              message: "Retrait manuel désactivé.",
            },
          };
        }

        if (name === "transaction-action") {
          if (isFlagEnabled(store, "maintenance_mode", false)) {
            return { data: null, error: { message: "Plateforme en maintenance temporaire." } };
          }
          const tx = store.transactions.find((t) => t.id === body.transaction_id);
          if (!tx) return { data: null, error: { message: "Commande introuvable." } };
          const action = String(body.action || "");

          // RÈGLE CRITIQUE 1 : Cancellation forbidden once blocked!
          if (action === "cancel" || action === "cancelled") {
            return {
              data: null,
              error: {
                message: "Impossible d'annuler une commande une fois les fonds bloqués en escrow.",
              },
            };
          }

          if (action === "open_dispute" || action === "disputed") {
            const client = createStubSupabaseClient();
            const res = await client.rpc("open_escrow_dispute", {
              p_transaction_id: tx.id,
              p_category: body.category || "Produits non reçus",
              p_description: body.reason || body.description || "Problème signalé",
              p_evidence_url: body.evidence_url || null,
            });
            return { data: { success: !res.error, data: res.data }, error: res.error };
          }

          if (action === "delivered" || action === "ship" || action === "EXPEDIE") {
            const client = createStubSupabaseClient();
            const res = await client.rpc("mark_escrow_shipped", { p_transaction_id: tx.id });
            return { data: { success: !res.error, data: res.data }, error: res.error };
          }

          if (action === "completed" || action === "release" || action === "LIBERE") {
            const client = createStubSupabaseClient();
            const res = await client.rpc("release_escrow_payment", {
              p_transaction_id: tx.id,
              p_payout_reference: body.payout_reference || undefined,
            });
            return { data: { success: !res.error, data: res.data }, error: res.error };
          }
        }

        return { data: { success: true }, error: null };
      },
    },

    storage: {
      from: () => ({
        upload: async (_path: string, file: File | Blob) => {
          if (typeof window !== "undefined" && file) {
            try {
              const dataUrl = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
                reader.onerror = () => resolve("");
                reader.readAsDataURL(file);
              });
              if (dataUrl) window.localStorage.setItem("cyenoo-test-avatar", dataUrl);
            } catch {}
          }
          return { data: { path: "test-avatar" }, error: null };
        },
        getPublicUrl: () => {
          if (typeof window !== "undefined") {
            try {
              const url = window.localStorage.getItem("cyenoo-test-avatar");
              if (url) return { data: { publicUrl: url } };
            } catch {}
          }
          return { data: { publicUrl: "" } };
        },
        createSignedUrl: async () => ({ data: { signedUrl: "" }, error: null }),
      }),
    },
  } as unknown as SupabaseClient;
}
