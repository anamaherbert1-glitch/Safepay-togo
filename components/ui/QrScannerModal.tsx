"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, RotateCcw, ScanLine, Send, X } from "lucide-react";
import jsQR from "jsqr";
import { createClient } from "@/lib/supabase/client";
import { CyenooQrPayload, decodeCyenooQr } from "@/lib/qrEscrow";

type Props = {
  open: boolean;
  onClose: () => void;
};

const money = (n: number) => `${Math.round(n || 0).toLocaleString("fr-FR")} FCFA`;

export function QrScannerModal({ open, onClose }: Props) {
  const router = useRouter();
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [decoded, setDecoded] = useState<CyenooQrPayload | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDesc, setPayDesc] = useState("");
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setDecoded(null);
      setError("");
      setSuccess("");
      setCameraError("");
      return;
    }
    let active = true;
    (async () => {
      try {
        const s = createClient();
        const { data } = await s.rpc("get_my_wallet");
        if (active && data) {
          setWalletBalance(Number((data as { balance?: number }).balance || 0));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, [open, stopCamera]);

  const handleDecodedRaw = useCallback(
    (raw: string) => {
      const parsed = decodeCyenooQr(raw);
      if (!parsed) {
        setError("Code QR non reconnu comme un QR Cyenoo valide.");
        return false;
      }
      stopCamera();
      setError("");
      setDecoded(parsed);
      if (parsed.type === "cyenoo_pay") {
        setPayAmount(parsed.amount ? String(parsed.amount) : "");
        setPayDesc(parsed.description || "Paiement Cyenoo QR");
      }
      return true;
    },
    [stopCamera]
  );

  const startCamera = useCallback(async () => {
    setCameraError("");
    setError("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Caméra indisponible sur cet appareil ou ce navigateur.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data && handleDecodedRaw(code.data)) {
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setCameraError("Accès à la caméra refusé. Autorisez la caméra pour scanner.");
      setCameraActive(false);
    }
  }, [handleDecodedRaw]);

  useEffect(() => {
    if (open && !decoded) {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, decoded, startCamera, stopCamera]);

  async function executeQuickPay() {
    if (!decoded || decoded.type !== "cyenoo_pay") return;
    setError("");
    const n = Math.round(Number(payAmount));
    if (!Number.isFinite(n) || n <= 0) {
      setError("Entrez un montant valide.");
      return;
    }
    if (walletBalance < n) {
      setError(`Solde insuffisant (${money(walletBalance)}). Veuillez recharger votre portefeuille.`);
      return;
    }
    setBusy(true);
    try {
      const s = createClient();
      const { data: txId, error: rpcErr } = await s.rpc("create_cyenoo_transaction", {
        p_recipient_phone: decoded.seller_phone,
        p_corridor_country: "TG",
        p_recipient_operator: decoded.seller_operator,
        p_payment_source: "wallet",
        p_description: payDesc.trim() || "Paiement QR Cyenoo",
        p_amount: n,
      });
      if (rpcErr) throw rpcErr;
      setSuccess("Fonds bloqués en escrow avec succès !");
      setTimeout(() => {
        onClose();
        router.push(`/transactions/${txId}`);
      }, 600);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'exécuter le paiement escrow.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="sp-scanner-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Scanner un code QR"
    >
      <header className="sp-scanner-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ScanLine size={20} strokeWidth={2.4} />
          <strong>Scanner QR</strong>
        </div>
        <button
          type="button"
          className="sp-scanner-close"
          onClick={onClose}
          aria-label="Fermer le scanner"
        >
          <X size={20} strokeWidth={2.4} />
        </button>
      </header>

      {!decoded ? (
        <div className="sp-scanner-stage">
          <div className="sp-qr-camera-box sp-qr-camera-full">
            <video
              ref={videoRef}
              muted
              playsInline
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: cameraActive ? "block" : "none",
              }}
            />
            <canvas ref={canvasRef} style={{ display: "none" }} />
            {!cameraActive && (
              <div style={{ textAlign: "center", padding: 24, display: "grid", gap: 12, justifyItems: "center" }}>
                <Camera size={40} strokeWidth={1.8} style={{ opacity: 0.8 }} />
                <p style={{ margin: 0, fontSize: 13.5, color: "rgba(255,255,255,0.85)", maxWidth: 260 }}>
                  {cameraError || "Activation de la caméra…"}
                </p>
                {cameraError && (
                  <button
                    type="button"
                    className="safepay-primary"
                    style={{ width: "auto", padding: "0 18px", minHeight: 42 }}
                    onClick={() => void startCamera()}
                  >
                    <RotateCcw size={15} />
                    <span>Réessayer la caméra</span>
                  </button>
                )}
              </div>
            )}
            {cameraActive && (
              <div className="sp-qr-frame" aria-hidden="true">
                <span className="sp-qr-laser" />
              </div>
            )}
          </div>
          <p className="sp-scanner-hint">
            Placez le code QR Cyenoo dans le cadre pour scanner automatiquement.
          </p>
        </div>
      ) : (
        <div className="sp-scanner-result">
          {decoded.type === "cyenoo_pay" && (
            <div style={{ display: "grid", gap: 12 }}>
              <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span>Vendeur / Destinataire</span>
                  <strong>{decoded.seller_name || decoded.seller_phone}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span>Mobile Money</span>
                  <strong>
                    {decoded.seller_operator} · {decoded.seller_phone}
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span>Votre solde disponible</span>
                  <strong>{money(walletBalance)}</strong>
                </div>
              </div>

              <div className="sp-form" style={{ gap: 10 }}>
                <label>
                  Objet de la commande
                  <input value={payDesc} onChange={(e) => setPayDesc(e.target.value)} required />
                </label>
                <label>
                  Montant à bloquer (FCFA)
                  <input
                    className="tabular-nums"
                    inputMode="numeric"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value.replace(/[^\d]/g, ""))}
                    placeholder="Ex. 10000"
                    required
                  />
                </label>
              </div>

              <div className="sp-sheet-actions">
                <button
                  type="button"
                  className="sp-secondary-button"
                  onClick={() => {
                    setDecoded(null);
                    setError("");
                  }}
                >
                  <RotateCcw size={15} />
                  <span>Rescanner</span>
                </button>
                <button
                  type="button"
                  className="safepay-primary cyenoo-primary"
                  disabled={busy}
                  onClick={() => void executeQuickPay()}
                >
                  <Send size={15} />
                  <span>{busy ? "Blocage…" : "Commander"}</span>
                </button>
              </div>
            </div>
          )}

          {decoded.type === "cyenoo_order" && (
            <div style={{ display: "grid", gap: 12 }}>
              <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span>Commande</span>
                  <strong>{decoded.commande_id}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span>Objet</span>
                  <strong>{decoded.description}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                  <span>Montant bloqué</span>
                  <strong>{money(decoded.amount)}</strong>
                </div>
              </div>
              <div className="sp-sheet-actions">
                <button
                  type="button"
                  className="sp-secondary-button"
                  onClick={() => {
                    setDecoded(null);
                    setError("");
                  }}
                >
                  <RotateCcw size={15} />
                  <span>Rescanner</span>
                </button>
                <button
                  type="button"
                  className="safepay-primary cyenoo-primary"
                  onClick={() => {
                    onClose();
                    router.push(`/transactions/${decoded.tx_id}`);
                  }}
                >
                  <CheckCircle2 size={16} />
                  <span>Ouvrir</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="sp-form-error" style={{ margin: "0 16px 16px" }} role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="sp-success-note" style={{ margin: "0 16px 16px" }} role="status">
          <CheckCircle2 size={15} />
          <span>{success}</span>
        </p>
      )}
    </div>
  );
}
