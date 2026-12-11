"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe,
  Headphones,
  Landmark,
  Network,
  QrCode,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  type AdminDisbursementItem,
  type AdminDisputeItem,
  type AdminInfrastructureSummary,
  type AdminOverviewStats,
  type AdminQrTransferItem,
  type AdminRechargeItem,
  type AdminSection,
  type AdminSupportTicket,
  type AdminTxItem,
  type TimeseriesPoint,
  formatDateTime,
  formatFcfa,
  isTodayIso,
} from "./types";

type Props = {
  stats: AdminOverviewStats;
  enterpriseBalance: number;
  infrastructure: AdminInfrastructureSummary;
  qrTransfers: AdminQrTransferItem[];
  disbursements: AdminDisbursementItem[];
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
  infrastructure,
  qrTransfers,
  disbursements,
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

  const layer1Rails = infrastructure.rails.filter((r) => r.layer === "1_direct_operator");
  const failoverActive = layer1Rails.some((r) => r.status === "down" || r.status === "degraded");
  const qrSentCount = qrTransfers.filter((q) => q.statut === "ENVOYE_DIRECT").length;
  const qrPendingCount = qrTransfers.filter(
    (q) => q.statut === "EN_ATTENTE_SCAN" || q.statut === "SCANNE_ATTENTE_BIOMETRIE"
  ).length;

  const activeLockedOrders = recentTx.filter((tx) => {
    const st = String(tx.escrow_statut || tx.status || "").toUpperCase();
    return (
      st === "BLOQUE" ||
      st === "PAYE_BLOQUE" ||
      st === "FUNDED" ||
      st === "EXPEDIE" ||
      st === "DELIVERED" ||
      st === "LITIGE" ||
      st === "DISPUTED"
    );
  });
  const totalEscrowLocked =
    Number(stats.escrow_locked || 0) ||
    activeLockedOrders.reduce((sum, tx) => sum + Number(tx.montant_bloque ?? tx.amount ?? 0), 0);

  const todayOrdersToProcess = recentTx.filter((tx) => {
    const st = String(tx.escrow_statut || tx.status || "").toUpperCase();
    const needsAction =
      st === "BLOQUE" || st === "PAYE_BLOQUE" || st === "FUNDED" || st === "EXPEDIE" || st === "DELIVERED";
    return needsAction && isTodayIso(tx.created_at);
  }).length;

  const failedPayoutsCount = disbursements.filter((d) => {
    const st = String(d.statut || d.status || "").toUpperCase();
    return st === "ECHOUE" || st === "FAILED";
  }).length;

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

      {/* 4 cartes KPI principales cliquables (Cyenoo Studio + indicateurs vitaux) */}
      <div className="cs-kpi-grid" aria-label="Indicateurs principaux">
        <button
          type="button"
          className="cs-kpi primary"
          style={{ textAlign: "left", cursor: "pointer" }}
          onClick={() => onNavigate("operations", "transactions")}
        >
          <span className="cs-kpi-label">Total bloqué en escrow</span>
          <strong className="cs-kpi-value">{formatFcfa(totalEscrowLocked)}</strong>
          <span className="cs-kpi-meta">
            Volume : {formatFcfa(stats.volume_total)} · {stats.transactions_count} cmd · {stats.users_count} comptes
          </span>
        </button>

        <button
          type="button"
          className="cs-kpi"
          style={{ textAlign: "left", cursor: "pointer" }}
          onClick={() => onNavigate("operations", "transactions")}
        >
          <span className="cs-kpi-label">Commandes à traiter aujourd&apos;hui</span>
          <strong className="cs-kpi-value">{todayOrdersToProcess}</strong>
          <span className="cs-kpi-meta">
            Compte Cyenoo (3%) : {formatFcfa(enterpriseBalance || stats.commissions_total)}
          </span>
        </button>

        <button
          type="button"
          className="cs-kpi"
          style={{ textAlign: "left", cursor: "pointer" }}
          onClick={() => onNavigate("mediation", "disputes")}
        >
          <span className="cs-kpi-label">Litiges ouverts</span>
          <strong className="cs-kpi-value" style={{ color: openDisputes.length > 0 ? "var(--cs-red)" : undefined }}>
            {openDisputes.length}
          </strong>
          <span className="cs-kpi-meta">
            Cantonnement :{" "}
            {formatFcfa(
              infrastructure.bank_custody.cantonment_balance ||
                stats.escrow_locked + stats.wallet_balance
            )}
          </span>
        </button>

        <button
          type="button"
          className="cs-kpi"
          style={{ textAlign: "left", cursor: "pointer" }}
          onClick={() => onNavigate("operations", "payouts")}
        >
          <span className="cs-kpi-label">Payouts échoués</span>
          <strong className="cs-kpi-value" style={{ color: failedPayoutsCount > 0 ? "var(--cs-red)" : undefined }}>
            {failedPayoutsCount}
          </strong>
          <span className="cs-kpi-meta">
            {openTickets.length} ticket{openTickets.length > 1 ? "s" : ""} · {pendingRechargements.length} recharge{pendingRechargements.length > 1 ? "s" : ""} · {qrSentCount} QR
          </span>
        </button>
      </div>

      {/* Live 3-Layer Infrastructure + Direct QR Summary Strip */}
      <section className="cs-card" style={{ display: "grid", gap: 14 }}>
        <div className="cs-card-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="cs-card-title">Supervision Architecture 3 Couches &amp; QR Direct</h2>
            <p className="cs-card-sub">
              Routage Moov Flooz / Yas Mixx, secours InTouch Togo, expansion UEMOA et séquestre bancaire
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="cs-btn cs-btn-secondary cs-btn-sm"
              onClick={() => onNavigate("operations", "qr")}
            >
              <QrCode size={14} />
              <span>QR Directs ({qrTransfers.length})</span>
            </button>
            <button
              type="button"
              className="cs-btn cs-btn-primary cs-btn-sm"
              onClick={() => onNavigate("system", "layers")}
            >
              <span>Piloter les 3 couches</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        <div className="cs-grid-2" style={{ gap: 12 }}>
          <div className="cs-priority-row">
            <div className="cs-priority-info">
              <Network size={18} color={failoverActive ? "#d97706" : "#16a34a"} style={{ flexShrink: 0 }} />
              <div>
                <strong style={{ display: "block", fontSize: 13.5 }}>
                  Couche 1 · Opérateurs Directs Togo
                </strong>
                <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                  {layer1Rails.map((r) => `${r.label.split(" ")[0]} ${r.label.split(" ")[1]}: ${r.status === "active" ? "Direct" : "Secours"}`).join(" · ")}
                </span>
              </div>
            </div>
            <span className={`cs-pill ${failoverActive ? "warning" : "success"}`}>
              {failoverActive ? "Bascule InTouch" : "Direct Actif"}
            </span>
          </div>

          <div className="cs-priority-row">
            <div className="cs-priority-info">
              <Globe size={18} color="#0284c7" style={{ flexShrink: 0 }} />
              <div>
                <strong style={{ display: "block", fontSize: 13.5 }}>
                  Couche 2 · InTouch Togo &amp; Expansion UEMOA
                </strong>
                <span style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                  Corridors : TG · BJ · CI · SN · QR en attente : {qrPendingCount}
                </span>
              </div>
            </div>
            <span className={`cs-pill ${failoverActive ? "warning" : "success"}`}>
              {failoverActive ? "Relais actif" : "Prêt"}
            </span>
          </div>
        </div>

        <div className="cs-priority-row">
          <div className="cs-priority-info">
            <Landmark size={18} color="var(--cs-accent)" style={{ flexShrink: 0 }} />
            <div>
              <strong style={{ display: "block", fontSize: 13.5 }}>
                Couche 3 · {infrastructure.bank_custody.bank_name}
              </strong>
              <span className="tabular-nums" style={{ fontSize: 12, color: "var(--cs-muted)" }}>
                Compte séquestre : {infrastructure.bank_custody.account_reference} · Séparé du compte Cyenoo ({formatFcfa(enterpriseBalance)})
              </span>
            </div>
          </div>
          <span className="cs-pill success">Réconcilié</span>
        </div>
      </section>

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
                Aucun litige, ticket support ou recharge en attente pour le moment.
              </span>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {openDisputes.slice(0, 2).map((d) => (
                <div key={d.id} className="cs-priority-row">
                  <div className="cs-priority-info">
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
                <div key={r.id} className="cs-priority-row">
                  <div className="cs-priority-info">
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
                <div key={t.id} className="cs-priority-row">
                  <div className="cs-priority-info">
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
                      <TxStatusBadge status={tx.escrow_statut || tx.status} />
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
  if (status === "funded" || status === "BLOQUE" || status === "PAYE_BLOQUE") {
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
