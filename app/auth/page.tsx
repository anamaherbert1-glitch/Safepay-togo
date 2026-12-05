"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SAFE_PAY_COUNTRIES, onlyPhoneCharacters, validatePhone } from "@/lib/phone";
import { LanguageSwitcher, useCyenooLanguage } from "@/lib/i18n";
import { AmbientArtwork } from "@/components/ui/AmbientArtwork";
import { CyenooLockScreen } from "@/components/auth/CyenooLockScreen";

type Step = "phone" | "otp" | "profile" | "security";
type NoticeKind = "info" | "success" | "error";

function withTimeout<T>(promise: PromiseLike<T>, ms = 20000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error("La demande prend trop de temps. Vérifiez votre connexion puis réessayez.")),
        ms
      )
    ),
  ]);
}

function friendlyAuthError(message: string) {
  const text = message.toLowerCase();
  if (
    text.includes("unsupported phone provider") ||
    text.includes("phone provider") ||
    text.includes("phone_provider_disabled") ||
    text.includes("otp_disabled")
  ) {
    return "La vérification SMS n’est pas encore activée. Configurez le fournisseur SMS avant de continuer.";
  }
  if (text.includes("rate limit") || text.includes("too many")) {
    return "Trop de demandes OTP. Attendez quelques minutes puis réessayez.";
  }
  if (text.includes("invalid") && text.includes("otp")) {
    return "Code OTP incorrect ou expiré.";
  }
  if (text.includes("phone") && text.includes("already")) {
    return "Ce numéro est déjà associé à un compte Cyenoo.";
  }
  return message;
}

export default function AuthPage() {
  const router = useRouter();
  const { language, t } = useCyenooLanguage();
  const en = language === "en";
  const [step, setStep] = useState<Step>("phone");
  const [countryCode, setCountryCode] = useState("TG");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [otp, setOtp] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [noticeKind, setNoticeKind] = useState<NoticeKind>("info");
  const [resendCooldown, setResendCooldown] = useState(0);

  const country = SAFE_PAY_COUNTRIES.find((c) => c.code === countryCode) ?? SAFE_PAY_COUNTRIES[0];

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => setResendCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("resume") !== "1") return;
    (async () => {
      try {
        const s = createClient();
        const [{ data: rawProfile }, { data: sec }] = await Promise.all([
          s.rpc("get_my_profile"),
          s.rpc("get_my_security"),
        ]);
        if (!active) return;
        const p = Array.isArray(rawProfile) ? rawProfile[0] : rawProfile;
        if (p?.full_name) {
          setFullName(p.full_name);
          if (p.phone) setPhoneE164(p.phone);
          if (!sec?.biometric_enabled) {
            setStep("security");
          } else {
            router.replace("/dashboard");
          }
        } else {
          setStep("profile");
        }
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, [router]);

  function notice(text: string, kind: NoticeKind = "info") {
    setMessage(text);
    setNoticeKind(kind);
  }

  function clearNotice() {
    setMessage("");
    setNoticeKind("info");
  }

  function back() {
    clearNotice();
    if (step === "otp") setStep("phone");
    else if (step === "profile") setStep("otp");
    else router.push("/");
  }

  async function sendSignupOtp(e: FormEvent) {
    e.preventDefault();
    clearNotice();
    const result = validatePhone(country.code, phoneLocal);
    if (!result.valid) {
      notice(result.reason, "error");
      return;
    }
    setBusy(true);
    try {
      const s = createClient();
      const { error } = await withTimeout(
        s.auth.signInWithOtp({ phone: result.e164, options: { shouldCreateUser: true } })
      );
      if (error) {
        notice(friendlyAuthError(error.message), "error");
        return;
      }
      setPhoneE164(result.e164);
      setOtp("");
      setResendCooldown(60);
      setStep("otp");
      notice(en ? "A 6-digit OTP code was sent." : "Un code OTP à 6 chiffres a été envoyé.", "success");
    } catch (err) {
      notice(
        friendlyAuthError(err instanceof Error ? err.message : "Impossible d’envoyer le code OTP."),
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function resendOtp() {
    if (!phoneE164 || resendCooldown > 0 || busy) return;
    setBusy(true);
    clearNotice();
    try {
      const { error } = await withTimeout(
        createClient().auth.signInWithOtp({ phone: phoneE164, options: { shouldCreateUser: true } })
      );
      if (error) {
        notice(friendlyAuthError(error.message), "error");
        return;
      }
      setResendCooldown(60);
      notice(en ? "A new code was sent." : "Un nouveau code OTP a été envoyé.", "success");
    } catch (err) {
      notice(
        friendlyAuthError(err instanceof Error ? err.message : "Impossible de renvoyer le code."),
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifySignupOtp(e: FormEvent) {
    e.preventDefault();
    clearNotice();
    if (!/^\d{6}$/.test(otp)) {
      notice(en ? "Enter the 6-digit OTP." : "Entrez le code OTP à 6 chiffres.", "error");
      return;
    }
    setBusy(true);
    try {
      const s = createClient();
      const { error } = await withTimeout(s.auth.verifyOtp({ phone: phoneE164, token: otp, type: "sms" }));
      if (error) {
        notice(friendlyAuthError(error.message), "error");
        return;
      }
      await withTimeout(s.auth.getSession());
      const {
        data: { user },
        error: userError,
      } = await withTimeout(s.auth.getUser());
      if (userError || !user) {
        notice(en ? "Session not established after OTP." : "Session non établie après OTP.", "error");
        return;
      }
      const { data: rawProfile, error: profileError } = await withTimeout(s.rpc("get_my_profile"));
      if (profileError) throw profileError;
      const profile = Array.isArray(rawProfile) ? rawProfile[0] : rawProfile;
      if (profile?.full_name && profile?.phone_verified) {
        await s.auth.signOut();
        notice(
          en ? "This number already has a Cyenoo account." : "Ce numéro est déjà associé à un compte Cyenoo.",
          "error"
        );
        setStep("phone");
        return;
      }
      setStep("profile");
      notice(
        en
          ? "Phone verified. Enter your full name to continue."
          : "Téléphone vérifié. Entrez votre nom complet pour continuer.",
        "success"
      );
    } catch (err) {
      notice(
        friendlyAuthError(err instanceof Error ? err.message : "Impossible de vérifier le code."),
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitProfile(e: FormEvent) {
    e.preventDefault();
    clearNotice();
    const name = fullName.trim();
    if (!/^[\p{L}][\p{L}\s'’-]{1,79}$/u.test(name)) {
      notice(
        en
          ? "Full name must contain letters and spaces only."
          : "Le nom complet doit contenir uniquement des lettres et des espaces.",
        "error"
      );
      return;
    }
    setBusy(true);
    try {
      const s = createClient();
      const { error: metaError } = await withTimeout(
        s.auth.updateUser({
          data: {
            full_name: name,
            country: countryCode,
            role: "user",
            payout_operator: "Mixx by Yas (Togocel)",
            payout_phone: phoneE164,
          },
        })
      );
      if (metaError) throw metaError;
      const { data: rawData, error } = await withTimeout(
        s.rpc("bootstrap_user_account", {
          p_role: "user",
          p_payout_operator: "Mixx by Yas (Togocel)",
          p_payout_phone: phoneE164,
        })
      );
      if (error) throw error;
      const data = Array.isArray(rawData) ? rawData[0] : rawData;
      if (!data?.onboarding_complete) throw new Error("Le compte n’a pas pu être finalisé.");
      await s.auth.getSession();
      setStep("security");
    } catch (err) {
      notice(err instanceof Error ? err.message : "Impossible de finaliser le compte.", "error");
    } finally {
      setBusy(false);
    }
  }

  function finishSecuritySetup() {
    try {
      sessionStorage.setItem("cyenoo-profile-complete", "1");
      localStorage.setItem("cyenoo-profile-complete", "1");
      sessionStorage.setItem("cyenoo-biometric-unlocked", "1");
      sessionStorage.setItem("cyenoo-fast-auth-ok", "1");
    } catch {}
    router.replace("/dashboard");
    router.refresh();
  }

  if (step === "security") {
    return (
      <CyenooLockScreen
        mode="setup"
        userName={fullName}
        onBack={() => setStep("profile")}
        onSetupComplete={finishSecuritySetup}
      />
    );
  }

  const title =
    step === "phone"
      ? en
        ? "Create your account"
        : "Créer un compte"
      : step === "otp"
        ? t.otp
        : t.profile;

  return (
    <main className="safepay-shell auth-screen">
      <AmbientArtwork />
      <header className="auth-header">
        <button
          className="auth-back-button"
          onClick={back}
          aria-label={en ? "Back" : "Retour"}
          title={en ? "Back" : "Retour"}
        >
          <ArrowLeft size={20} strokeWidth={2.35} aria-hidden="true" />
        </button>
        <strong>Cyenoo</strong>
        <LanguageSwitcher compact />
      </header>

      <section className="auth-content">
        <div className="safepay-card auth-card">
          <h1>{title}</h1>

          {step === "phone" && (
            <form onSubmit={sendSignupOtp} className="sp-form">
              <p className="sp-muted">
                {en
                  ? "Sign up using your phone number to send and receive money."
                  : "Inscrivez-vous avec votre numéro pour envoyer et recevoir de l’argent."}
              </p>
              <label>
                {t.phone}
                <div className="phone-row">
                  <select
                    value={countryCode}
                    onChange={(e) => {
                      setCountryCode(e.target.value);
                      clearNotice();
                    }}
                    aria-label={en ? "Country" : "Pays"}
                  >
                    {SAFE_PAY_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.callingCode}
                      </option>
                    ))}
                  </select>
                  <input
                    value={phoneLocal}
                    onChange={(e) => setPhoneLocal(onlyPhoneCharacters(e.target.value))}
                    placeholder="90 XX XX XX"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                  />
                </div>
              </label>
              <div className="phone-country-meta">
                {country.name} · {country.currency}
              </div>
              <button className="safepay-primary" disabled={busy}>
                {busy ? (en ? "Sending…" : "Envoi…") : en ? "Continue" : "Continuer"}
              </button>
            </form>
          )}

          {step === "otp" && (
            <form onSubmit={verifySignupOtp} className="sp-form">
              <p className="sp-muted">
                {en ? "Enter the 6-digit code sent to" : "Entrez le code à 6 chiffres envoyé au"}{" "}
                <strong>{phoneE164}</strong>.
              </p>
              <label>
                Code OTP
                <input
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  autoComplete="one-time-code"
                />
              </label>
              <button className="safepay-primary" disabled={busy}>
                {busy ? (en ? "Verifying…" : "Vérification…") : en ? "Verify" : "Vérifier"}
              </button>
              <button
                type="button"
                className="sp-secondary-button"
                disabled={busy || resendCooldown > 0}
                onClick={resendOtp}
              >
                {resendCooldown > 0
                  ? `${en ? "Resend in" : "Renvoyer dans"} ${resendCooldown}s`
                  : en
                    ? "Resend code"
                    : "Renvoyer le code"}
              </button>
            </form>
          )}

          {step === "profile" && (
            <form onSubmit={submitProfile} className="sp-form">
              <p className="sp-muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={16} strokeWidth={2.25} aria-hidden="true" />
                {phoneE164}
              </p>
              <label>
                {en ? "Full name" : "Nom complet"}
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={en ? "First and last name" : "Nom et prénom"}
                  autoComplete="name"
                />
              </label>
              <button className="safepay-primary" disabled={busy}>
                {busy ? (en ? "Finishing…" : "Finalisation…") : en ? "Open Cyenoo" : "Accéder à Cyenoo"}
              </button>
            </form>
          )}

          {message && (
            <p className={`sp-form-message sp-form-message-${noticeKind}`} role={noticeKind === "error" ? "alert" : "status"}>
              {message}
            </p>
          )}

          {step === "phone" && (
            <p className="auth-footer">
              {en ? "Already have an account?" : "Vous avez déjà un compte ?"}{" "}
              <button type="button" onClick={() => router.push("/login")}>
                {en ? "Sign in" : "Se connecter"}
              </button>
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
