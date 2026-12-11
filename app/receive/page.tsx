"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, QrCode, ScanLine, ShieldOff } from "lucide-react";
import QRCode from "qrcode";
import { AppShell } from "@/components/navigation/AppShell";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { createClient } from "@/lib/supabase/client";
import {
  buildPersonalCyenooQrPayload,
  deriveCyenooAccountCode,
  encodeCyenooQr,
} from "@/lib/qrEscrow";

export default function ReceiveQrPage() {
  const [loading, setLoading] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [accountCode, setAccountCode] = useState("");
  const [fullName, setFullName] = useState("Utilisateur Cyenoo");
  const [phone, setPhone] = useState("");
  const [operator, setOperator] = useState("Mixx by Yas (Togocel)");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = createClient();
        const [authRes, profRes, accRes] = await Promise.all([
          s.auth.getUser(),
          s.rpc("get_my_profile"),
          s.rpc("get_my_account"),
        ]);
        if (!active) return;

        const user = authRes.data?.user;
        const prof = Array.isArray(profRes.data) ? profRes.data[0] : profRes.data;
        const acc = Array.isArray(accRes.data) ? accRes.data[0] : accRes.data;

        const resolvedPhone = String(prof?.phone || acc?.phone || user?.phone || "").trim();
        const resolvedName = String(
          prof?.full_name ||
            acc?.name ||
            user?.user_metadata?.full_name ||
            "Utilisateur Cyenoo"
        ).trim();
        const resolvedOp = String(
          prof?.payout_operator ||
            user?.user_metadata?.payout_operator ||
            "Mixx by Yas (Togocel)"
        );
        const resolvedCode = String(
          prof?.qr_code || deriveCyenooAccountCode(user?.id, resolvedPhone)
        );

        if (!resolvedPhone) {
          setError("Numéro de compte introuvable. Complétez votre profil Cyenoo.");
          setLoading(false);
          return;
        }

        const payload = buildPersonalCyenooQrPayload({
          userId: user?.id,
          phone: resolvedPhone,
          name: resolvedName,
          operator: resolvedOp,
          accountCode: resolvedCode,
        });

        const url = await QRCode.toDataURL(encodeCyenooQr(payload), {
          width: 300,
          margin: 2,
          color: { dark: "#0b1b36", light: "#ffffff" },
        });
        if (!active) return;

        setFullName(payload.name);
        setPhone(payload.phone);
        setOperator(payload.operator);
        setAccountCode(payload.account_code);
        setQrDataUrl(url);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Impossible d'afficher votre QR code Cyenoo."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function copyIdentity() {
    if (!phone) return;
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title" style={{ marginBottom: 4 }}>
              Mon QR Code Cyenoo
            </h1>
            <p className="sp-muted" style={{ margin: 0, fontSize: 13 }}>
              Faites scanner ce code pour recevoir de l&apos;argent directement, sans escrow.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="sp-page-loading" style={{ minHeight: 280 }}>
            <CyenooLoader size={52} />
          </div>
        ) : error ? (
          <p className="sp-form-error" role="alert">
            {error}
          </p>
        ) : (
          <div className="sp-section-card" style={{ display: "grid", gap: 16, justifyItems: "center", textAlign: "center", padding: "22px 18px" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 12px", borderRadius: 999, background: "rgba(16, 185, 129, 0.12)", color: "#059669", fontSize: 12, fontWeight: 700 }}>
              <ShieldOff size={14} />
              <span>Transfert direct instantané · Sans escrow</span>
            </div>

            <div
              style={{
                background: "#ffffff",
                padding: 14,
                borderRadius: 20,
                boxShadow: "0 12px 28px rgba(11, 27, 54, 0.1)",
                border: "1px solid rgba(15, 23, 42, 0.08)",
              }}
            >
              {qrDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt={`QR Code Cyenoo de ${fullName}`}
                  width={230}
                  height={230}
                  style={{ display: "block", borderRadius: 8 }}
                />
              )}
            </div>

            <div style={{ display: "grid", gap: 4 }}>
              <strong style={{ fontSize: 18, color: "var(--sp-text)" }}>{fullName}</strong>
              <span className="tabular-nums" style={{ fontSize: 14, fontWeight: 700, color: "var(--sp-primary)" }}>
                {phone}
              </span>
              <small className="sp-muted" style={{ fontSize: 12.5 }}>
                Réception : {operator} · ID {accountCode}
              </small>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, width: "100%" }}>
              <button
                type="button"
                className="sp-secondary-button"
                onClick={() => void copyIdentity()}
                style={{ minHeight: 44, fontSize: 13 }}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? "Copié !" : "Copier numéro"}</span>
              </button>

              {qrDataUrl ? (
                <a
                  href={qrDataUrl}
                  download={`cyenoo-qr-${accountCode || "compte"}.png`}
                  className="sp-secondary-button"
                  style={{ minHeight: 44, fontSize: 13, textDecoration: "none" }}
                >
                  <Download size={15} />
                  <span>Enregistrer QR</span>
                </a>
              ) : null}
            </div>

            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              onClick={() => window.dispatchEvent(new Event("cyenoo-open-qr-scanner"))}
              style={{ width: "100%" }}
            >
              <ScanLine size={17} />
              <span>Scanner un QR pour envoyer</span>
            </button>
          </div>
        )}

        <div className="sp-section-card" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px" }}>
          <QrCode size={18} color="var(--sp-primary)" style={{ flexShrink: 0, marginTop: 2 }} />
          <p className="sp-muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
            Votre QR code personnel est créé automatiquement dès l&apos;ouverture de votre compte Cyenoo. L&apos;expéditeur le scanne, saisit le montant et l&apos;argent est envoyé directement sans blocage escrow.
          </p>
        </div>
      </section>
    </AppShell>
  );
}
