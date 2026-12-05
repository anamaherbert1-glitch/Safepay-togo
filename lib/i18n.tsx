"use client";
import { useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { getLanguage, setLanguage, type CyenooLanguage } from "@/lib/preferences";

export const copy = {
  fr: {
    continue: "Continuer",
    createAccount: "Créer un compte",
    login: "J'ai déjà un compte",
    welcome: "Votre argent, en toute simplicité.",
    secure: "Envoyez et recevez de l'argent à distance en toute sécurité.",
    transfer: "Transfert sécurisé",
    transferText: "Un paiement, une confirmation, un suivi clair à chaque étape.",
    secureTitle: "Votre argent reste sous contrôle",
    secureText: "Portefeuille protégé et suivi en temps réel de vos opérations.",
    phone: "Numéro de téléphone",
    otp: "Vérifier votre téléphone",
    profile: "Votre profil",
  },
  en: {
    continue: "Continue",
    createAccount: "Create account",
    login: "I already have an account",
    welcome: "Your money, made simple.",
    secure: "Send and receive money remotely with built-in protection.",
    transfer: "Secure transfer",
    transferText: "One payment, clear confirmation, tracked at every step.",
    secureTitle: "Keep your money under control",
    secureText: "Protected wallet and real-time tracking for every transfer.",
    phone: "Phone number",
    otp: "Verify your phone",
    profile: "Your profile",
  },
} as const;

export function useCyenooLanguage() {
  const [language, setLanguageState] = useState<CyenooLanguage>("fr");
  useEffect(() => {
    const sync = () => setLanguageState(getLanguage());
    sync();
    window.addEventListener("cyenoo-language-updated", sync);
    return () => window.removeEventListener("cyenoo-language-updated", sync);
  }, []);
  return {
    language,
    t: copy[language],
    changeLanguage: (next: CyenooLanguage) => {
      setLanguage(next);
      setLanguageState(next);
    },
  };
}

/** Alias de compatibilité */
export const useSafePayLanguage = useCyenooLanguage;

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { language, changeLanguage } = useCyenooLanguage();
  return (
    <div className={compact ? "sp-language-switcher compact" : "sp-language-switcher"} aria-label="Language">
      <Globe size={14} strokeWidth={1.9} style={{ marginLeft: 6, marginRight: 2, color: "var(--sp-muted)" }} aria-hidden="true" />
      <button
        type="button"
        className={language === "fr" ? "active" : ""}
        onClick={() => changeLanguage("fr")}
        aria-pressed={language === "fr"}
      >
        FR
      </button>
      <button
        type="button"
        className={language === "en" ? "active" : ""}
        onClick={() => changeLanguage("en")}
        aria-pressed={language === "en"}
      >
        EN
      </button>
    </div>
  );
}
