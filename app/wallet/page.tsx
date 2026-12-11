"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Plus, Wallet as WalletIcon } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CardLineArtwork } from "@/components/ui/AmbientArtwork";
import { createClient } from "@/lib/supabase/client";

type Wallet = {
  id: string;
  balance: number;
  locked_balance: number;
  currency: string;
};

type Rechargement = {
  id: string;
  montant: number;
  operateur: string;
  telephone: string;
  statut: "EN_ATTENTE" | "CONFIRME" | "ECHOUE";
  reference_operateur: string;
  created_at: string;
};

type LedgerEntry = {
  id: string;
  entry_type: string;
  amount: number | string;
  balance_before: number | string;
  balance_after: number | string;
  description: string | null;
  created_at: string;
};

const entryLabels: Record<string, string> = {
  lock: "Commande bloquée (Escrow)",
  release: "Escrow libéré au vendeur",
  refund: "Remboursement escrow",
  credit: "Crédit",
  debit: "Débit",
  deposit: "Rechargement confirmé (Webhook)",
  direct_qr_send: "Envoi direct QR (sans escrow)",
  direct_qr_receive: "Réception directe QR",
  dispute_refund: "Remboursement suite à litige",
  admin_credit: "Crédit administrateur",
  admin_debit: "Ajustement administrateur",
};

function withTimeout<T>(promise: PromiseLike<T>, ms = 6000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("Le chargement du portefeuille prend trop de temps.")), ms)
    ),
  ]);
}

export default function WalletPage() {
  const router = useRouter();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [rechargements, setRechargements] = useState<Rechargement[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await withTimeout(supabase.auth.getUser());
        if (!user) throw new Error("Session expirée. Reconnectez-vous.");
        const { data, error: walletError } = await withTimeout(supabase.rpc("get_my_wallet"));
        if (walletError || !data) throw walletError || new Error("Portefeuille introuvable.");
        const current = data as Wallet;
        if (active) setWallet(current);

        const [rechRes, ledgerRes] = await Promise.all([
          withTimeout(
            supabase
              .from("rechargements")
              .select("id,montant,operateur,telephone,statut,reference_operateur,created_at")
              .order("created_at", { ascending: false })
              .limit(20)
          ),
          withTimeout(
            supabase
              .from("wallet_ledger")
              .select("id,entry_type,amount,balance_before,balance_after,description,created_at")
              .eq("wallet_id", current.id)
              .order("created_at", { ascending: false })
              .limit(50)
          ),
        ]);

        if (active) {
          if (!rechRes.error) setRechargements((rechRes.data ?? []) as Rechargement[]);
          if (ledgerRes.error) setError(ledgerRes.error.message);
          else setLedger((ledgerRes.data ?? []) as LedgerEntry[]);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Impossible de charger le portefeuille.");
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const money = (value: number, currency: string) =>
    `${Math.round(value || 0).toLocaleString("fr-FR")} ${currency === "XOF" ? "FCFA" : currency}`;

  const currency = wallet?.currency || "XOF";

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Mon Portefeuille</h1>
          </div>
        </div>

        <section className="sp-balance-card">
          <CardLineArtwork />
          <div className="sp-balance-top">
            <span>Solde disponible</span>
            <WalletIcon size={18} strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="sp-total tabular-nums">
            {wallet ? money(Number(wallet.balance), currency) : "0 FCFA"}
          </div>
          <div className="sp-balance-meta">
            <div>
              <span>Fonds bloqués en escrow</span>
              <strong className="tabular-nums">
                {wallet ? money(Number(wallet.locked_balance), currency) : "0 FCFA"}
              </strong>
            </div>
            <div>
              <span>Versements vendeurs</span>
              <strong>Automatiques (Mobile Money)</strong>
            </div>
          </div>
        </section>

        <div style={{ marginTop: 4 }}>
          <button
            type="button"
            className="safepay-primary cyenoo-primary"
            onClick={() => router.push("/wallet/deposit")}
          >
            <Plus size={20} strokeWidth={2.4} />
            <span>Recharger mon portefeuille</span>
          </button>
        </div>

        {rechargements.length > 0 && (
          <section className="sp-section-card">
            <div className="sp-section-head">
              <h2>Rechargements Mobile Money</h2>
            </div>
            <div className="sp-transaction-list">
              {rechargements.slice(0, 8).map((r) => (
                <div className="sp-transaction-row" key={r.id}>
                  <span className={`sp-tx-icon ${r.statut === "CONFIRME" ? "green" : r.statut === "ECHOUE" ? "rose" : "amber"}`}>
                    <ArrowDownLeft size={19} strokeWidth={2.3} />
                  </span>
                  <span className="sp-tx-main">
                    <strong>{r.operateur}</strong>
                    <small>{r.reference_operateur}</small>
                    <small>{new Date(r.created_at).toLocaleString("fr-FR")}</small>
                  </span>
                  <span className="sp-tx-side">
                    <strong className="tabular-nums">+{money(Number(r.montant), currency)}</strong>
                    <small className={`sp-status ${r.statut === "CONFIRME" ? "sp-status-completed" : r.statut === "ECHOUE" ? "sp-status-disputed" : "sp-status-pending"}`}>
                      {r.statut}
                    </small>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="sp-section-card">
          <div className="sp-section-head">
            <h2>Historique du portefeuille</h2>
          </div>

          {loading ? (
            <p className="sp-muted">Chargement…</p>
          ) : ledger.length === 0 ? (
            <div className="sp-empty-list">
              <div className="sp-empty-icon">
                <WalletIcon size={22} strokeWidth={1.8} />
              </div>
              <strong>Aucune opération</strong>
              <span>Rechargez votre portefeuille pour passer des commandes protégées.</span>
            </div>
          ) : (
            <div className="sp-transaction-list">
              {ledger.map((entry) => {
                const positive = ["credit", "refund", "deposit", "dispute_refund", "admin_credit"].includes(
                  entry.entry_type
                );
                return (
                  <div className="sp-transaction-row" key={entry.id}>
                    <span className={`sp-tx-icon ${positive ? "green" : "amber"}`}>
                      {positive ? (
                        <ArrowDownLeft size={19} strokeWidth={2.3} />
                      ) : (
                        <ArrowUpRight size={19} strokeWidth={2.3} />
                      )}
                    </span>
                    <span className="sp-tx-main">
                      <strong>{entryLabels[entry.entry_type] ?? entry.entry_type}</strong>
                      <small>{entry.description ?? "Opération Cyenoo"}</small>
                      <small>{new Date(entry.created_at).toLocaleString("fr-FR")}</small>
                    </span>
                    <span className="sp-tx-side">
                      <strong className="tabular-nums">
                        {positive ? "+" : "−"}
                        {money(Number(entry.amount), currency)}
                      </strong>
                      <small className="tabular-nums">
                        Solde : {money(Number(entry.balance_after), currency)}
                      </small>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {error && (
            <p className="sp-form-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </section>
    </AppShell>
  );
}
