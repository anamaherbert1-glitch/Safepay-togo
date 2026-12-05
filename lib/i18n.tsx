"use client";

import { CountryFlag } from "@/lib/flags";
import { useEffect, useState } from "react";
import { getLanguage, setLanguage, type CyenooLanguage } from "@/lib/preferences";

export const copy = {
  fr: {
    continue: "Continuer",
    createAccount: "Créer un compte",
    login: "J'ai déjà un compte",
    welcome: "Votre argent, en toute simplicité.",
    secure: "Envoyez, recevez et payez à distance avec une protection pensée pour vous.",
    transfer: "Transfert sécurisé",
    transferText: "Deux personnes, un paiement, une confirmation. Cyenoo garde le suivi de chaque étape.",
    secureTitle: "Votre argent reste sous contrôle",
    secureText: "Wallet réel, suivi des transactions et protection des opérations côté serveur.",
    phone: "Numéro de téléphone",
    otp: "Vérifier votre téléphone",
    profile: "Votre profil",
  },
  en: {
    continue: "Continue",
    createAccount: "Create account",
    login: "I already have an account",
    welcome: "Your money, made simple.",
    secure: "Send, receive and pay remotely with protection designed for you.",
    transfer: "Secure transfer",
    transferText: "Two people, one payment, one confirmation. Cyenoo keeps track of every step.",
    secureTitle: "Keep your money under control",
    secureText: "Real wallet, transaction tracking and server-side protection for your operations.",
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

/** Alias de compatibilité — évite les builds cassés pendant la transition Safepay → Cyenoo */
export const useSafePayLanguage = useCyenooLanguage;

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { language, changeLanguage } = useCyenooLanguage();
  return (
    <div className={compact ? "sp-language-switcher compact" : "sp-language-switcher"} aria-label="Language">
      <button className={language === "fr" ? "active" : ""} onClick={() => changeLanguage("fr")} aria-pressed={language === "fr"}>
        <CountryFlag code="FR" /> FR
      </button>
      <button className={language === "en" ? "active" : ""} onClick={() => changeLanguage("en")} aria-pressed={language === "en"}>
        <CountryFlag code="GB" /> EN
      </button>
    </div>
  );
}
