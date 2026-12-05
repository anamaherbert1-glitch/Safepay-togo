"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Setting = {
  commission_percent: number | string;
  commission_fixed: number | string;
  fee_payer: string;
  minimum_fee: number | string;
  maximum_fee: number | string | null;
  currency: string;
  version: number;
};

type Provider = { id: string; name: string; code: string; active: boolean };

type Method = {
  id: string;
  provider_id: string;
  name: string;
  code: string;
  country: string | null;
  currency: string;
  collection_enabled: boolean;
  payout_enabled: boolean;
  collection_fee_percent: number | string;
  collection_fee_fixed: number | string;
  payout_fee_percent: number | string;
  payout_fee_fixed: number;
  active: boolean;
};

type Analytics = {
  transaction_volume: number;
  safepay_revenue: number;
  provider_fees: number;
  payout_fees: number;
  buyer_fees: number;
  seller_fees: number;
  refunds: number;
  disputed_amount: number;
  escrow_locked: number;
  by_provider: Array<{ provider: string; volume: number; safepay_revenue: number; provider_revenue: number }>;
  by_day: Array<{ bucket: string; volume: number; safepay_revenue: number }>;
};

type Sim = {
  gross_amount: number;
  provider_collection_fee: number;
  safepay_fee: number;
  payout_fee: number;
  total_customer_fee: number;
  buyer_total: number;
  escrow_amount: number;
  seller_net: number;
  provider_revenue: number;
  safepay_revenue: number;
  fee_payer: string;
  payment_method: string | null;
};

const money = (n: number | string, c = "XOF") => {
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: c.trim(),
      maximumFractionDigits: 0,
    }).format(Number(n));
  } catch {
    return `${Number(n).toLocaleString("fr-FR")} ${c}`;
  }
};

const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#0b0d12",
  color: "#f3f4f6",
  border: "1px solid rgba(243,244,246,.16)",
  borderRadius: 10,
  padding: "10px 12px",
  outline: "none",
  fontSize: 13,
};

const card: React.CSSProperties = {
  background: "#12151d",
  border: "1px solid rgba(243,244,246,.12)",
  borderRadius: 14,
  padding: 20,
};

const button: React.CSSProperties = {
  background: "transparent",
  color: "#f3f4f6",
  border: "1.75px solid #f3f4f6",
  borderRadius: 10,
  padding: "10px 14px",
  fontWeight: 700,
  fontSize: 13,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
};

export default function FinancialPage() {
  const [setting, setSetting] = useState<Setting | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [methods, setMethods] = useState<Method[]>([]);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [amount, setAmount] = useState("100000");
  const [simProvider, setSimProvider] = useState("");
  const [simMethod, setSimMethod] = useState("");
  const [sim, setSim] = useState<Sim | null>(null);
  const [range, setRange] = useState("30");
  const [analytics, setAnalytics] = useState<Analytics | null>(null);

  const load = async () => {
    const s = createClient();
    const [{ data: fs }, { data: ps }, { data: ms }] = await Promise.all([
      s
        .from("safepay_fee_settings")
        .select("commission_percent,commission_fixed,fee_payer,minimum_fee,maximum_fee,currency,version")
        .eq("active", true)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle(),
      s.from("payment_providers").select("id,name,code,active").order("name"),
      s
        .from("payment_provider_methods")
        .select(
          "id,provider_id,name,code,country,currency,collection_enabled,payout_enabled,collection_fee_percent,collection_fee_fixed,payout_fee_percent,payout_fee_fixed,active"
        )
        .order("name"),
    ]);
    setSetting(fs as Setting | null);
    setProviders((ps ?? []) as Provider[]);
    setMethods((ms ?? []) as Method[]);
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - Number(range));
    (async () => {
      const { data } = await createClient().rpc("admin_financial_analytics", {
        p_start: start.toISOString(),
        p_end: end.toISOString(),
      });
      setAnalytics(data as Analytics | null);
    })();
  }, [range]);

  const selectedMethods = useMemo(
    () => methods.filter((m) => !simProvider || m.provider_id === simProvider),
    [methods, simProvider]
  );

  const update = (k: keyof Setting, v: string) =>
    setSetting((x) => (x ? { ...x, [k]: v } : x));

  async function saveSettings() {
    if (!setting) return;
    if (!confirmSave) {
      setConfirmSave(true);
      setMessage("Cliquez à nouveau sur Confirmer pour enregistrer la nouvelle version tarifaire.");
      return;
    }
    setBusy(true);
    setConfirmSave(false);
    try {
      const { data, error } = await createClient().rpc("admin_update_financial_settings", {
        p_commission_percent: Number(setting.commission_percent),
        p_commission_fixed: Number(setting.commission_fixed),
        p_fee_payer: setting.fee_payer,
        p_minimum_fee: Number(setting.minimum_fee),
        p_maximum_fee:
          setting.maximum_fee === null || setting.maximum_fee === ""
            ? null
            : Number(setting.maximum_fee),
        p_currency: setting.currency,
        p_reason: reason || "Modification depuis Configuration financière",
      });
      if (error) throw error;
      setMessage(`Configuration v${data.version} enregistrée.`);
      setReason("");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Modification impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function updateMethod(m: Method) {
    setBusy(true);
    try {
      const { error } = await createClient().rpc("admin_update_provider_method", {
        p_method_id: m.id,
        p_collection_fee_percent: Number(m.collection_fee_percent),
        p_collection_fee_fixed: Number(m.collection_fee_fixed),
        p_payout_fee_percent: Number(m.payout_fee_percent),
        p_payout_fee_fixed: Number(m.payout_fee_fixed),
        p_collection_enabled: m.collection_enabled,
        p_payout_enabled: m.payout_enabled,
        p_active: m.active,
        p_reason: reason || `Modification ${m.name}`,
      });
      if (error) throw error;
      setMessage(`${m.name} mis à jour.`);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Modification impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleProvider(p: Provider) {
    setBusy(true);
    try {
      const { error } = await createClient().rpc("admin_update_payment_provider", {
        p_provider_id: p.id,
        p_name: p.name,
        p_active: !p.active,
        p_reason: reason || `Statut fournisseur ${p.name}`,
      });
      if (error) throw error;
      setMessage(`${p.name} ${p.active ? "désactivé" : "activé"}.`);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Modification impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function simulate() {
    const n = Number(amount);
    if (!n || n <= 0) {
      setMessage("Montant de simulation invalide.");
      return;
    }
    const m = methods.find((x) => x.id === simMethod);
    const { data, error } = await createClient().rpc("calculate_transaction_fees", {
      p_amount: n,
      p_currency: "XOF",
      p_provider_id: m?.provider_id ?? null,
      p_payment_method_id: m?.id ?? null,
    });
    if (error) setMessage(error.message);
    else setSim(data as Sim);
  }

  const kpis = [
    ["Volume transactions", analytics?.transaction_volume ?? 0, "Activité"],
    ["Revenu Cyenoo", analytics?.safepay_revenue ?? 0, "Commissions"],
    ["Frais prestataires", analytics?.provider_fees ?? 0, "Prestataires"],
    ["Frais payout", analytics?.payout_fees ?? 0, "Payout"],
    ["Fonds protégés", analytics?.escrow_locked ?? 0, "Protection en cours"],
    ["Montant litigieux", analytics?.disputed_amount ?? 0, "Litiges"],
  ];

  return (
    <main className="financePage">
      <style>{`
        .financePage{min-height:100vh;background:#0b0d12;color:#f3f4f6;font-family:var(--font-sans),Inter,system-ui,sans-serif}
        .financeWrap{max-width:1280px;margin:auto;padding:24px}
        .muted{color:#9ca3af}
        .topbar{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:24px}
        .back{display:inline-flex;align-items:center;gap:7px;color:#f3f4f6;text-decoration:none;font-weight:600;font-size:13px}
        .hero{margin-bottom:22px}
        .hero h1{font-size:clamp(26px,3.5vw,36px);margin:0 0 6px;letter-spacing:-.02em}
        .kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:16px}
        .kpi strong{display:block;font-size:24px;margin:8px 0 4px;font-variant-numeric:tabular-nums}
        .grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-bottom:16px}
        .sectionTitle{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px}
        .sectionTitle h2{margin:0 0 5px;font-size:18px}
        .chart{height:210px;display:flex;align-items:end;gap:5px;padding:12px 0 0;border-bottom:1px solid rgba(243,244,246,.14)}
        .bar{flex:1;min-width:4px;background:rgba(243,244,246,.82);border-radius:6px 6px 0 0}
        .formGrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
        .field{display:block;color:#d1d5db;font-size:12px}
        .field input,.field select{margin-top:6px}
        .full{grid-column:1/-1}
        .provider{border-top:1px solid rgba(243,244,246,.12);padding:16px 0}
        .method{background:#0b0d12;border:1px solid rgba(243,244,246,.12);border-radius:12px;padding:14px;margin-top:10px}
        .methodGrid{display:grid;grid-template-columns:1.6fr repeat(4,minmax(90px,.65fr)) auto;gap:9px;align-items:end}
        .chips{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
        .chip{border-radius:8px;padding:6px 10px;font-weight:700;font-size:12px;background:transparent;cursor:pointer}
        .simGrid{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:14px}
        .simItem{background:#0b0d12;border:1px solid rgba(243,244,246,.12);border-radius:10px;padding:10px}
        .simItem span{font-size:11px;color:#9ca3af}
        .simItem strong{display:block;margin-top:4px;font-variant-numeric:tabular-nums}
        .notice{margin-top:16px;color:#f3f4f6;background:#12151d;border:1px solid rgba(243,244,246,.32);padding:12px 14px;border-radius:12px;font-size:13px}
        @media(max-width:900px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.grid2{grid-template-columns:1fr}.methodGrid{grid-template-columns:1fr 1fr}.methodGrid>div:first-child{grid-column:1/-1}}
        @media(max-width:600px){.financeWrap{padding:16px}.kpis{grid-template-columns:1fr}.formGrid,.simGrid{grid-template-columns:1fr}.full{grid-column:auto}.methodGrid{grid-template-columns:1fr}.methodGrid>div:first-child{grid-column:auto}}
      `}</style>
      <div className="financeWrap">
        <div className="topbar">
          <a className="back" href="/admin">
            <ArrowLeft size={17} strokeWidth={2.25} />
            Retour au tableau de bord
          </a>
          <button style={{ ...button, border: "1px solid rgba(243,244,246,.22)" }} onClick={load}>
            <RefreshCw size={15} strokeWidth={2.25} />
            Actualiser
          </button>
        </div>

        <header className="hero">
          <h1>Finance &amp; commissions</h1>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            Configuration des commissions Cyenoo, simulateur de frais et canaux de paiement.
          </p>
        </header>

        <div className="kpis">
          {kpis.map(([label, value, sub]) => (
            <section key={String(label)} className="kpi" style={card}>
              <div className="muted" style={{ fontSize: 12 }}>
                {label}
              </div>
              <strong>{money(Number(value))}</strong>
              <span className="muted" style={{ fontSize: 11 }}>
                {sub}
              </span>
            </section>
          ))}
        </div>

        <section style={{ ...card, marginBottom: 16 }}>
          <div className="sectionTitle">
            <div>
              <h2>Performance financière</h2>
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                Revenus Cyenoo sur la période sélectionnée.
              </p>
            </div>
            <select value={range} onChange={(e) => setRange(e.target.value)} style={{ ...input, width: 150 }}>
              <option value="7">7 jours</option>
              <option value="30">30 jours</option>
              <option value="90">90 jours</option>
              <option value="365">1 an</option>
            </select>
          </div>
          <div className="chart">
            {(analytics?.by_day ?? []).slice(-31).map((d, i) => {
              const max = Math.max(...(analytics?.by_day ?? []).map((x) => Number(x.safepay_revenue)), 1);
              return (
                <div
                  key={`${d.bucket}-${i}`}
                  className="bar"
                  title={`${d.bucket} • ${money(d.safepay_revenue)}`}
                  style={{ height: `${Math.max(4, (Number(d.safepay_revenue) / max) * 100)}%` }}
                />
              );
            })}
          </div>
        </section>

        <div className="grid2">
          <section style={card}>
            <h2 style={{ margin: "0 0 14px", fontSize: 18 }}>Commission Cyenoo</h2>
            {setting ? (
              <>
                <div className="formGrid">
                  <label className="field">
                    Pourcentage (%)
                    <input
                      style={input}
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={setting.commission_percent}
                      onChange={(e) => {
                        setConfirmSave(false);
                        update("commission_percent", e.target.value);
                      }}
                    />
                  </label>
                  <label className="field">
                    Frais fixe
                    <input
                      style={input}
                      type="number"
                      min="0"
                      value={setting.commission_fixed}
                      onChange={(e) => {
                        setConfirmSave(false);
                        update("commission_fixed", e.target.value);
                      }}
                    />
                  </label>
                  <label className="field">
                    Minimum
                    <input
                      style={input}
                      type="number"
                      min="0"
                      value={setting.minimum_fee}
                      onChange={(e) => {
                        setConfirmSave(false);
                        update("minimum_fee", e.target.value);
                      }}
                    />
                  </label>
                  <label className="field">
                    Maximum
                    <input
                      style={input}
                      type="number"
                      min="0"
                      value={setting.maximum_fee ?? ""}
                      onChange={(e) => {
                        setConfirmSave(false);
                        update("maximum_fee", e.target.value);
                      }}
                    />
                  </label>
                  <label className="field full">
                    Répartition des frais
                    <select
                      style={input}
                      value={setting.fee_payer}
                      onChange={(e) => {
                        setConfirmSave(false);
                        update("fee_payer", e.target.value);
                      }}
                    >
                      <option value="buyer">Expéditeur</option>
                      <option value="seller">Destinataire</option>
                      <option value="split">50 / 50</option>
                    </select>
                  </label>
                  <label className="field full">
                    Motif du changement
                    <input
                      style={input}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Raison de cette modification"
                    />
                  </label>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                  <button style={button} disabled={busy} onClick={saveSettings}>
                    {busy ? "Enregistrement…" : confirmSave ? "Confirmer l'enregistrement" : "Enregistrer la nouvelle version"}
                  </button>
                  {confirmSave && (
                    <button
                      type="button"
                      style={{ ...button, border: "1px solid rgba(243,244,246,.22)" }}
                      onClick={() => setConfirmSave(false)}
                    >
                      Annuler
                    </button>
                  )}
                </div>
                <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
                  Version active : {setting.version}. Les transferts passés conservent leur barème d&apos;origine.
                </p>
              </>
            ) : (
              <p className="muted">Chargement…</p>
            )}
          </section>

          <section style={card}>
            <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Simulateur de frais</h2>
            <p className="muted" style={{ fontSize: 12, margin: "0 0 12px" }}>
              Calcul identique au barème appliqué aux transferts.
            </p>
            <label className="field">
              Montant (FCFA)
              <input
                style={input}
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
              />
            </label>
            <label className="field" style={{ marginTop: 12 }}>
              Fournisseur
              <select
                style={input}
                value={simProvider}
                onChange={(e) => {
                  setSimProvider(e.target.value);
                  setSimMethod("");
                }}
              >
                <option value="">Portefeuille Cyenoo</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ marginTop: 12 }}>
              Méthode
              <select style={input} value={simMethod} onChange={(e) => setSimMethod(e.target.value)}>
                <option value="">Standard</option>
                {selectedMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <button style={{ ...button, marginTop: 14 }} onClick={simulate}>
              Calculer les frais
            </button>
            {sim && (
              <div className="simGrid">
                {[
                  ["Montant initial", sim.gross_amount],
                  ["Frais prestataire", sim.provider_collection_fee],
                  ["Commission Cyenoo", sim.safepay_fee],
                  ["Frais décaissement", sim.payout_fee],
                  ["Total à payer", sim.buyer_total],
                  ["Montant protégé", sim.escrow_amount],
                  ["Montant reçu", sim.seller_net],
                  ["Revenu Cyenoo", sim.safepay_revenue],
                ].map(([l, v]) => (
                  <div className="simItem" key={String(l)}>
                    <span>{l}</span>
                    <strong>{money(Number(v))}</strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <section style={card}>
          <div className="sectionTitle">
            <div>
              <h2>Fournisseurs &amp; méthodes</h2>
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                Activation, collecte et décaissement des opérateurs.
              </p>
            </div>
          </div>

          {providers.map((p) => (
            <div className="provider" key={p.id}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <strong>{p.name}</strong>
                  <span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>
                    {p.code}
                  </span>
                </div>
                <button
                  style={{
                    ...button,
                    border: p.active ? "1.75px solid #f3f4f6" : "1px solid rgba(243,244,246,.22)",
                    color: p.active ? "#f3f4f6" : "#9ca3af",
                  }}
                  disabled={busy}
                  onClick={() => toggleProvider(p)}
                >
                  {p.active ? "Actif" : "Inactif"}
                </button>
              </div>
              {methods
                .filter((m) => m.provider_id === p.id)
                .map((m) => (
                  <div className="method" key={m.id}>
                    <div className="methodGrid">
                      <div>
                        <strong>{m.name}</strong>
                        <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>
                          {m.country ?? "International"} • {m.currency}
                        </div>
                        <div className="chips">
                          <button
                            className="chip"
                            style={{
                              border: m.active ? "1.5px solid #f3f4f6" : "1px solid rgba(243,244,246,.2)",
                              color: m.active ? "#f3f4f6" : "#9ca3af",
                            }}
                            onClick={() =>
                              setMethods((xs) =>
                                xs.map((x) => (x.id === m.id ? { ...x, active: !x.active } : x))
                              )
                            }
                          >
                            {m.active ? "Méthode active" : "Méthode inactive"}
                          </button>
                          <button
                            className="chip"
                            style={{
                              border: m.collection_enabled ? "1.5px solid #f3f4f6" : "1px solid rgba(243,244,246,.2)",
                              color: m.collection_enabled ? "#f3f4f6" : "#9ca3af",
                            }}
                            onClick={() =>
                              setMethods((xs) =>
                                xs.map((x) =>
                                  x.id === m.id
                                    ? { ...x, collection_enabled: !x.collection_enabled }
                                    : x
                                )
                              )
                            }
                          >
                            {m.collection_enabled ? "Collecte ON" : "Collecte OFF"}
                          </button>
                          <button
                            className="chip"
                            style={{
                              border: m.payout_enabled ? "1.5px solid #f3f4f6" : "1px solid rgba(243,244,246,.2)",
                              color: m.payout_enabled ? "#f3f4f6" : "#9ca3af",
                            }}
                            onClick={() =>
                              setMethods((xs) =>
                                xs.map((x) =>
                                  x.id === m.id ? { ...x, payout_enabled: !x.payout_enabled } : x
                                )
                              )
                            }
                          >
                            {m.payout_enabled ? "Décaissement ON" : "Décaissement OFF"}
                          </button>
                        </div>
                      </div>
                      <label className="field">
                        Collecte %
                        <input
                          style={input}
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={m.collection_fee_percent}
                          onChange={(e) =>
                            setMethods((xs) =>
                              xs.map((x) =>
                                x.id === m.id
                                  ? { ...x, collection_fee_percent: Number(e.target.value) }
                                  : x
                              )
                            )
                          }
                        />
                      </label>
                      <label className="field">
                        Collecte fixe
                        <input
                          style={input}
                          type="number"
                          min="0"
                          value={m.collection_fee_fixed}
                          onChange={(e) =>
                            setMethods((xs) =>
                              xs.map((x) =>
                                x.id === m.id
                                  ? { ...x, collection_fee_fixed: Number(e.target.value) }
                                  : x
                              )
                            )
                          }
                        />
                      </label>
                      <label className="field">
                        Payout %
                        <input
                          style={input}
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={m.payout_fee_percent}
                          onChange={(e) =>
                            setMethods((xs) =>
                              xs.map((x) =>
                                x.id === m.id
                                  ? { ...x, payout_fee_percent: Number(e.target.value) }
                                  : x
                              )
                            )
                          }
                        />
                      </label>
                      <label className="field">
                        Payout fixe
                        <input
                          style={input}
                          type="number"
                          min="0"
                          value={m.payout_fee_fixed}
                          onChange={(e) =>
                            setMethods((xs) =>
                              xs.map((x) =>
                                x.id === m.id
                                  ? { ...x, payout_fee_fixed: Number(e.target.value) }
                                  : x
                              )
                            )
                          }
                        />
                      </label>
                      <button style={button} disabled={busy} onClick={() => updateMethod(m)}>
                        Enregistrer
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          ))}
        </section>

        {message && <div className="notice">{message}</div>}
      </div>
    </main>
  );
}
