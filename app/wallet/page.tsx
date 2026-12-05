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
  withdrawal_reserved: number;
  currency: string;
};

type LedgerEntry = {
  id: string;
  entry_type: string;
  amount: number | string;
  balance_before: number | string;
  balance_after: number | string;
  locked_before: number | string;
  locked_after: number | string;
  description: string | null;
  created_at: string;
};

const entryLabels: Record<string, string> = {
  lock: "Fonds sécurisés",
  release: "Fonds libérés",
  refund: "Remboursement",
  credit: "Crédit",
  debit: "Débit",
  deposit: "Recharge confirmée",
  withdrawal_reserve: "Retrait réservé",
  withdrawal_settled: "Retrait confirmé",
  withdrawal_refund: "Retrait remboursé",
  dispute_refund: "Remboursement de litige",
};

function withTimeout<T>(promise: PromiseLike<T>, ms = 6000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("Le chargement du wallet prend trop de temps.")), ms)
    ),
  ]);
}

export default function WalletPage() {
  const router = useRouter();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await withTimeout(supabase.auth.getUser());
        if (!user) throw new Error("Session expirée. Reconnectez-vous.");
        const { data, error: walletError } = await withTimeout(supabase.rpc("get_my_wallet"));
        if (walletError || !data) throw walletError || new Error("Wallet introuvable.");
        const current = data as Wallet;
        if (active) setWallet(current);
        const { data: entries, error: ledgerError } = await withTimeout(
          supabase
            .from("wallet_ledger")
            .select(
              "id,entry_type,amount,balance_before,balance_after,locked_before,locked_after,description,created_at"
            )
            .eq("wallet_id", current.id)
            .order("created_at", { ascending: false })
            .limit(50)
        );
        if (active) {
          if (ledgerError) setError(ledgerError.message);
          else setLedger((entries ?? []) as LedgerEntry[]);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Impossible de charger le wallet.");
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const money = (value: number, currency: string) =>
    new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(value);

  const currency = wallet?.currency || "XOF";

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Mon Wallet</h1>
          </div>
        </div>

        <section className="sp-balance-card">
          <CardLineArtwork />
          <div className="sp-balance-top">
            <span>Solde disponible</span>
            <WalletIcon size={18} strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="sp-total tabular-nums">
            {wallet ? money(Number(wallet.balance), currency) : "—"}
          </div>
          <div className="sp-balance-meta">
            <div>
              <span>Fonds sécurisés</span>
              <strong className="tabular-nums">
                {wallet ? money(Number(wallet.locked_balance), currency) : "—"}
              </strong>
            </div>
            <div>
              <span>Retraits en cours</span>
              <strong className="tabular-nums">
                {wallet ? money(Number(wallet.withdrawal_reserved || 0), currency) : "—"}
              </strong>
            </div>
          </div>
        </section>

        <section className="sp-quick-actions" aria-label="Actions du Wallet">
          <button type="button" className="sp-action" onClick={() => router.push("/wallet/deposit")}>
            <span className="sp-action-icon green">
              <Plus size={22} strokeWidth={2.4} />
            </span>
            <span>Recharger</span>
          </button>
          <button type="button" className="sp-action" onClick={() => router.push("/wallet/withdraw")}>
            <span className="sp-action-icon blue">
              <ArrowUpRight size={22} strokeWidth={2.4} />
            </span>
            <span>Retirer</span>
          </button>
        </section>

        <section className="sp-section-card">
          <div className="sp-section-head">
            <h2>Historique</h2>
          </div>

          {loading ? (
            <p className="sp-muted">Chargement…</p>
          ) : ledger.length === 0 ? (
            <div className="sp-empty-list">
              <div className="sp-empty-icon">
                <WalletIcon size={22} strokeWidth={1.8} />
              </div>
              <strong>Aucune opération</strong>
              <span>Vos dépôts, retraits et transferts apparaîtront ici.</span>
            </div>
          ) : (
            <div className="sp-transaction-list">
              {ledger.map((entry) => {
                const positive = ["credit", "refund", "deposit", "release", "withdrawal_refund", "dispute_refund"].includes(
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
