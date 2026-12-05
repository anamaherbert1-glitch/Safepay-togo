import type { SupabaseClient } from "@supabase/supabase-js";

const STORE_KEY = "cyenoo-test-mode-store-v1";

type Row = Record<string, any>;

type TestStore = {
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
    account_id: string;
    balance: number;
    locked_balance: number;
    withdrawal_reserved: number;
    currency: string;
    created_at: string;
    updated_at: string;
  };
  security: {
    user_id: string;
    biometric_enabled: boolean;
    pin_hash: string | null;
  };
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
};

const listeners = new Set<(event: string, session: any) => void>();

function uuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function nowIso(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString();
}

function defaultStore(): TestStore {
  const userId = "11111111-1111-4111-8111-111111111111";
  const accountId = "22222222-2222-4222-8222-222222222222";
  const walletId = "33333333-3333-4333-8333-333333333333";
  const tx1 = "44444444-4444-4444-8444-444444444441";
  const tx2 = "44444444-4444-4444-8444-444444444442";
  const d1 = "55555555-5555-4555-8555-555555555551";
  const st1 = "66666666-6666-4666-8666-666666666661";

  return {
    session: null,
    profile: null,
    account: null,
    wallet: {
      id: walletId,
      account_id: accountId,
      balance: 150000,
      locked_balance: 25000,
      withdrawal_reserved: 0,
      currency: "XOF",
      created_at: nowIso(-10),
      updated_at: nowIso(0),
    },
    security: {
      user_id: userId,
      biometric_enabled: false,
      pin_hash: "123456",
    },
    transactions: [
      {
        id: tx1,
        account_id: accountId,
        seller_id: null,
        seller_phone: "+22890112233",
        seller_country: "TG",
        description: "Achat téléphone Samsung",
        amount: 25000,
        commission: 500,
        currency: "XOF",
        status: "funded",
        delivery_delay: "48 h",
        conditions: "Vérification à la livraison",
        created_at: nowIso(-1),
        updated_at: nowIso(-1),
        buyer_total: 25500,
        escrow_amount: 25000,
        seller_net: 25000,
        provider_code: "mixx",
        payment_method: "Mixx by Yas",
        payment_source: "wallet",
        recipient_operator: "Mixx by Yas",
        buyer_operator: null,
        funding_status: "funded",
        corridor_country: "TG",
      },
      {
        id: tx2,
        account_id: accountId,
        seller_id: null,
        seller_phone: "+22898445566",
        seller_country: "TG",
        description: "Prestation design logo",
        amount: 40000,
        commission: 800,
        currency: "XOF",
        status: "completed",
        delivery_delay: "24 h",
        conditions: null,
        created_at: nowIso(-4),
        updated_at: nowIso(-3),
        buyer_total: 40800,
        escrow_amount: 40000,
        seller_net: 40000,
        provider_code: "moov",
        payment_method: "Moov Money",
        payment_source: "wallet",
        recipient_operator: "Moov Money",
        buyer_operator: null,
        funding_status: "released",
        corridor_country: "TG",
      },
    ],
    transaction_status_history: [
      {
        id: uuid(),
        transaction_id: tx1,
        from_status: null,
        to_status: "pending",
        reason: "Transaction créée",
        created_at: nowIso(-1),
      },
      {
        id: uuid(),
        transaction_id: tx1,
        from_status: "pending",
        to_status: "funded",
        reason: "Fonds sécurisés via wallet",
        created_at: nowIso(-1),
      },
      {
        id: uuid(),
        transaction_id: tx2,
        from_status: null,
        to_status: "pending",
        reason: "Transaction créée",
        created_at: nowIso(-4),
      },
      {
        id: uuid(),
        transaction_id: tx2,
        from_status: "funded",
        to_status: "completed",
        reason: "Livraison confirmée",
        created_at: nowIso(-3),
      },
    ],
    transaction_fee_snapshots: [
      {
        id: uuid(),
        transaction_id: tx1,
        configuration_version: 1,
        gross_amount: 25000,
        provider_collection_fee: 0,
        safepay_fee: 500,
        payout_fee: 0,
        total_customer_fee: 500,
        buyer_total: 25500,
        escrow_amount: 25000,
        seller_gross: 25000,
        seller_net: 25000,
        fee_payer: "buyer",
        provider_code: "wallet",
        payment_method: "Wallet",
        currency: "XOF",
      },
    ],
    wallet_ledger: [
      {
        id: uuid(),
        wallet_id: walletId,
        entry_type: "deposit",
        amount: 175500,
        balance_before: 0,
        balance_after: 175500,
        locked_before: 0,
        locked_after: 0,
        description: "Recharge initiale (mode test)",
        created_at: nowIso(-2),
      },
      {
        id: uuid(),
        wallet_id: walletId,
        entry_type: "lock",
        amount: 25500,
        balance_before: 175500,
        balance_after: 150000,
        locked_before: 0,
        locked_after: 25000,
        description: "Escrow — Achat téléphone Samsung",
        created_at: nowIso(-1),
      },
    ],
    notifications: [
      {
        id: uuid(),
        user_id: userId,
        title: "Mode test actif",
        message: "Bienvenue sur Cyenoo en mode test local (sans Supabase).",
        is_read: false,
        created_at: nowIso(0),
      },
      {
        id: uuid(),
        user_id: userId,
        title: "Fonds sécurisés",
        message: "25 000 XOF bloqués en escrow pour Achat téléphone Samsung.",
        is_read: false,
        created_at: nowIso(-1),
      },
    ],
    disputes: [
      {
        id: d1,
        transaction_id: tx1,
        opened_by: userId,
        opened_by_name: "Utilisateur Test",
        opened_by_phone: "+22890000000",
        reason: "Colis non reçu dans le délai",
        description: "Le destinataire n'a pas encore confirmé l'envoi.",
        status: "open",
        resolution: null,
        created_at: nowIso(-1),
      },
    ],
    dispute_events: [],
    dispute_evidence: [],
    invoices: [
      {
        id: uuid(),
        transaction_id: tx2,
        buyer_id: userId,
        seller_id: null,
        invoice_number: "CY-2026-0001",
        currency: "XOF",
        gross_amount: 40000,
        safepay_fee: 800,
        provider_fee: 0,
        payout_fee: 0,
        buyer_total: 40800,
        seller_net: 40000,
        status: "paid",
        issued_at: nowIso(-3),
      },
    ],
    support_tickets: [
      {
        id: st1,
        user_id: userId,
        name: "Utilisateur Test",
        phone: "+22890000000",
        message: "Question sur les frais Mobile Money",
        status: "open",
        created_at: nowIso(-2),
        updated_at: nowIso(-2),
      },
    ],
    support_messages: [
      {
        id: uuid(),
        ticket_id: st1,
        sender_id: userId,
        sender_type: "user",
        message: "Bonjour, quels sont les délais pour Mixx by Yas ?",
        created_at: nowIso(-2),
      },
      {
        id: uuid(),
        ticket_id: st1,
        sender_id: "admin",
        sender_type: "admin",
        message: "Bonjour ! Les transferts Mixx by Yas sont instantanés.",
        created_at: nowIso(-1),
      },
    ],
    feedback: [],
    feature_flags: [
      { key: "deposits_enabled", enabled: true },
      { key: "withdrawals_enabled", enabled: true },
      { key: "transfers_enabled", enabled: true },
      { key: "disputes_enabled", enabled: true },
      { key: "notifications_enabled", enabled: true },
      { key: "maintenance_mode", enabled: false },
    ],
    fee_settings: {
      commission_percent: 2,
      commission_fixed: 0,
      fee_payer: "buyer",
      minimum_fee: 100,
      maximum_fee: null,
      currency: "XOF",
      version: 1,
      active: true,
    },
    providers: [
      { id: "prov-cinetpay", name: "CinetPay", code: "cinetpay", active: true },
      { id: "prov-paygate", name: "PayGate Togo", code: "paygate", active: true },
    ],
    methods: [
      {
        id: "meth-mixx",
        provider_id: "prov-cinetpay",
        name: "Mixx by Yas",
        code: "TMONEY",
        country: "TG",
        currency: "XOF",
        collection_enabled: true,
        payout_enabled: true,
        collection_fee_percent: 1.5,
        collection_fee_fixed: 0,
        payout_fee_percent: 1,
        payout_fee_fixed: 0,
        active: true,
      },
      {
        id: "meth-moov",
        provider_id: "prov-cinetpay",
        name: "Moov Money",
        code: "FLOOZ",
        country: "TG",
        currency: "XOF",
        collection_enabled: true,
        payout_enabled: true,
        collection_fee_percent: 1.5,
        collection_fee_fixed: 0,
        payout_fee_percent: 1,
        payout_fee_fixed: 0,
        active: true,
      },
    ],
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
      const parsed = JSON.parse(raw) as TestStore;
      if (parsed?.security?.pin_hash === "1234") {
        parsed.security.pin_hash = "123456";
        saveStore(parsed);
      }
      return parsed;
    }
  } catch {
    // ignore storage parse failures
  }
  const initial = defaultStore();
  saveStore(initial);
  return initial;
}

function saveStore(store: TestStore) {
  memoryStore = store;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {
      // ignore storage quota errors
    }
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
  const pct = Number(settings.commission_percent ?? 2);
  const fixed = Number(settings.commission_fixed ?? 0);
  const minFee = Number(settings.minimum_fee ?? 0);
  const maxFee = settings.maximum_fee != null ? Number(settings.maximum_fee) : null;
  let safepayFee = Math.round((amount * pct) / 100 + fixed);
  if (safepayFee < minFee) safepayFee = minFee;
  if (maxFee !== null && safepayFee > maxFee) safepayFee = maxFee;
  const payer = (settings.fee_payer || "buyer") as "buyer" | "seller" | "split";
  const buyerShare = payer === "buyer" ? safepayFee : payer === "split" ? Math.ceil(safepayFee / 2) : 0;
  const sellerShare = safepayFee - buyerShare;

  return {
    gross_amount: amount,
    provider_collection_fee: 0,
    safepay_fee: safepayFee,
    payout_fee: 0,
    total_customer_fee: safepayFee,
    buyer_total: amount + buyerShare,
    escrow_amount: amount,
    seller_net: Math.max(0, amount - sellerShare),
    provider_revenue: 0,
    safepay_revenue: safepayFee,
    fee_payer: payer,
    payment_method: "Wallet / Mobile Money",
  };
}

function getTableRows(store: TestStore, table: string): Row[] {
  switch (table) {
    case "transactions":
      return store.transactions;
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
      return store.transactions.map((t) => ({
        id: `fee-${t.id}`,
        amount: t.commission ?? 500,
        currency: t.currency ?? "XOF",
        reason: "Commission escrow Cyenoo",
        transaction_id: t.id,
        withdrawal_id: null,
        created_at: t.created_at,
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

function makeTimeseries(days = 14) {
  const count = Math.max(7, Math.min(31, Number(days || 14)));
  const out: Row[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const base = ((count - i) % 5) + 1;
    out.push({
      date,
      bucket: date,
      new_users: base,
      transactions: base * 3,
      transaction_volume: base * 35000,
      revenue: base * 700,
      safepay_revenue: base * 700,
      deposits: base * 25000,
      withdrawals: base * 12000,
      active_users: base * 4,
      traffic: base * 3,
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
          return { data: { user: null, session: null }, error: { message: "Entrez un code OTP à 6 chiffres (mode test : ex. 123456)." } };
        }
        const store = loadStore();
        const userId = store.profile?.id || "11111111-1111-4111-8111-111111111111";
        const resolvedPhone =
          phone ||
          (typeof window !== "undefined" ? window.localStorage.getItem("cyenoo-test-pending-phone") : null) ||
          "+22890000000";

        const session = {
          access_token: "test-access-token",
          refresh_token: "test-refresh-token",
          user: {
            id: userId,
            phone: resolvedPhone,
            user_metadata: {
              full_name: store.profile?.full_name || "Utilisateur Test",
              country: store.profile?.country || "TG",
              role: store.profile?.role || "user",
            },
          },
        };
        store.session = session;
        if (store.profile) {
          store.profile.phone = resolvedPhone;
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
          return { data: true, error: null };

        case "get_my_profile": {
          if (!store.session) return { data: null, error: null };
          if (!store.profile) {
            return {
              data: {
                id: userId,
                full_name: null,
                phone: store.session.user.phone,
                country: store.session.user.user_metadata.country || "TG",
                role: store.session.user.user_metadata.role || "user",
                phone_verified: false,
                avatar_url: "",
                kyc_status: "verified",
              },
              error: null,
            };
          }
          return { data: store.profile, error: null };
        }

        case "bootstrap_user_account": {
          if (!store.session) return { data: null, error: { message: "Session non trouvée." } };
          const fullName = store.session.user.user_metadata.full_name || store.profile?.full_name || "Utilisateur Test";
          const country = store.session.user.user_metadata.country || store.profile?.country || "TG";
          const role = args.p_role || store.session.user.user_metadata.role || store.profile?.role || "user";
          const phone = store.session.user.phone || "+22890000000";

          store.profile = {
            id: userId,
            full_name: fullName,
            phone,
            country,
            role,
            phone_verified: true,
            avatar_url: store.profile?.avatar_url || "",
            kyc_status: "verified",
            created_at: store.profile?.created_at || nowIso(-5),
            updated_at: nowIso(0),
          };
          store.account = {
            id: store.wallet.account_id,
            user_id: userId,
            phone,
            name: fullName,
            country,
            is_active: true,
            created_at: store.account?.created_at || nowIso(-5),
            updated_at: nowIso(0),
          };
          saveStore(store);
          return { data: { onboarding_complete: true, profile: store.profile }, error: null };
        }

        case "get_my_account":
          return { data: store.account, error: null };

        case "get_my_wallet":
          return { data: store.wallet, error: null };

        case "get_my_security":
          return { data: { biometric_enabled: store.security.biometric_enabled }, error: null };

        case "set_my_biometric":
          store.security.biometric_enabled = !!args.p_enabled;
          saveStore(store);
          return { data: true, error: null };

        case "verify_my_pin":
          return { data: !store.security.pin_hash || store.security.pin_hash === String(args.p_pin || ""), error: null };

        case "set_my_pin":
          store.security.pin_hash = String(args.p_pin || "");
          saveStore(store);
          return { data: true, error: null };

        case "calculate_transaction_fees":
          return { data: calcFees(Number(args.p_amount || 0), store.fee_settings), error: null };

        case "create_cyenoo_transaction": {
          const amount = Number(args.p_amount || 0);
          const fees = calcFees(amount, store.fee_settings);
          const id = uuid();
          const tx = {
            id,
            account_id: store.wallet.account_id,
            seller_id: null,
            seller_phone: args.p_recipient_phone,
            seller_country: args.p_corridor_country || "TG",
            description: args.p_description,
            amount,
            commission: fees.safepay_fee,
            currency: "XOF",
            status: "pending",
            delivery_delay: args.p_delivery_delay || null,
            conditions: args.p_conditions || null,
            created_at: nowIso(0),
            updated_at: nowIso(0),
            buyer_total: fees.buyer_total,
            escrow_amount: fees.escrow_amount,
            seller_net: fees.seller_net,
            provider_code: args.p_payment_source === "direct_mm" ? "cinetpay" : "wallet",
            payment_method: args.p_buyer_operator || args.p_recipient_operator,
            payment_source: args.p_payment_source || "wallet",
            recipient_operator: args.p_recipient_operator,
            buyer_operator: args.p_buyer_operator || null,
            funding_status: "pending",
            corridor_country: args.p_corridor_country || "TG",
          };
          store.transactions.unshift(tx);
          store.transaction_status_history.push({
            id: uuid(),
            transaction_id: id,
            from_status: null,
            to_status: "pending",
            reason: "Transaction créée (mode test)",
            created_at: nowIso(0),
          });
          store.transaction_fee_snapshots.push({
            id: uuid(),
            transaction_id: id,
            configuration_version: store.fee_settings.version || 1,
            ...fees,
            provider_code: tx.provider_code,
            currency: "XOF",
          });
          saveStore(store);
          return { data: id, error: null };
        }

        case "fund_transaction_from_wallet": {
          const tx = store.transactions.find((t) => t.id === args.p_transaction_id);
          if (!tx) return { data: null, error: { message: "Transaction introuvable." } };
          const needed = Number(tx.buyer_total ?? tx.amount);
          if (store.wallet.balance < needed) {
            return { data: null, error: { message: "Solde insuffisant dans le wallet de test. Rechargez d'abord." } };
          }
          const before = store.wallet.balance;
          const lockedBefore = store.wallet.locked_balance;
          store.wallet.balance -= needed;
          store.wallet.locked_balance += Number(tx.escrow_amount ?? tx.amount);
          tx.status = "funded";
          tx.funding_status = "funded";
          tx.updated_at = nowIso(0);
          store.wallet_ledger.unshift({
            id: uuid(),
            wallet_id: store.wallet.id,
            entry_type: "lock",
            amount: needed,
            balance_before: before,
            balance_after: store.wallet.balance,
            locked_before: lockedBefore,
            locked_after: store.wallet.locked_balance,
            description: `Escrow — ${tx.description}`,
            created_at: nowIso(0),
          });
          store.transaction_status_history.push({
            id: uuid(),
            transaction_id: tx.id,
            from_status: "pending",
            to_status: "funded",
            reason: "Fonds sécurisés depuis le wallet (mode test)",
            created_at: nowIso(0),
          });
          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: "Fonds sécurisés",
            message: `${needed.toLocaleString("fr-FR")} XOF bloqués pour ${tx.description}.`,
            is_read: false,
            created_at: nowIso(0),
          });
          saveStore(store);
          return { data: true, error: null };
        }

        case "create_transaction_mm_collect_intent":
          return { data: { id: `dep-${uuid()}` }, error: null };

        case "mark_notification_read": {
          const n = store.notifications.find((x) => x.id === args.p_notification_id);
          if (n) n.is_read = true;
          saveStore(store);
          return { data: true, error: null };
        }

        // ---- Admin RPCs ----
        case "admin_dashboard_stats":
          return {
            data: {
              users_count: store.profile ? 12 : 11,
              total_users: store.profile ? 12 : 11,
              wallets_count: 12,
              transactions_count: store.transactions.length,
              total_transactions: store.transactions.length,
              open_disputes: store.disputes.filter((d) => d.status === "open").length,
              pending_withdrawals: 1,
              volume_total: store.transactions.reduce((a, t) => a + Number(t.amount || 0), 0),
              fees_total: store.transactions.reduce((a, t) => a + Number(t.commission || 0), 0),
              commissions_total: store.transactions.reduce((a, t) => a + Number(t.commission || 0), 0),
            },
            error: null,
          };

        case "admin_overview_timeseries":
        case "admin_analytics_timeseries":
          return { data: makeTimeseries(args.p_days || 14), error: null };

        case "admin_financial_analytics":
          return {
            data: {
              transaction_volume: store.transactions.reduce((a, t) => a + Number(t.amount || 0), 0),
              safepay_revenue: store.transactions.reduce((a, t) => a + Number(t.commission || 0), 0),
              provider_fees: 350,
              payout_fees: 200,
              buyer_fees: store.transactions.reduce((a, t) => a + Number(t.commission || 0), 0),
              seller_fees: 0,
              refunds: 0,
              disputed_amount: store.disputes.length * 25000,
              escrow_locked: store.wallet.locked_balance,
              by_provider: [{ provider: "CinetPay", volume: 65000, safepay_revenue: 1300, provider_revenue: 350 }],
              by_day: makeTimeseries(14),
            },
            error: null,
          };

        case "admin_revenue_summary":
          return {
            data: { available: 18500, pending: 1500, withdrawn: 10000, reversed: 0, total: 30000, currency: "XOF" },
            error: null,
          };

        case "admin_revenue_withdrawals":
        case "admin_list_revenue_withdrawals":
          return { data: { items: [] }, error: null };

        case "admin_list_users": {
          const items = [
            ...(store.profile ? [{ ...store.profile, email: null, is_active: true, is_admin: true }] : []),
            {
              id: "u-demo-2",
              full_name: "Kofi Mensah",
              email: null,
              phone: "+22890112233",
              country: "TG",
              role: "user",
              phone_verified: true,
              kyc_status: "verified",
              created_at: nowIso(-7),
              is_active: true,
              is_admin: false,
            },
          ];
          return { data: { items, total: items.length, limit: 25, offset: 0, has_more: false }, error: null };
        }

        case "admin_list_transactions":
          return { data: { items: store.transactions }, error: null };

        case "admin_list_wallets":
          return { data: { items: [store.wallet] }, error: null };

        case "admin_list_ledger":
          return { data: { items: store.wallet_ledger }, error: null };

        case "admin_list_deposits":
          return { data: { items: store.wallet_ledger.filter((l) => l.entry_type === "deposit") }, error: null };

        case "admin_list_withdrawals":
          return { data: { items: store.wallet_ledger.filter((l) => l.entry_type?.startsWith("withdrawal")) }, error: null };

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
          store.support_messages.push({
            id: uuid(),
            ticket_id: args.p_ticket_id,
            sender_id: "admin",
            sender_type: "admin",
            message: args.p_message,
            created_at: nowIso(0),
          });
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_get_dispute_detail": {
          const d = store.disputes.find((x) => x.id === args.p_dispute_id) || store.disputes[0];
          const t = store.transactions.find((x) => x.id === d?.transaction_id) || store.transactions[0];
          return { data: { dispute: d, user: store.profile, transaction: t, evidence: [], events: [] }, error: null };
        }

        case "admin_resolve_dispute": {
          const d = store.disputes.find((x) => x.id === args.p_dispute_id);
          if (d) {
            d.status = args.p_resolution_action === "release_seller" ? "resolved_seller" : "resolved_buyer";
            d.resolution = args.p_resolution;
          }
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_list_admin_users":
          return { data: [{ user_id: userId, name: store.profile?.full_name || "Admin Test", phone: store.profile?.phone || "+22890000000", role: "super_admin" }], error: null };

        case "admin_list_audit_logs":
          return { data: { items: [{ id: uuid(), action: "test_mode_boot", actor: "Admin Test", created_at: nowIso(0) }] }, error: null };

        case "admin_list_platform_fees":
          return { data: { items: getTableRows(store, "platform_fees") }, error: null };

        case "admin_list_revenue_ledger":
          return { data: { items: [] }, error: null };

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
          saveStore(store);
          return { data: true, error: null };
        }

        case "admin_update_financial_settings":
          store.fee_settings = {
            ...store.fee_settings,
            commission_percent: args.p_commission_percent ?? store.fee_settings.commission_percent,
            commission_fixed: args.p_commission_fixed ?? store.fee_settings.commission_fixed,
            fee_payer: args.p_fee_payer ?? store.fee_settings.fee_payer,
            minimum_fee: args.p_minimum_fee ?? store.fee_settings.minimum_fee,
            maximum_fee: args.p_maximum_fee ?? null,
            version: Number(store.fee_settings.version || 1) + 1,
          };
          saveStore(store);
          return { data: store.fee_settings, error: null };

        case "admin_security_status":
          return {
            data: {
              all_sensitive_tables_rls: true,
              admin_rpc_anon_locked: true,
              service_role_exposed_to_client: false,
              admin_rpc_security_definer_count: 14,
              admin_rpc_anon_execute_count: 0,
              admin_rpc_authenticated_execute_count: 14,
              sensitive_tables_rls: { wallets: true, transactions: true, wallet_ledger: true },
              note: "Mode test local actif (sans base Supabase connectée).",
            },
            error: null,
          };

        case "get_public_settings":
          return { data: { mode: "test_local", currency: "XOF" }, error: null };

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

        if (name === "cinetpay-deposit") {
          const amount = Number(body.amount || 0);
          if (body.transaction_id) {
            const tx = store.transactions.find((t) => t.id === body.transaction_id);
            if (tx) {
              tx.status = "funded";
              tx.funding_status = "funded";
              tx.updated_at = nowIso(0);
              store.transaction_status_history.push({
                id: uuid(),
                transaction_id: tx.id,
                from_status: "pending",
                to_status: "funded",
                reason: `Paiement direct ${body.provider || "Mobile Money"} simulé (mode test)`,
                created_at: nowIso(0),
              });
            }
          } else {
            const before = store.wallet.balance;
            store.wallet.balance += amount;
            store.wallet_ledger.unshift({
              id: uuid(),
              wallet_id: store.wallet.id,
              entry_type: "deposit",
              amount,
              balance_before: before,
              balance_after: store.wallet.balance,
              locked_before: store.wallet.locked_balance,
              locked_after: store.wallet.locked_balance,
              description: `Recharge ${body.provider || "Mobile Money"} (mode test)`,
              created_at: nowIso(0),
            });
          }
          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: "Recharge confirmée (test)",
            message: `${amount.toLocaleString("fr-FR")} XOF traités via ${body.provider || "Mobile Money"}.`,
            is_read: false,
            created_at: nowIso(0),
          });
          saveStore(store);
          return { data: { success: true, message: "Opération test confirmée." }, error: null };
        }

        if (name === "cinetpay-withdraw") {
          const amount = Number(body.amount || 0);
          if (amount > store.wallet.balance) {
            return { data: { success: false, message: "Solde disponible insuffisant." }, error: null };
          }
          const before = store.wallet.balance;
          store.wallet.balance -= amount;
          store.wallet_ledger.unshift({
            id: uuid(),
            wallet_id: store.wallet.id,
            entry_type: "withdrawal_settled",
            amount,
            balance_before: before,
            balance_after: store.wallet.balance,
            locked_before: store.wallet.locked_balance,
            locked_after: store.wallet.locked_balance,
            description: `Retrait ${body.provider || "Mobile Money"} (mode test)`,
            created_at: nowIso(0),
          });
          store.notifications.unshift({
            id: uuid(),
            user_id: userId,
            title: "Retrait effectué (test)",
            message: `${amount.toLocaleString("fr-FR")} XOF envoyés vers ${body.phone || "votre numéro"}.`,
            is_read: false,
            created_at: nowIso(0),
          });
          saveStore(store);
          return { data: { success: true }, error: null };
        }

        if (name === "transaction-action") {
          const tx = store.transactions.find((t) => t.id === body.transaction_id);
          if (!tx) return { data: null, error: { message: "Transaction introuvable." } };
          const action = String(body.action || "");
          const prev = tx.status;

          if (action === "open_dispute") {
            tx.status = "disputed";
            store.disputes.unshift({
              id: uuid(),
              transaction_id: tx.id,
              opened_by: userId,
              opened_by_name: store.profile?.full_name || "Utilisateur Test",
              opened_by_phone: store.profile?.phone || "+22890000000",
              reason: body.reason || "Litige ouvert",
              description: body.reason || "Litige ouvert en mode test",
              status: "open",
              resolution: null,
              created_at: nowIso(0),
            });
          } else {
            tx.status = action;
            if (action === "completed" && store.wallet.locked_balance >= Number(tx.escrow_amount ?? tx.amount)) {
              store.wallet.locked_balance -= Number(tx.escrow_amount ?? tx.amount);
            }
          }
          tx.updated_at = nowIso(0);
          store.transaction_status_history.push({
            id: uuid(),
            transaction_id: tx.id,
            from_status: prev,
            to_status: tx.status,
            reason: body.reason || "Action effectuée",
            created_at: nowIso(0),
          });
          saveStore(store);
          return { data: { success: true }, error: null };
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
