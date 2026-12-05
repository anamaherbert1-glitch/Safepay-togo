"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Fingerprint, ShieldCheck, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type PendingTransfer = {
  id: string;
  transfer_code: string;
  sender_user_id: string;
  sender_phone: string;
  recipient_phone: string;
  recipient_operator: string;
  montant: number;
  description: string;
};

const money = (n: number) => `${Math.round(n || 0).toLocaleString("fr-FR")} FCFA`;

export function DirectQrBiometricPopup({
  userId,
  userPhone,
}: {
  userId: string;
  userPhone: string;
}) {
  const [pending, setPending] = useState<PendingTransfer | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneMsg, setDoneMsg] = useState("");

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const poll = async () => {
      if (busy || doneMsg) return;
      try {
        const res = await fetch(
          `/api/qr-transfer/pending-sender?user_id=${encodeURIComponent(userId)}&phone=${encodeURIComponent(userPhone)}`
        );
        if (!res.ok || !active) return;
        const json = await res.json();
        if (active) {
          setPending((prev) => {
            if (!json?.pending) return null;
            if (prev?.id === json.pending.id) return prev;
            setPin("");
            setError("");
            return json.pending as PendingTransfer;
          });
        }
      } catch {}
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1400);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [userId, userPhone, busy, doneMsg]);

  const confirmTransfer = useCallback(
    async (withPasskey: boolean) => {
      if (!pending || busy) return;
      setError("");
      setBusy(true);
      try {
        const s = createClient();
        if (withPasskey) {
          const auth = s.auth as any;
          if (typeof auth.signInWithPasskey === "function") {
            const { error: pkErr } = await auth.signInWithPasskey();
            if (pkErr) throw pkErr;
          }
        } else {
          if (!/^\d{6}$/.test(pin)) {
            setError("Entrez votre code biométrique / PIN à 6 chiffres.");
            setBusy(false);
            return;
          }
          const { data: ok, error: pinErr } = await s.rpc("verify_my_pin", { p_pin: pin });
          if (pinErr) throw pinErr;
          if (!ok) {
            setError("Code PIN incorrect.");
            setBusy(false);
            return;
          }
        }

        const res = await fetch("/api/qr-transfer/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            transfer_id: pending.id,
            sender_user_id: userId,
            action: "confirm",
            biometric_verified: true,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || "Échec de l'envoi direct.");
        }

        const { error: rpcErr } = await s.rpc("confirm_direct_qr_transfer", {
          p_transfer_id: pending.id,
          p_transfer_code: pending.transfer_code,
          p_recipient_phone: pending.recipient_phone,
          p_recipient_operator: pending.recipient_operator,
          p_montant: pending.montant,
          p_description: pending.description,
          p_payout_reference: json.payout_reference,
        });
        if (rpcErr) throw rpcErr;

        setDoneMsg(
          `${money(pending.montant)} envoyés directement vers ${pending.recipient_phone} (${pending.recipient_operator}).`
        );
        window.dispatchEvent(new Event("cyenoo-store-updated"));
        setTimeout(() => {
          setPending(null);
          setDoneMsg("");
          setPin("");
        }, 1600);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Confirmation biométrique refusée.");
      } finally {
        setBusy(false);
      }
    },
    [busy, pending, pin, userId]
  );

  async function cancelTransfer() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await fetch("/api/qr-transfer/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transfer_id: pending.id,
          sender_user_id: userId,
          action: "cancel",
        }),
      });
      setPending(null);
      setPin("");
      setError("");
    } finally {
      setBusy(false);
    }
  }

  if (!pending) return null;

  return (
    <div
      className="sp-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Confirmation biométrique de transfert direct"
      style={{ zIndex: 85 }}
    >
      <div className="sp-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sp-sheet-handle" aria-hidden="true" />
        <div className="sp-section-head" style={{ marginBottom: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={20} color="var(--sp-primary)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
              Confirmer l&apos;envoi direct
            </h3>
          </div>
          <button
            type="button"
            className="sp-secondary-button"
            style={{ width: 34, minHeight: 34, padding: 0 }}
            onClick={() => void cancelTransfer()}
            aria-label="Refuser"
          >
            <X size={16} />
          </button>
        </div>

        {doneMsg ? (
          <p className="sp-success-note" role="status">
            <CheckCircle2 size={18} />
            <span>{doneMsg}</span>
          </p>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            <p className="sp-muted" style={{ fontSize: 13 }}>
              <strong>{pending.recipient_phone}</strong> vient de scanner votre code QR. Confirmez par biométrie pour envoyer l&apos;argent directement sans blocage escrow.
            </p>

            <div className="sp-sheet-amount">
              <div>
                <span style={{ display: "block" }}>{pending.recipient_operator}</span>
                <small style={{ color: "var(--sp-blue-soft-muted)", fontWeight: 600 }}>
                  {pending.recipient_phone}
                </small>
              </div>
              <strong className="tabular-nums">{money(pending.montant)}</strong>
            </div>

            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              disabled={busy}
              onClick={() => void confirmTransfer(true)}
            >
              <Fingerprint size={19} />
              <span>{busy ? "Envoi direct…" : "Confirmer par biométrie"}</span>
            </button>

            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                placeholder="Ou code PIN 6 chiffres"
                style={{
                  flex: 1,
                  minHeight: 42,
                  borderRadius: 12,
                  border: "1px solid var(--sp-line-strong)",
                  padding: "8px 12px",
                  fontSize: 14,
                  fontWeight: 700,
                  background: "var(--sp-bg)",
                  color: "var(--sp-text)",
                }}
              />
              <button
                type="button"
                className="sp-secondary-button"
                style={{ width: "auto", minHeight: 42, padding: "0 14px", fontSize: 13 }}
                disabled={busy || pin.length < 6}
                onClick={() => void confirmTransfer(false)}
              >
                Valider PIN
              </button>
            </div>

            {error && (
              <p className="sp-form-error" style={{ margin: 0 }} role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
