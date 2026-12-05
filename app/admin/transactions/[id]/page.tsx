import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock } from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

const money = (v: unknown) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
    maximumFractionDigits: 0,
  }).format(Number(v ?? 0));

const display = (v: unknown) =>
  v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

export default async function AdminTransactionDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/admin/transactions/${encodeURIComponent(id)}`);
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) notFound();

  const { data, error } = await supabase.rpc("admin_list_transactions", {
    p_search: id,
    p_status: null,
    p_limit: 10,
    p_offset: 0,
  });
  if (error) throw new Error(error.message);
  const items = Array.isArray(data)
    ? (data as Row[])
    : (((data as Row | null)?.items as Row[] | undefined) ?? []);
  const transaction = items.find((x) => String(x.id ?? x.transaction_id) === id) ?? items[0];
  if (!transaction) notFound();

  const { data: history } = await supabase
    .from("transaction_status_history")
    .select("*")
    .eq("transaction_id", String(transaction.id ?? id))
    .order("created_at", { ascending: true });

  const { data: fees } = await supabase
    .from("platform_fees")
    .select("*")
    .eq("transaction_id", String(transaction.id ?? id))
    .order("created_at", { ascending: true });

  const status = String(transaction.status ?? "").toLowerCase();
  const steps = ["created", "funded", "delivered", "completed"];
  const current =
    status === "pending"
      ? 0
      : status === "funded"
      ? 1
      : status === "delivered"
      ? 2
      : status === "completed"
      ? 3
      : -1;

  return (
    <main className="safepay-shell">
      <style>{`
        .tx-detail{max-width:1100px;margin:0 auto;padding:24px 20px;color:var(--sp-text)}
        .tx-back{display:inline-flex;align-items:center;gap:7px;margin-bottom:16px;text-decoration:none}
        .tx-grid{display:grid;grid-template-columns:2fr 1fr;gap:14px;margin-top:18px}
        .tx-card{border:1px solid var(--sp-line);border-radius:16px;padding:18px;background:var(--sp-card,#fff);color:var(--sp-text)}
        .tx-card h2{margin:0 0 12px;font-size:16px;font-weight:700}
        .tx-kv{display:grid;grid-template-columns:1fr 1fr;gap:8px}
        .tx-kv div{padding:10px 12px;border-radius:12px;background:var(--sp-soft)}
        .tx-kv small{display:block;color:var(--sp-muted);font-size:11px}
        .tx-kv strong{display:block;margin-top:4px;word-break:break-word;font-size:13px;font-variant-numeric:tabular-nums}
        .tx-timeline{display:grid;gap:8px}
        .tx-step{display:flex;gap:10px;align-items:center;padding:10px 12px;border:1px solid var(--sp-line);border-radius:12px;font-size:13px}
        .tx-step.done{border-color:var(--sp-primary);background:var(--sp-soft)}
        .tx-table{width:100%;border-collapse:collapse;font-size:12px}
        .tx-table th,.tx-table td{text-align:left;padding:9px;border-bottom:1px solid var(--sp-line)}
        @media(max-width:750px){.tx-grid{grid-template-columns:1fr}.tx-kv{grid-template-columns:1fr}}
      `}</style>
      <section className="tx-detail">
        <a className="tx-back safepay-secondary" href="/admin">
          <ArrowLeft size={17} strokeWidth={2.25} />
          Retour au tableau de bord
        </a>
        <h1 className="sp-title" style={{ marginTop: 4 }}>
          Transfert {id}
        </h1>
        <p className="sp-muted" style={{ fontSize: 14 }}>
          Consultation sécurisée du dossier et de l&apos;historique des statuts.
        </p>

        <div className="tx-grid">
          <section className="tx-card">
            <h2>Informations du transfert</h2>
            <div className="tx-kv">
              {Object.entries(transaction)
                .slice(0, 16)
                .map(([k, v]) => (
                  <div key={k}>
                    <small>{k.replaceAll("_", " ")}</small>
                    <strong>
                      {k.includes("amount") || k.includes("fee") || k.includes("volume")
                        ? money(v)
                        : display(v)}
                    </strong>
                  </div>
                ))}
            </div>
          </section>

          <section className="tx-card">
            <h2>Progression</h2>
            <div className="tx-timeline">
              {steps.map((step, index) => {
                const isDone = current >= index;
                return (
                  <div className={`tx-step ${isDone ? "done" : ""}`} key={step}>
                    {isDone ? (
                      <CheckCircle2 size={17} color="var(--sp-text)" strokeWidth={2.25} />
                    ) : (
                      <Clock size={17} color="var(--sp-muted)" strokeWidth={2.1} />
                    )}
                    <strong>{step}</strong>
                  </div>
                );
              })}
            </div>
            <p className="sp-muted" style={{ marginTop: 12, fontSize: 13 }}>
              Statut actuel : <strong>{status || "—"}</strong>
            </p>
          </section>

          <section className="tx-card">
            <h2>Historique des statuts</h2>
            {history?.length ? (
              <div style={{ overflowX: "auto" }}>
                <table className="tx-table">
                  <thead>
                    <tr>
                      {Object.keys(history[0]).map((k) => (
                        <th key={k}>{k.replaceAll("_", " ")}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((r, i) => (
                      <tr key={String(r.id ?? i)}>
                        {Object.keys(history[0]).map((k) => (
                          <td key={k}>{display(r[k])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sp-muted">Aucun historique disponible.</p>
            )}
          </section>

          <section className="tx-card">
            <h2>Frais plateforme</h2>
            {fees?.length ? (
              <div style={{ overflowX: "auto" }}>
                <table className="tx-table">
                  <thead>
                    <tr>
                      {Object.keys(fees[0]).map((k) => (
                        <th key={k}>{k.replaceAll("_", " ")}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {fees.map((r, i) => (
                      <tr key={String(r.id ?? i)}>
                        {Object.keys(fees[0]).map((k) => (
                          <td key={k}>
                            {k.includes("amount") || k.includes("fee")
                              ? money(r[k])
                              : display(r[k])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sp-muted">Aucun frais enregistré.</p>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}
