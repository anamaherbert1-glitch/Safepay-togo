"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Delete, Fingerprint } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type SetupPhase = "create_pin" | "confirm_pin" | "biometric";

export function CyenooLockScreen({
  mode = "unlock",
  userName = "",
  onUnlocked,
  onSetupComplete,
  onBack,
  onFallbackSignOut,
}: {
  mode?: "unlock" | "setup";
  userName?: string;
  onUnlocked?: () => void;
  onSetupComplete?: (pin: string) => Promise<void> | void;
  onBack?: () => void;
  onFallbackSignOut?: () => void;
}) {
  const [phase, setPhase] = useState<SetupPhase>("create_pin");
  const [firstPin, setFirstPin] = useState("");
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [error, setError] = useState("");
  const [bioDone, setBioDone] = useState(false);

  const firstName = userName.trim().split(/\s+/)[0] || "";

  const triggerShake = useCallback((msg: string) => {
    setError(msg);
    setShake(true);
    window.setTimeout(() => setShake(false), 380);
  }, []);

  const verifyPinUnlock = useCallback(
    async (entered: string) => {
      setBusy(true);
      setError("");
      try {
        const s = createClient();
        const { data, error: pinErr } = await s.rpc("verify_my_pin", { p_pin: entered });
        if (pinErr) throw pinErr;
        if (!data) {
          setDigits("");
          triggerShake("Code PIN incorrect. Réessayez.");
          return;
        }
        try {
          sessionStorage.setItem("cyenoo-biometric-unlocked", "1");
          sessionStorage.setItem("safepay-biometric-unlocked", "1");
        } catch {}
        onUnlocked?.();
      } catch (err) {
        setDigits("");
        triggerShake(err instanceof Error ? err.message : "Vérification impossible.");
      } finally {
        setBusy(false);
      }
    },
    [onUnlocked, triggerShake]
  );

  const runBiometricUnlock = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const s = createClient();
      const auth = s.auth as any;
      if (typeof auth.signInWithPasskey === "function") {
        const { error: passkeyError } = await auth.signInWithPasskey();
        if (passkeyError) throw passkeyError;
      }
      try {
        sessionStorage.setItem("cyenoo-biometric-unlocked", "1");
        sessionStorage.setItem("safepay-biometric-unlocked", "1");
      } catch {}
      onUnlocked?.();
    } catch (err) {
      triggerShake(
        err instanceof Error ? err.message : "Authentification biométrique annulée."
      );
    } finally {
      setBusy(false);
    }
  }, [busy, onUnlocked, triggerShake]);

  const runBiometricEnroll = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const s = createClient();
      const auth = s.auth as any;
      if (typeof auth.registerPasskey === "function") {
        const { error: regErr } = await auth.registerPasskey();
        if (regErr) throw regErr;
      }
      const { error: pinErr } = await s.rpc("set_my_pin", { p_pin: firstPin });
      if (pinErr) throw pinErr;
      const { error: bioErr } = await s.rpc("set_my_biometric", { p_enabled: true });
      if (bioErr) throw bioErr;

      setBioDone(true);
      try {
        sessionStorage.setItem("cyenoo-biometric-unlocked", "1");
        sessionStorage.setItem("safepay-biometric-unlocked", "1");
      } catch {}
      await onSetupComplete?.(firstPin);
    } catch (err) {
      triggerShake(
        err instanceof Error
          ? err.message
          : "Impossible d'activer la biométrie sur cet appareil."
      );
    } finally {
      setBusy(false);
    }
  }, [busy, firstPin, onSetupComplete, triggerShake]);

  const handleDigit = useCallback(
    (d: string) => {
      if (busy || (mode === "setup" && phase === "biometric")) return;
      if (digits.length >= 6) return;
      setError("");
      const next = `${digits}${d}`;
      setDigits(next);

      if (next.length === 6) {
        if (mode === "unlock") {
          void verifyPinUnlock(next);
        } else if (phase === "create_pin") {
          window.setTimeout(() => {
            setFirstPin(next);
            setDigits("");
            setPhase("confirm_pin");
          }, 120);
        } else if (phase === "confirm_pin") {
          if (next !== firstPin) {
            window.setTimeout(() => {
              setDigits("");
              triggerShake("Les deux codes PIN ne correspondent pas.");
            }, 100);
          } else {
            window.setTimeout(() => {
              setDigits("");
              setPhase("biometric");
            }, 120);
          }
        }
      }
    },
    [busy, digits, firstPin, mode, phase, triggerShake, verifyPinUnlock]
  );

  const handleBackspace = useCallback(() => {
    if (busy || (mode === "setup" && phase === "biometric")) return;
    setError("");
    setDigits((prev) => prev.slice(0, -1));
  }, [busy, mode, phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        handleBackspace();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleBackspace, handleDigit]);

  const setupHint =
    phase === "create_pin"
      ? "Créez votre code PIN à 6 chiffres"
      : phase === "confirm_pin"
        ? "Confirmez votre code PIN à 6 chiffres"
        : "Activez la biométrie pour sécuriser votre compte";

  const keypadRows = [
    ["1", "2", "3"],
    ["4", "5", "6"],
    ["7", "8", "9"],
    ["", "0", "back"],
  ];

  return (
    <div className="cy-lock-screen" role="dialog" aria-modal="true" aria-label="Sécurité Cyenoo">
      <div className="cy-lock-backdrop">
        <svg viewBox="0 0 430 180" className="cy-lock-arcs" aria-hidden="true">
          <path
            d="M110 -15 C115 48 135 84 185 112"
            fill="none"
            stroke="rgba(56, 189, 248, 0.38)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M225 46 C275 80 345 92 440 72"
            fill="none"
            stroke="rgba(14, 165, 233, 0.48)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <circle cx="80" cy="48" r="54" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="18" />
          <circle cx="345" cy="24" r="68" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="22" />
        </svg>

        {onBack && (
          <button
            type="button"
            className="cy-lock-back"
            onClick={() => {
              if (mode === "setup" && phase === "confirm_pin") {
                setDigits("");
                setFirstPin("");
                setPhase("create_pin");
              } else if (mode === "setup" && phase === "biometric") {
                setDigits("");
                setPhase("confirm_pin");
              } else {
                onBack();
              }
            }}
            aria-label="Retour"
          >
            <ArrowLeft size={20} strokeWidth={2.4} />
          </button>
        )}

        <strong className="cy-lock-top-title">Cyenoo</strong>
      </div>

      <section className="cy-lock-sheet">
        <div className="cy-lock-greeting">
          <h1>{firstName ? `Bonjour ${firstName}` : "Bonjour"}</h1>
          <p className="cy-lock-welcome">Bienvenue</p>
          {mode === "setup" && <span className="cy-lock-subhint">{setupHint}</span>}
        </div>

        {!(mode === "setup" && phase === "biometric") ? (
          <>
            <div
              className={`cy-pin-dots${shake ? " shake" : ""}`}
              aria-label={`${digits.length} chiffres saisis sur 6`}
            >
              {Array.from({ length: 6 }).map((_, idx) => (
                <span key={idx} className={`cy-pin-dot${idx < digits.length ? " filled" : ""}`} />
              ))}
            </div>

            {error && (
              <p className="cy-lock-error" role="alert">
                {error}
              </p>
            )}

            <div className="cy-keypad" role="group" aria-label="Clavier numérique">
              {keypadRows.flat().map((key, idx) => {
                if (key === "") {
                  return <span key={`empty-${idx}`} className="cy-keypad-spacer" />;
                }
                if (key === "back") {
                  return (
                    <button
                      key="back"
                      type="button"
                      className="cy-keypad-btn cy-keypad-back"
                      onClick={handleBackspace}
                      disabled={busy || digits.length === 0}
                      aria-label="Effacer"
                    >
                      <Delete size={24} strokeWidth={2} />
                    </button>
                  );
                }
                return (
                  <button
                    key={key}
                    type="button"
                    className="cy-keypad-btn tabular-nums"
                    onClick={() => handleDigit(key)}
                    disabled={busy}
                  >
                    {key}
                  </button>
                );
              })}
            </div>

            {mode === "unlock" && (
              <div className="cy-lock-bio-footer">
                <button
                  type="button"
                  className="cy-bio-fab"
                  onClick={() => void runBiometricUnlock()}
                  disabled={busy}
                  aria-label="Déverrouiller avec la biométrie"
                  title="Déverrouiller avec la biométrie"
                >
                  <Fingerprint size={30} strokeWidth={1.9} />
                </button>
                {onFallbackSignOut && (
                  <button type="button" className="cy-lock-switch" onClick={onFallbackSignOut}>
                    Changer de compte
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="cy-bio-enroll">
            <div className="cy-bio-ring">
              <button
                type="button"
                className={`cy-bio-fab large${bioDone ? " done" : ""}`}
                onClick={() => void runBiometricEnroll()}
                disabled={busy || bioDone}
                aria-label="Activer la biométrie"
              >
                {bioDone ? (
                  <CheckCircle2 size={38} strokeWidth={2.2} />
                ) : (
                  <Fingerprint size={38} strokeWidth={1.9} />
                )}
              </button>
            </div>

            <p className="sp-muted" style={{ textAlign: "center", maxWidth: 280 }}>
              {bioDone
                ? "Biométrie et code PIN enregistrés."
                : "Touchez l'icône ci-dessus pour enregistrer votre empreinte ou Face ID."}
            </p>

            {error && (
              <p className="cy-lock-error" role="alert">
                {error}
              </p>
            )}

            <button
              type="button"
              className="safepay-primary cyenoo-primary"
              style={{ width: "100%", maxWidth: 290 }}
              onClick={() => void runBiometricEnroll()}
              disabled={busy || bioDone}
            >
              <Fingerprint size={18} strokeWidth={2.2} />
              <span>{busy ? "Activation…" : "Activer la biométrie et entrer"}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
