"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  QrCode,
  RotateCcw,
  ScanLine,
  Send,
  ShieldOff,
  X,
} from "lucide-react";
import jsQR from "jsqr";
import { createClient } from "@/lib/supabase/client";
import { CyenooQrPayload, decodeCyenooQr, normalizeCyenooOperator } from "@/lib/qrEscrow";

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

type ScannedRecipient = {
  accountCode?: string;
  phone: string;
  name: string;
  operator: "Flooz (Moov)" | "Mixx by Yas (Togocel)";
  presetAmount?: number;
  presetDescription?: string;
};

type SentReceipt = {
  amount: number;
  recipientName: string;
  recipientPhone: string;
  recipientOperator: string;
  payoutReference: string;
  transferCode: string;
};

const money = (n: number) => `${Math.round(n || 0).toLocaleString("fr-FR")} FCFA`;

function normalizePhoneCompare(raw: string): string {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (digits.startsWith("228") && digits.length >= 11) return digits;
  if (digits.length === 8) return `228${digits}`;
  return digits;
}

export function QrScannerModal({ open, onClose }: Props) {
  const router = useRouter();
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [myUserId, setMyUserId] = useState("");
  const [myPhone, setMyPhone] = useState("");
  const [myName, setMyName] = useState("");
  const [walletBalance, setWalletBalance] = useState<number>(0);

  const [directScan, setDirectScan] = useState<DirectScanState | null>(null);
  const [recipient, setRecipient] = useState<ScannedRecipient | null>(null);
  const [orderQr, setOrderQr] = useState<Extract<CyenooQrPayload, { type: "cyenoo_order" }> | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDesc, setPayDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentReceipt, setSentReceipt] = useState<SentReceipt | null>(null);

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

  const resetModalState = useCallback(() => {
    scanningLockRef.current = false;
    setRecipient(null);
    setOrderQr(null);
    setDirectScan(null);
    setSentReceipt(null);
    setPayAmount("");
    setPayDesc("");
    setError("");
    setCameraError("");
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      resetModalState();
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
        if (prof?.full_name) setMyName(String(prof.full_name));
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
  }, [open, stopCamera, resetModalState]);

  // Live poll only for legacy cyenoo_direct_qr transfers if scanned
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
        if (t && active && (t.statut === "ENVOYE_DIRECT" || t.statut === "ANNULE")) {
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

      if (parsed.type === "cyenoo_user_qr" || parsed.type === "cyenoo_pay") {
        const targetPhone = parsed.type === "cyenoo_user_qr" ? parsed.phone : parsed.seller_phone;
        const targetName =
          parsed.type === "cyenoo_user_qr"
            ? parsed.name
            : parsed.seller_name || parsed.seller_phone;
        const targetOp =
          parsed.type === "cyenoo_user_qr" ? parsed.operator : parsed.seller_operator;
        const presetAmt = parsed.type === "cyenoo_pay" ? parsed.amount : undefined;
        const presetDesc = parsed.type === "cyenoo_pay" ? parsed.description : undefined;

        if (
          myPhone &&
          normalizePhoneCompare(targetPhone) === normalizePhoneCompare(myPhone)
        ) {
          setError("Vous ne pouvez pas envoyer de l'argent vers votre propre QR code.");
          scanningLockRef.current = false;
          return true;
        }

        setRecipient({
          accountCode: parsed.type === "cyenoo_user_qr" ? parsed.account_code : undefined,
          phone: targetPhone,
          name: targetName,
          operator: normalizeCyenooOperator(targetOp),
          presetAmount: presetAmt,
          presetDescription: presetDesc,
        });
        setPayAmount(presetAmt ? String(presetAmt) : "");
        setPayDesc(presetDesc || "");
        return true;
      }

      if (parsed.type === "cyenoo_order") {
        setOrderQr(parsed);
        return true;
      }

      // Legacy cyenoo_direct_qr flow fallback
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
          setError(json?.error || "Échec de vérification de ce code QR.");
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
      setCameraError("Accès à la caméra refusé ou indisponible.");
      setCameraActive(false);
    }
  }, [handleDecodedRaw]);

  useEffect(() => {
    if (open && !recipient && !orderQr && !directScan && !sentReceipt && !error) {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, recipient, orderQr, directScan, sentReceipt, error, startCamera, stopCamera]);

  async function executeDirectSend() {
    if (!recipient || busy) return;
    setError("");
    const n = Math.round(Number(payAmount));
    if (!Number.isFinite(n) || n <= 0) {
      setError("Entrez un montant valide à envoyer.");
      return;
    }
    if (walletBalance < n) {
      setError(
        `Solde insuffisant (${money(walletBalance)} disponibles). Veuillez recharger votre portefeuille.`
      );
      return;
    }

    setBusy(true);
    try {
      const s = createClient();
      const [sessionRes, authRes, profRes] = await Promise.all([
        s.auth.getSession(),
        s.auth.getUser(),
        s.rpc("get_my_profile"),
      ]);
      const prof = Array.isArray(profRes.data) ? profRes.data[0] : profRes.data;
      const uid = authRes.data?.user?.id || myUserId;
      const senderPhone = String(prof?.phone || myPhone || "");
      const senderName = String(prof?.full_name || myName || "Expéditeur Cyenoo");
      const accessToken = sessionRes.data?.session?.access_token || "";
      const isSupabase = Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      );

      const headers: HeadersInit = { "Content-Type": "application/json" };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch("/api/qr-transfer/send", {
        method: "POST",
        headers,
        body: JSON.stringify({
          sender_user_id: uid,
          sender_phone: senderPhone,
          sender_name: senderName,
          recipient_phone: recipient.phone,
          recipient_name: recipient.name,
          recipient_operator: recipient.operator,
          montant: n,
          description: payDesc.trim() || "Envoi direct QR",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Impossible d'effectuer l'envoi direct.");
      }

      // In preview/stub mode (non-Supabase), finalize debit directly in local store (no escrow)
      if (!isSupabase) {
        const { error: rpcErr } = await s.rpc("confirm_direct_qr_transfer", {
          p_transfer_id: json.transfer_id,
          p_transfer_code: json.transfer_code,
          p_recipient_phone: recipient.phone,
          p_recipient_operator: recipient.operator,
          p_montant: n,
          p_description: payDesc.trim() || "Envoi direct QR",
          p_payout_reference: json.payout_reference,
        });
        if (rpcErr) throw rpcErr;
      }

      setWalletBalance((prev) => Math.max(0, prev - n));
      window.dispatchEvent(new Event("cyenoo-store-updated"));
      setSentReceipt({
        amount: n,
        recipientName: recipient.name,
        recipientPhone: recipient.phone,
        recipientOperator: recipient.operator,
        payoutReference: String(json.payout_reference || ""),
        transferCode: String(json.transfer_code || ""),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'envoyer l'argent.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  const isScanningScreen = !recipient && !orderQr && !directScan && !sentReceipt && !error;
  const numericAmount = Math.round(Number(payAmount || 0));
  const insufficientBalance = numericAmount > 0 && walletBalance < numericAmount;

  return (
    <div
      className="sp-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Scanner un code QR pour envoyer"
      onClick={onClose}
    >
      <div className="sp-sheet sp-qr-popup" onClick={(e) => e.stopPropagation()}>
        <div className="sp-sheet-handle" aria-hidden="true" />
        <div className="sp-section-head" style={{ marginBottom: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ScanLine size={19} strokeWidth={2.4} color="var(--sp-primary)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
              {sentReceipt
                ? "Envoi effectué"
                : recipient
                  ? "Envoyer sans escrow"
                  : "Scanner pour envoyer"}
            </h3>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="sp-secondary-button"
              style={{ minHeight: 36, width: "auto", padding: "0 10px", fontSize: 12 }}
              onClick={() => {
                onClose();
                router.push("/receive");
              }}
            >
              <QrCode size={14} />
              <span>Mon QR</span>
            </button>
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
        </div>

        {isScanningScreen && (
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
                  <p style={{ margin: 0, fontSize: 12.5, color: "rgba(255,255,255,0.85)", maxWidth: 250 }}>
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
              Scannez par caméra le QR code Cyenoo de la personne à proximité puis saisissez le montant à envoyer directement (sans escrow).
            </p>
          </div>
        )}

        {error && !recipient && !directScan && !sentReceipt && (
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

        {recipient && !sentReceipt && (
          <div style={{ display: "grid", gap: 12 }}>
            <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                <span>Destinataire</span>
                <strong>{recipient.name}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span>Compte / Opérateur</span>
                <strong className="tabular-nums">
                  {recipient.phone} · {recipient.operator === "Flooz (Moov)" ? "Flooz" : "Mixx by Yas"}
                </strong>
              </div>
              {recipient.accountCode && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span>ID QR Cyenoo</span>
                  <strong>{recipient.accountCode}</strong>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, paddingTop: 4, borderTop: "1px dashed rgba(255,255,255,0.22)" }}>
                <span>Votre solde disponible</span>
                <strong className="tabular-nums">{money(walletBalance)}</strong>
              </div>
            </div>

            <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "6px 10px", borderRadius: 10, background: "rgba(16, 185, 129, 0.12)", color: "#059669", fontSize: 12, fontWeight: 700 }}>
              <ShieldOff size={14} />
              <span>Transfert direct immédiat · Sans système escrow (0 FCFA de frais)</span>
            </div>

            <div className="sp-form" style={{ gap: 10 }}>
              <label>
                Montant à envoyer (FCFA)
                <input
                  className="tabular-nums"
                  style={{ fontSize: 20, fontWeight: 800 }}
                  inputMode="numeric"
                  placeholder="Ex. 5000"
                  value={payAmount}
                  onChange={(e) => {
                    setPayAmount(e.target.value.replace(/[^\d]/g, ""));
                    setError("");
                  }}
                  autoFocus
                  required
                />
              </label>
              <label>
                Motif (optionnel)
                <input
                  value={payDesc}
                  placeholder="Ex. Paiement boutique, transfert ami…"
                  onChange={(e) => setPayDesc(e.target.value)}
                />
              </label>
            </div>

            {insufficientBalance && (
              <div className="sp-form-error" role="alert" style={{ margin: 0, display: "grid", gap: 8 }}>
                <span>Solde insuffisant ({money(walletBalance)} disponibles).</span>
                <button
                  type="button"
                  className="safepay-primary"
                  style={{ minHeight: 38, fontSize: 12.5 }}
                  onClick={() => {
                    onClose();
                    router.push("/wallet/deposit");
                  }}
                >
                  Recharger mon portefeuille
                </button>
              </div>
            )}

            {error && !insufficientBalance && (
              <p className="sp-form-error" style={{ margin: 0 }} role="alert">
                {error}
              </p>
            )}

            <div className="sp-sheet-actions">
              <button
                type="button"
                className="sp-secondary-button"
                onClick={() => {
                  resetModalState();
                  void startCamera();
                }}
              >
                <RotateCcw size={15} />
                <span>Rescanner</span>
              </button>
              <button
                type="button"
                className="safepay-primary cyenoo-primary"
                disabled={busy || numericAmount <= 0 || insufficientBalance}
                onClick={() => void executeDirectSend()}
              >
                <Send size={15} />
                <span>
                  {busy
                    ? "Envoi…"
                    : numericAmount > 0
                      ? `Envoyer ${money(numericAmount)}`
                      : "Envoyer"}
                </span>
              </button>
            </div>
          </div>
        )}

        {sentReceipt && (
          <div style={{ display: "grid", gap: 12 }}>
            <div className="sp-success-note" role="status" style={{ alignItems: "flex-start" }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>{money(sentReceipt.amount)}</strong> envoyés directement à{" "}
                <strong>{sentReceipt.recipientName}</strong> ({sentReceipt.recipientPhone}) sans blocage escrow.
              </span>
            </div>
            <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span>Opérateur</span>
                <strong>{sentReceipt.recipientOperator}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span>Référence</span>
                <strong className="tabular-nums">{sentReceipt.payoutReference}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span>Mode</span>
                <strong>Direct QR · Sans escrow</strong>
              </div>
            </div>
            <div className="sp-sheet-actions">
              <button
                type="button"
                className="sp-secondary-button"
                onClick={() => {
                  resetModalState();
                  void startCamera();
                }}
              >
                <RotateCcw size={15} />
                <span>Nouvel envoi</span>
              </button>
              <button type="button" className="safepay-primary cyenoo-primary" onClick={onClose}>
                Terminer
              </button>
            </div>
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
                    En attente de confirmation chez l&apos;expéditeur…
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

        {orderQr && (
          <div style={{ display: "grid", gap: 12 }}>
            <div className="sp-sheet-amount" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>Commande</span>
                <strong>{orderQr.commande_id}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span>Montant</span>
                <strong>{money(orderQr.amount)}</strong>
              </div>
            </div>
            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              onClick={() => {
                onClose();
                router.push(`/transactions/${orderQr.tx_id}`);
              }}
            >
              <CheckCircle2 size={16} />
              <span>Ouvrir la commande</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
