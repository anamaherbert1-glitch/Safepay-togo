"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  RotateCcw,
  ScanLine,
  Send,
  X,
} from "lucide-react";
import jsQR from "jsqr";
import { createClient } from "@/lib/supabase/client";
import { CyenooQrPayload, decodeCyenooQr } from "@/lib/qrEscrow";

type Props = {
  open: boolean;
  onClose: () => void;
};

type DirectScanState = {
  transfer_id: string;
  transfer_code: string;
  recipient_phone: string;
  recipient_operator: string;
  montant: number;
  description: string;
  statut: "SCANNE_ATTENTE_BIOMETRIE" | "ENVOYE_DIRECT" | "ANNULE";
  payout_reference?: string | null;
  ussd_message?: string | null;
};

const money = (n: number) => `${Math.round(n || 0).toLocaleString("fr-FR")} FCFA`;

export function QrScannerModal({ open, onClose }: Props) {
  const router = useRouter();
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [myUserId, setMyUserId] = useState("");
  const [myPhone, setMyPhone] = useState("");
  const [walletBalance, setWalletBalance] = useState<number>(0);

  const [directScan, setDirectScan] = useState<DirectScanState | null>(null);
  const [decoded, setDecoded] = useState<CyenooQrPayload | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDesc, setPayDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanningLockRef = useRef(false);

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
      scanningLockRef.current = false;
      setDecoded(null);
      setDirectScan(null);
      setError("");
      setSuccess("");
      setCameraError("");
      return;
    }
    let active = true;
    (async () => {
      try {
        const s = createClient();
        const [authRes, profRes, walRes] = await Promise.all([
          s.auth.getUser(),
          s.rpc("get_my_profile"),
          s.rpc("get_my_wallet"),
        ]);
        if (!active) return;
        if (authRes.data?.user?.id) setMyUserId(authRes.data.user.id);
        const prof = Array.isArray(profRes.data) ? profRes.data[0] : profRes.data;
        if (prof?.phone) setMyPhone(String(prof.phone));
        if (walRes.data) {
          setWalletBalance(Number((walRes.data as { balance?: number }).balance || 0));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, [open, stopCamera]);

  // Live poll once receiver's phone matched and sender biometric confirmation is pending
  useEffect(() => {
    if (!open || !directScan || directScan.statut !== "SCANNE_ATTENTE_BIOMETRIE") return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/qr-transfer/status?id=${encodeURIComponent(directScan.transfer_id)}`
        );
        if (!res.ok || !active) return;
        const json = await res.json();
        const t = json?.transfer;
        if (t && active) {
          if (t.statut === "ENVOYE_DIRECT" || t.statut === "ANNULE") {
            setDirectScan({
              transfer_id: t.id,
              transfer_code: t.transfer_code,
              recipient_phone: t.recipient_phone,
              recipient_operator: t.recipient_operator,
              montant: Number(t.montant),
              description: t.description,
              statut: t.statut,
              payout_reference: t.payout_reference,
              ussd_message: t.ussd_message,
            });
            if (t.statut === "ENVOYE_DIRECT") {
              window.dispatchEvent(new Event("cyenoo-store-updated"));
            }
          }
        }
      } catch {}
    };
    const timer = window.setInterval(() => void poll(), 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, directScan]);

  const handleDecodedRaw = useCallback(
    async (raw: string) => {
      if (scanningLockRef.current) return false;
      const parsed = decodeCyenooQr(raw);
      if (!parsed) {
        setError("Code QR non reconnu comme un QR Cyenoo valide.");
        return false;
      }

      scanningLockRef.current = true;
      stopCamera();
      setError("");

      if (parsed.type === "cyenoo_direct_qr") {
        setBusy(true);
        try {
          const s = createClient();
          const [authRes, profRes] = await Promise.all([s.auth.getUser(), s.rpc("get_my_profile")]);
          const prof = Array.isArray(profRes.data) ? profRes.data[0] : profRes.data;
          const uid = authRes.data?.user?.id || myUserId;
          const phone = String(prof?.phone || myPhone || "");

          const res = await fetch("/api/qr-transfer/scan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              transfer_id: parsed.transfer_id,
              transfer_code: parsed.transfer_code,
              sig: parsed.sig,
              receiver_user_id: uid,
              receiver_phone: phone,
            }),
          });
          const json = await res.json();
          if (!res.ok || !json?.success) {
            setError(json?.error || "Échec : le numéro de ce code QR ne correspond pas au vôtre.");
            scanningLockRef.current = false;
            return true;
          }
          const t = json.transfer;
          setDirectScan({
            transfer_id: t.id,
            transfer_code: t.transfer_code,
            recipient_phone: t.recipient_phone,
            recipient_operator: t.recipient_operator,
            montant: Number(t.montant),
            description: t.description,
            statut: t.statut,
            payout_reference: t.payout_reference,
            ussd_message: t.ussd_message,
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : "Échec de vérification du code QR.");
          scanningLockRef.current = false;
        } finally {
          setBusy(false);
        }
        return true;
      }

      setDecoded(parsed);
      if (parsed.type === "cyenoo_pay") {
        setPayAmount(parsed.amount ? String(parsed.amount) : "");
        setPayDesc(parsed.description || "Paiement Cyenoo QR");
      }
      return true;
    },
    [myPhone, myUserId, stopCamera]
  );

  const startCamera = useCallback(async () => {
    setCameraError("");
    setError("");
    scanningLockRef.current = false;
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
            if (code?.data) {
              void handleDecodedRaw(code.data);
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
    if (open && !decoded && !directScan && !error) {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, decoded, directScan, error, startCamera, stopCamera]);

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
      setError(err instanceof Error ? err.message : "Impossible d'exécuter le paiement.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="sp-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Scanner un code QR"
      onClick={onClose}
    >
      <div className="sp-sheet sp-qr-popup" onClick={(e) => e.stopPropagation()}>
        <div className="sp-sheet-handle" aria-hidden="true" />
        <div className="sp-section-head" style={{ marginBottom: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ScanLine size={19} strokeWidth={2.4} color="var(--sp-primary)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Scanner QR</h3>
          </div>
          <button
            type="button"
            className="sp-secondary-button"
            style={{ minHeight: 36, width: 36, padding: 0 }}
            onClick={onClose}
            aria-label="Fermer le scanner"
          >
            <X size={16} />
          </button>
        </div>

        {!decoded && !directScan && !error && (
          <div style={{ display: "grid", gap: 10 }}>
            <div className="sp-qr-camera-box">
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
                <div style={{ textAlign: "center", padding: 20, display: "grid", gap: 10, justifyItems: "center" }}>
                  <Camera size={34} strokeWidth={1.8} style={{ opacity: 0.8 }} />
                  <p style={{ margin: 0, fontSize: 12.5, color: "rgba(255,255,255,0.85)", maxWidth: 240 }}>
                    {cameraError || (busy ? "Vérification du code…" : "Activation de la caméra…")}
                  </p>
                  {cameraError && (
                    <button
                      type="button"
                      className="safepay-primary"
                      style={{ width: "auto", padding: "0 16px", minHeight: 40, fontSize: 13 }}
                      onClick={() => void startCamera()}
                    >
                      <RotateCcw size={14} />
                      <span>Réessayer caméra</span>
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
            <p className="sp-muted" style={{ textAlign: "center", fontSize: 12 }}>
              Placez le code QR dans le cadre. Aucune importation d&apos;image autorisée.
            </p>
          </div>
        )}

        {error && !decoded && !directScan && (
          <div style={{ display: "grid", gap: 12 }}>
            <div className="sp-form-error" role="alert" style={{ margin: 0, display: "flex", gap: 8, alignItems: "flex-start" }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              onClick={() => {
                setError("");
                void startCamera();
              }}
            >
              <RotateCcw size={16} />
              <span>Rescanner</span>
            </button>
          </div>
        )}

        {directScan && (
          <div style={{ display: "grid", gap: 12 }}>
            <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>Votre numéro Cyenoo</span>
                <strong className="tabular-nums">{directScan.recipient_phone}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>Réception directe sur</span>
                <strong>{directScan.recipient_operator}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span>Montant</span>
                <strong className="tabular-nums">{money(directScan.montant)}</strong>
              </div>
            </div>

            {directScan.statut === "SCANNE_ATTENTE_BIOMETRIE" && (
              <div className="sp-section-card sp-card-blue-soft" style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 10 }}>
                <Clock size={20} color="var(--sp-primary)" style={{ flexShrink: 0 }} />
                <div style={{ fontSize: 13 }}>
                  <strong style={{ display: "block" }}>Numéro vérifié !</strong>
                  <span className="sp-muted">
                    En attente de confirmation biométrique chez l&apos;expéditeur…
                  </span>
                </div>
              </div>
            )}

            {directScan.statut === "ENVOYE_DIRECT" && (
              <div style={{ display: "grid", gap: 8 }}>
                <p className="sp-success-note" role="status">
                  <CheckCircle2 size={17} />
                  <span>
                    {directScan.ussd_message ||
                      `Vous avez reçu ${money(directScan.montant)} directement sur ${directScan.recipient_operator} !`}
                  </span>
                </p>
                {directScan.payout_reference && (
                  <small className="sp-muted">Réf USSD : {directScan.payout_reference}</small>
                )}
                <button type="button" className="safepay-primary cyenoo-primary" onClick={onClose}>
                  Terminer
                </button>
              </div>
            )}

            {directScan.statut === "ANNULE" && (
              <div style={{ display: "grid", gap: 10 }}>
                <p className="sp-form-error" style={{ margin: 0 }}>
                  Transfert annulé par l&apos;expéditeur.
                </p>
                <button type="button" className="sp-secondary-button" onClick={onClose}>
                  Fermer
                </button>
              </div>
            )}
          </div>
        )}

        {decoded && decoded.type === "cyenoo_pay" && (
          <div style={{ display: "grid", gap: 10 }}>
            <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>Destinataire</span>
                <strong>{decoded.seller_name || decoded.seller_phone}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span>Votre solde disponible</span>
                <strong>{money(walletBalance)}</strong>
              </div>
            </div>
            <div className="sp-form" style={{ gap: 10 }}>
              <label>
                Objet
                <input value={payDesc} onChange={(e) => setPayDesc(e.target.value)} required />
              </label>
              <label>
                Montant (FCFA)
                <input
                  className="tabular-nums"
                  inputMode="numeric"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value.replace(/[^\d]/g, ""))}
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
                <span>{busy ? "Envoi…" : "Commander"}</span>
              </button>
            </div>
          </div>
        )}

        {decoded && decoded.type === "cyenoo_order" && (
          <div style={{ display: "grid", gap: 12 }}>
            <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>Commande</span>
                <strong>{decoded.commande_id}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span>Montant</span>
                <strong>{money(decoded.amount)}</strong>
              </div>
            </div>
            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              onClick={() => {
                onClose();
                router.push(`/transactions/${decoded.tx_id}`);
              }}
            >
              <CheckCircle2 size={16} />
              <span>Ouvrir la commande</span>
            </button>
          </div>
        )}

        {success && (
          <p className="sp-success-note" role="status">
            <CheckCircle2 size={15} />
            <span>{success}</span>
          </p>
        )}
      </div>
    </div>
  );
}
