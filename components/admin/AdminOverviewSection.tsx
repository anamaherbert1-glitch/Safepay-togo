"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Headphones,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  type AdminDisputeItem,
  type AdminOverviewStats,
  type AdminRechargeItem,
  type AdminSection,
  type AdminSupportTicket,
  type AdminTxItem,
  type TimeseriesPoint,
  formatDateTime,
  formatFcfa,
} from "./types";

type Props = {
  stats: AdminOverviewStats;
  enterpriseBalance: number;
  series: TimeseriesPoint[];
  days: number;
  onChangeDays: (days: number) => void;
  recentTx: AdminTxItem[];
  openDisputes: AdminDisputeItem[];
  openTickets: AdminSupportTicket[];
  pendingRechargements: AdminRechargeItem[];
  maintenanceMode: boolean;
  onNavigate: (section: AdminSection, subtab?: string) => void;
};

export function AdminOverviewSection({
  stats,
  enterpriseBalance,
  series,
  days,
  onChangeDays,
  recentTx,
  openDisputes,
  openTickets,
  pendingRechargements,
  maintenanceMode,
  onNavigate,
}: Props) {
  const [metric, setMetric] = useState<"volume" | "revenue">("volume");

  const maxVal = Math.max(
    1,
    ...series.map((p) => (metric === "volume" ? p.transaction_volume : p.safepay_revenue))
  );

  const urgentTotal =
    openDisputes.length + openTickets.length + pendingRechargements.length;

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {maintenanceMode && (
        <div
          className="cs-card"
          style={{
            borderColor: "#fca5a5",
            background: "#fef2f2",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AlertTriangle size={20} color="#dc2626" />
            <div>
              <strong style={{ display: "block", fontSize: 14, color: "#991b1b" }}>
                Mode maintenance activé
              </strong>
              <span style={{ fontSize: 13, color: "#b91c1c" }}>
                Les transferts, dépôts et retraits utilisateurs sont actuellement bloqués.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="cs-btn cs-btn-danger cs-btn-sm"
            onClick={() => onNavigate("system", "flags")}
          >
            Gérer les interrupteurs
          </button>
        </div>
      )}

      <div className="cs-kpi-grid">
        <div className="cs-kpi primary">
          <span className="cs-kpi-label">Volume traité</span>
          <strong className="cs-kpi-value">{formatFcfa(stats.volume_total)}</strong>
          <span className="cs-kpi-meta">
            {stats.transactions_count} transaction{stats.transactions_count > 1 ? "s" : ""} · {stats.users_count} comptes
          </span>
        </div>

        <div className="cs-kpi">
          <span className="cs-kpi-label">Compte Entreprise Cyenoo</span>
          <strong className="cs-kpi-value">{formatFcfa(enterpriseBalance || stats.commissions_total)}</strong>
          <span className="cs-kpi-meta">Commissions prélevées à la libération</span>
        </div>

        <div className="cs-kpi">
          <span className="cs-kpi-label">Fonds sécurisés (Escrow)</span>
          <strong className="cs-kpi-value">{formatFcfa(stats.escrow_locked)}</strong>
          <span className="cs-kpi-meta">
            Solde portefeuille : {formatFcfa(stats.wallet_balance)}
          </span>
        </div>

        <div className="cs-kpi">
          <span className="cs-kpi-label">Actions en attente</span>
          <strong className="cs-kpi-value">{urgentTotal}</strong>
          <span className="cs-kpi-meta">
            {openDisputes.length} litige{openDisputes.length > 1 ? "s" : ""} · {openTickets.length} ticket{openTickets.length > 1 ? "s" : ""} · {pendingRechargements.length} recharge{pendingRechargements.length > 1 ? "s" : ""}
          </span>
        </div>
      </div>

      <div className="cs-grid-2">
        <section className="cs-card">
          <div className="cs-card-head">
            <div>
              <h2 className="cs-card-title">Activité de la plateforme</h2>
              <p className="cs-card-sub">
                Évolution journalière des {metric === "volume" ? "volumes transférés" : "revenus commissions"}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <div className="cs-tabs">
                <button
                  type="button"
                  className={`cs-tab${metric === "volume" ? " active" : ""}`}
                  onClick={() => setMetric("volume")}
                >
                  Volume
                </button>
                <button
                  type="button"
                  className={`cs-tab${metric === "revenue" ? " active" : ""}`}
                  onClick={() => setMetric("revenue")}
                >
                  Revenus
                </button>
              </div>
              <div className="cs-tabs">
                {[7, 14, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`cs-tab${days === d ? " active" : ""}`}
                    onClick={() => onChangeDays(d)}
                  >
                    {d}j
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="cs-chart" role="img" aria-label="Graphique d'activité journalière">
            {series.map((pt, index) => {
              const val = metric === "volume" ? pt.transaction_volume : pt.safepay_revenue;
              const pct = Math.max(4, Math.round((val / maxVal) * 100));
              const showLabel = series.length <= 14 || index % 3 === 0 || index === series.length - 1;
              return (
                <div key={pt.date} className="cs-chart-col" title={`${pt.date} · ${formatFcfa(val)}`}>
                  <div className="cs-chart-bar-wrap">
                    <div className="cs-chart-bar" style={{ height: `${pct}%` }} />
                  </div>
                  <span className="cs-chart-label">{showLabel ? pt.date.slice(5) : ""}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="cs-card">
          <div className="cs-card-head">
            <div>
              <h2 className="cs-card-title">File prioritaire</h2>
              <p className="cs-card-sub">Éléments nécessitant votre validation créateur</p>
            </div>
          </div>

          {urgentTotal === 0 ? (
            <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--cs-muted)" }}>
              <CheckCircle2 size={28} color="#16a34a" style={{ margin: "0 auto 8px" }} />
              <strong style={{ display: "block", fontSize: 14, color: "var(--cs-text)" }}>
                Tout est traité
              </strong>
              <span style={{ fontSize: 13 }}>
                Aucun litige, ticket support ou retrait en attente pour le moment.
              </span>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {openDisputes.slice(0, 2).map((d) => (
                <div
                  key={d.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 14px",
                    borderRadius: 11,
                    border: "1px solid var(--cs-border)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <AlertTriangle size={18} color="#dc2626" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        Litige · {d.reason}
                      </strong>
                      <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                        {d.opened_by_name} · {formatDateTime(d.created_at)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="cs-btn cs-btn-secondary cs-btn-sm"
                    onClick={() => onNavigate("mediation", "disputes")}
                  >
                    <span>Traiter</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              ))}

              {pendingRechargements.slice(0, 2).map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 14px",
                    borderRadius: 11,
                    border: "1px solid var(--cs-border)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <Wallet size={18} color="#d97706" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <strong className="tabular-nums" style={{ display: "block", fontSize: 13.5 }}>
                        Recharge EN_ATTENTE · {formatFcfa(r.montant)}
                      </strong>
                      <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                        {r.telephone} · {r.operateur}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="cs-btn cs-btn-secondary cs-btn-sm"
                    onClick={() => onNavigate("operations", "rechargements")}
                  >
                    <span>Suivre</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              ))}

              {openTickets.slice(0, 2).map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 14px",
                    borderRadius: 11,
                    border: "1px solid var(--cs-border)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <Headphones size={18} color="#0284c7" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        Support · {t.message}
                      </strong>
                      <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                        {t.name} · {formatDateTime(t.updated_at)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="cs-btn cs-btn-secondary cs-btn-sm"
                    onClick={() => onNavigate("mediation", "support")}
                  >
                    <span>Répondre</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="cs-card">
        <div className="cs-card-head">
          <div>
            <h2 className="cs-card-title">Dernières transactions</h2>
            <p className="cs-card-sub">Flux temps réel de l&apos;application utilisateur</p>
          </div>
          <button
            type="button"
            className="cs-btn cs-btn-secondary cs-btn-sm"
            onClick={() => onNavigate("operations", "transactions")}
          >
            <span>Tout afficher</span>
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Objet</th>
                <th>Destinataire</th>
                <th>Opérateur</th>
                <th>Statut</th>
                <th className="cs-num">Montant</th>
                <th className="cs-num">Commission</th>
              </tr>
            </thead>
            <tbody>
              {recentTx.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", color: "var(--cs-muted)", padding: 28 }}>
                    Aucune transaction enregistrée.
                  </td>
                </tr>
              ) : (
                recentTx.slice(0, 5).map((tx) => (
                  <tr key={tx.id}>
                    <td>
                      <strong style={{ display: "block", fontSize: 13.5 }}>{tx.description}</strong>
                      <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>{formatDateTime(tx.created_at)}</span>
                    </td>
                    <td className="tabular-nums">{tx.seller_phone}</td>
                    <td>{tx.recipient_operator || "Wallet"}</td>
                    <td>
                      <TxStatusBadge status={tx.status} />
                    </td>
                    <td className="cs-num" style={{ fontWeight: 700 }}>{formatFcfa(tx.amount)}</td>
                    <td className="cs-num" style={{ color: "var(--cs-muted)" }}>{formatFcfa(tx.commission)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function TxStatusBadge({ status }: { status: string }) {
  if (status === "completed" || status === "LIBERE") {
    return (
      <span className="cs-status success">
        <CheckCircle2 size={15} />
        Libéré
      </span>
    );
  }
  if (status === "delivered" || status === "EXPEDIE") {
    return (
      <span className="cs-status warning">
        <Clock size={15} />
        Expédié
      </span>
    );
  }
  if (status === "funded" || status === "BLOQUE") {
    return (
      <span className="cs-status info">
        <ShieldCheck size={15} />
        Payé &amp; Bloqué
      </span>
    );
  }
  if (status === "disputed" || status === "LITIGE") {
    return (
      <span className="cs-status danger">
        <AlertTriangle size={15} />
        Litige
      </span>
    );
  }
  if (status === "cancelled" || status === "REMBOURSE") {
    return <span className="cs-status muted">Remboursé</span>;
  }
  return (
    <span className="cs-status warning">
      <Clock size={15} />
      En attente
    </span>
  );
}
