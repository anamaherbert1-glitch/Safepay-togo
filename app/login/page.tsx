"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SAFE_PAY_COUNTRIES, onlyPhoneCharacters, validatePhone } from "@/lib/phone";
import { LanguageSwitcher, useCyenooLanguage } from "@/lib/i18n";
import { AmbientArtwork } from "@/components/ui/AmbientArtwork";

type NoticeKind = "info" | "success" | "error";

function friendlyAuthError(message: string) {
  const text = message.toLowerCase();
  if (
    text.includes("unsupported phone provider") ||
    text.includes("phone provider") ||
    text.includes("phone_provider_disabled") ||
    text.includes("otp_disabled")
  ) {
    return "La vérification SMS n’est pas encore activée. Configurez le fournisseur SMS avant la connexion.";
  }
  if (text.includes("provider is not enabled")) {
    return "Le fournisseur d’authentification demandé n’est pas encore activé.";
  }
  if (text.includes("signups not allowed for otp")) {
    return "Aucun compte Cyenoo n’est associé à ce numéro. Créez d’abord un compte.";
  }
  if (text.includes("rate limit")) {
    return "Trop de demandes. Attendez quelques minutes puis réessayez.";
  }
  return message;
}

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

function detectCountryCode() {
  if (typeof window === "undefined") return "TG";
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz === "Africa/Lome") return "TG";
  if (tz === "Africa/Porto-Novo") return "BJ";
  if (tz === "Africa/Abidjan") return "CI";
  if (tz === "Africa/Ouagadougou") return "BF";
  if (tz === "Africa/Accra") return "GH";
  if (tz === "Africa/Lagos") return "NG";
  if (tz === "Europe/Paris") return "FR";
  const language = (navigator.language || "").toLowerCase();
  if (language.endsWith("-tg")) return "TG";
  if (language.endsWith("-bj")) return "BJ";
  if (language.endsWith("-ci")) return "CI";
  if (language.endsWith("-bf")) return "BF";
  if (language.endsWith("-gh")) return "GH";
  if (language.endsWith("-ng")) return "NG";
  if (language.endsWith("-fr")) return "FR";
  return "TG";
}

export default function LoginPage() {
  const router = useRouter();
  const { language } = useCyenooLanguage();
  const en = language === "en";
  const [countryCode, setCountryCode] = useState("TG");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [otp, setOtp] = useState("");
  const [otpVisible, setOtpVisible] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [noticeKind, setNoticeKind] = useState<NoticeKind>("info");

  const country = SAFE_PAY_COUNTRIES.find((c) => c.code === countryCode) ?? SAFE_PAY_COUNTRIES[0];

  function getSafeNextPath(): string {
    if (typeof window === "undefined") return "/dashboard";
    const raw = new URLSearchParams(window.location.search).get("next") || "";
    if (raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")) {
      return raw;
    }
    return "/dashboard";
  }

  useEffect(() => {
    setCountryCode(detectCountryCode());
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const s = createClient();
        const {
          data: { session },
        } = await s.auth.getSession();
        if (!active) return;
        if (session?.user) router.replace(getSafeNextPath());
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

  async function sendPhoneOtp(e: FormEvent) {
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
      const { error: otpError } = await withTimeout(
        s.auth.signInWithOtp({ phone: result.e164, options: { shouldCreateUser: false } })
      );
      if (otpError) {
        notice(friendlyAuthError(otpError.message), "error");
        return;
      }
      setPhoneE164(result.e164);
      setOtp("");
      setOtpSent(true);
      notice(en ? "Code sent. Enter the 6-digit OTP." : "Code envoyé. Entrez le code à 6 chiffres.", "success");
    } catch (err) {
      notice(
        friendlyAuthError(err instanceof Error ? err.message : "Impossible d’envoyer le code OTP."),
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyPhoneOtp(e: FormEvent) {
    e.preventDefault();
    clearNotice();
    if (!/^\d{6}$/.test(otp)) {
      notice(en ? "Enter the 6-digit OTP." : "Entrez le code OTP à 6 chiffres.", "error");
      return;
    }
    setBusy(true);
    try {
      const s = createClient();
      const { data: verifyData, error: verifyError } = await withTimeout(
        s.auth.verifyOtp({ phone: phoneE164, token: otp, type: "sms" })
      );
      if (verifyError) {
        notice(friendlyAuthError(verifyError.message), "error");
        return;
      }
      if (verifyData?.session) {
        await s.auth.setSession({
          access_token: verifyData.session.access_token,
          refresh_token: verifyData.session.refresh_token,
        });
      }
      await withTimeout(s.auth.getSession());
      const {
        data: { user },
        error: userError,
      } = await withTimeout(s.auth.getUser());
      if (userError || !user) {
        notice(en ? "Session not established. Try again." : "Session non établie. Réessayez.", "error");
        return;
      }
      const { data: rawBootstrap, error: bootstrapError } = await withTimeout(s.rpc("bootstrap_user_account"));
      if (bootstrapError) {
        notice("Finalisez votre profil pour accéder à Cyenoo.", "info");
        router.replace("/auth?resume=1");
        return;
      }
      const boot = Array.isArray(rawBootstrap) ? rawBootstrap[0] : rawBootstrap;
      if (!boot?.onboarding_complete) {
        try {
          sessionStorage.removeItem("cyenoo-profile-complete");
          localStorage.removeItem("cyenoo-profile-complete");
        } catch {}
        notice("Complétez votre profil pour continuer.", "info");
        router.replace("/auth?resume=1");
        return;
      }
      try {
        sessionStorage.setItem("cyenoo-profile-complete", "1");
        localStorage.setItem("cyenoo-profile-complete", "1");
        sessionStorage.setItem("cyenoo-biometric-unlocked", "1");
        sessionStorage.setItem("cyenoo-fast-auth-ok", "1");
      } catch {}
      router.replace(getSafeNextPath());
      router.refresh();
    } catch (err) {
      notice(
        friendlyAuthError(err instanceof Error ? err.message : "Impossible de vérifier le code."),
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="safepay-shell auth-screen">
      <AmbientArtwork />
      <header className="auth-header">
        <button
          className="auth-back-button"
          onClick={() => router.replace("/")}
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
          <h1>{en ? "Sign in" : "Se connecter"}</h1>
          <p className="sp-muted" style={{ marginBottom: 14 }}>
            {en
              ? "Sign in with your phone number and OTP code."
              : "Connectez-vous avec votre numéro de téléphone et votre code OTP."}
          </p>

          <form onSubmit={otpSent ? verifyPhoneOtp : sendPhoneOtp} className="sp-form">
            <label>
              {en ? "Phone number" : "Numéro de téléphone"}
              <div className="phone-row">
                <select
                  value={countryCode}
                  onChange={(e) => {
                    setCountryCode(e.target.value);
                    setOtpSent(false);
                    setOtp("");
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

            {otpSent && (
              <label>
                Code OTP
                <span className="sp-code-wrap">
                  <input
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    type={otpVisible ? "text" : "password"}
                    required
                  />
                  <button
                    type="button"
                    className="sp-code-toggle"
                    onClick={() => setOtpVisible((v) => !v)}
                    aria-label={otpVisible ? "Masquer le code" : "Afficher le code"}
                  >
                    {otpVisible ? (
                      <EyeOff size={18} strokeWidth={1.9} aria-hidden="true" />
                    ) : (
                      <Eye size={18} strokeWidth={1.9} aria-hidden="true" />
                    )}
                  </button>
                </span>
              </label>
            )}

            <button className="safepay-primary" disabled={busy}>
              {busy
                ? otpSent
                  ? en
                    ? "Verifying…"
                    : "Vérification…"
                  : en
                    ? "Sending…"
                    : "Envoi…"
                : otpSent
                  ? en
                    ? "Sign in"
                    : "Vérifier et entrer"
                  : en
                    ? "Send code"
                    : "Recevoir le code"}
            </button>
          </form>

          {message && (
            <p className={`sp-form-message sp-form-message-${noticeKind}`} role={noticeKind === "error" ? "alert" : "status"}>
              {message}
            </p>
          )}

          <p className="auth-footer">
            {en ? "No account yet?" : "Pas encore de compte ?"}{" "}
            <button type="button" onClick={() => router.push("/auth")}>
              {en ? "Create account" : "Créer un compte"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}
