"use client";

import { useEffect, useState } from "react";
import {
  Coins,
  Fingerprint,
  Globe,
  Languages,
  Lock,
  Monitor,
  Moon,
  Sun,
  Volume2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { createClient } from "@/lib/supabase/client";
import {
  getDisplayCurrency,
  getLanguage,
  getNotificationSoundEnabled,
  getTheme,
  setDisplayCurrency,
  setLanguage,
  setNotificationSoundEnabled,
  setTheme,
  type SafePayDisplayCurrency,
  type SafePayLanguage,
  type SafePayTheme,
} from "@/lib/preferences";
import { primeNotificationSound } from "@/lib/notificationSound";
import { useCyenooLanguage } from "@/lib/i18n";

export default function SettingsPage() {
  const { language } = useCyenooLanguage();
  const en = language === "en";
  const [theme, setThemeState] = useState<SafePayTheme>("system");
  const [languageState, setLanguageState] = useState<SafePayLanguage>("fr");
  const [currency, setCurrencyState] = useState<SafePayDisplayCurrency>("XOF");
  const [sound, setSound] = useState(true);
  const [biometric, setBiometric] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");

  useEffect(() => {
    setThemeState(getTheme());
    setLanguageState(getLanguage());
    setCurrencyState(getDisplayCurrency());
    setSound(getNotificationSoundEnabled());
    const supabase = createClient();
    void (async () => {
      const { data } = await supabase.rpc("get_my_security");
      if (data?.biometric_enabled !== undefined) setBiometric(Boolean(data.biometric_enabled));
      try {
        const { data: passkeys } = await supabase.auth.passkey.list();
        if (Array.isArray(passkeys) && passkeys.length > 0) setBiometric(true);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  const changeTheme = (v: SafePayTheme) => {
    setThemeState(v);
    setTheme(v);
  };
  const changeLanguage = (v: SafePayLanguage) => {
    setLanguageState(v);
    setLanguage(v);
  };
  const changeCurrency = (v: SafePayDisplayCurrency) => {
    setCurrencyState(v);
    setDisplayCurrency(v);
  };

  async function changeSound(v: boolean) {
    setSound(v);
    setNotificationSoundEnabled(v);
    if (v) {
      try {
        await primeNotificationSound();
      } catch {
        /* ignore */
      }
    }
  }

  async function toggleBiometric() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const supabase = createClient();
      if (!biometric) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error(en ? "Session expired." : "Session expirée.");
        if (!window.isSecureContext || !("PublicKeyCredential" in window)) {
          throw new Error(
            en
              ? "This device/browser does not support passkeys."
              : "Cet appareil ne prend pas en charge les passkeys."
          );
        }
        const { error: e } = await supabase.auth.registerPasskey();
        if (e) throw e;
        const { error: se } = await supabase.rpc("set_my_biometric", { p_enabled: true });
        if (se) throw se;
        setBiometric(true);
        setMessage(en ? "Biometrics enabled." : "Biométrie activée.");
      } else {
        const { data: passkeys, error: e } = await supabase.auth.passkey.list();
        if (e) throw e;
        for (const passkey of passkeys ?? []) {
          const { error: de } = await supabase.auth.passkey.delete({ passkeyId: passkey.id });
          if (de) throw de;
        }
        const { error: se } = await supabase.rpc("set_my_biometric", { p_enabled: false });
        if (se) throw se;
        setBiometric(false);
        setMessage(en ? "Biometrics disabled." : "Biométrie désactivée.");
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : en
            ? "Unable to change biometric security."
            : "Impossible de modifier la biométrie."
      );
    } finally {
      setBusy(false);
    }
  }

  async function savePin() {
    setError("");
    setMessage("");
    if (!/^\d{6}$/.test(newPin)) {
      return setError(
        en ? "PIN must contain exactly 6 digits." : "Le PIN doit contenir 6 chiffres."
      );
    }
    if (newPin !== confirmPin) {
      return setError(
        en ? "The new PINs do not match." : "Les deux nouveaux PIN ne correspondent pas."
      );
    }
    setBusy(true);
    try {
      const supabase = createClient();
      if (currentPin) {
        const { data, error: e } = await supabase.rpc("verify_my_pin", { p_pin: currentPin });
        if (e) throw e;
        if (!data) throw new Error(en ? "Current PIN is incorrect." : "Le PIN actuel est incorrect.");
      }
      const { error: e } = await supabase.rpc("set_my_pin", { p_pin: newPin });
      if (e) throw e;
      setMessage(en ? "Cyenoo PIN updated." : "PIN Cyenoo mis à jour.");
      setPinOpen(false);
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
    } catch (e) {
      setError(e instanceof Error ? e.message : en ? "Unable to change PIN." : "Erreur PIN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">{en ? "Settings" : "Paramètres"}</h1>
          </div>
        </div>

        <section className="sp-section-card">
          <h2>{en ? "Appearance" : "Apparence"}</h2>
          <div className="settings-option">
            <span className="settings-option-icon">
              <Sun size={20} strokeWidth={2.15} />
            </span>
            <span className="settings-option-main">
              <strong>{en ? "Theme" : "Thème"}</strong>
              <small>{en ? "System, Light or Dark" : "Système, Clair ou Sombre"}</small>
            </span>
          </div>
          <div className="settings-segment">
            <button
              type="button"
              className={theme === "system" ? "active" : ""}
              onClick={() => changeTheme("system")}
            >
              <Monitor size={15} strokeWidth={2} />
              <span>{en ? "System" : "Système"}</span>
            </button>
            <button
              type="button"
              className={theme === "light" ? "active" : ""}
              onClick={() => changeTheme("light")}
            >
              <Sun size={15} strokeWidth={2} />
              <span>{en ? "Light" : "Clair"}</span>
            </button>
            <button
              type="button"
              className={theme === "dark" ? "active" : ""}
              onClick={() => changeTheme("dark")}
            >
              <Moon size={15} strokeWidth={2} />
              <span>{en ? "Dark" : "Sombre"}</span>
            </button>
          </div>
        </section>

        <section className="sp-section-card">
          <h2>{en ? "Language" : "Langue"}</h2>
          <div className="settings-option">
            <span className="settings-option-icon">
              <Languages size={20} strokeWidth={2.15} />
            </span>
            <span className="settings-option-main">
              <strong>{en ? "Application language" : "Langue"}</strong>
            </span>
            <span className="settings-option-value">
              {languageState === "fr" ? "Français" : "English"}
            </span>
          </div>
          <div className="settings-segment">
            <button
              type="button"
              className={languageState === "fr" ? "active" : ""}
              onClick={() => changeLanguage("fr")}
            >
              <Globe size={15} strokeWidth={2} />
              <span>Français</span>
            </button>
            <button
              type="button"
              className={languageState === "en" ? "active" : ""}
              onClick={() => changeLanguage("en")}
            >
              <Globe size={15} strokeWidth={2} />
              <span>English</span>
            </button>
          </div>
        </section>

        <section className="sp-section-card">
          <h2>{en ? "Display currency" : "Devise"}</h2>
          <div className="settings-option">
            <span className="settings-option-icon">
              <Coins size={20} strokeWidth={2.15} />
            </span>
            <span className="settings-option-main">
              <strong>{en ? "Preferred currency" : "Devise d'affichage"}</strong>
              <small>{en ? "Balances remain in XOF." : "Les soldes réels restent en XOF."}</small>
            </span>
            <span className="settings-option-value">{currency}</span>
          </div>
          <select
            className="settings-select"
            value={currency}
            onChange={(e) => changeCurrency(e.target.value as SafePayDisplayCurrency)}
          >
            <option value="XOF">XOF — {en ? "CFA Franc" : "Franc CFA"}</option>
            <option value="EUR">EUR — Euro</option>
            <option value="USD">USD — {en ? "US Dollar" : "Dollar américain"}</option>
          </select>
        </section>

        <section className="sp-section-card">
          <h2>{en ? "Security" : "Sécurité"}</h2>
          <button
            type="button"
            className="settings-option"
            onClick={() => {
              setPinOpen(true);
              setError("");
            }}
          >
            <span className="settings-option-icon">
              <Lock size={20} strokeWidth={2.15} />
            </span>
            <span className="settings-option-main">
              <strong>{en ? "Cyenoo PIN" : "Code PIN"}</strong>
              <small>{en ? "Update your secret code." : "Modifier votre code secret."}</small>
            </span>
            <span className="settings-option-value">{en ? "Change" : "Modifier"}</span>
          </button>

          <button
            type="button"
            className="settings-option"
            onClick={() => void toggleBiometric()}
            disabled={busy}
            style={{ marginTop: 10 }}
          >
            <span className="settings-option-icon">
              <Fingerprint size={20} strokeWidth={2.15} />
            </span>
            <span className="settings-option-main">
              <strong>{en ? "Biometrics" : "Biométrie"}</strong>
              <small>{en ? "Device passkey lock" : "Verrouillage biométrique"}</small>
            </span>
            <span className={biometric ? "settings-toggle active" : "settings-toggle"} />
          </button>
        </section>

        <section className="sp-section-card">
          <h2>{en ? "Notifications" : "Notifications"}</h2>
          <button
            type="button"
            className="settings-option"
            onClick={() => void changeSound(!sound)}
          >
            <span className="settings-option-icon">
              <Volume2 size={20} strokeWidth={2.15} />
            </span>
            <span className="settings-option-main">
              <strong>{en ? "Notification sound" : "Son des alertes"}</strong>
              <small>{en ? "Play sound on new alerts" : "Jouer un son à la réception"}</small>
            </span>
            <span className={sound ? "settings-toggle active" : "settings-toggle"} />
          </button>
        </section>

        {message && (
          <p className="sp-form-message-success" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="sp-form-error" role="alert">
            {error}
          </p>
        )}

        {pinOpen && (
          <div className="sp-modal-backdrop" role="dialog" aria-modal="true">
            <div className="sp-modal">
              <button
                type="button"
                className="sp-modal-close"
                onClick={() => setPinOpen(false)}
                aria-label={en ? "Close" : "Fermer"}
              >
                <X size={18} strokeWidth={2} />
              </button>
              <h2>{en ? "Change Cyenoo PIN" : "Modifier le PIN"}</h2>
              <input
                className="settings-input tabular-nums"
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder={en ? "Current PIN" : "PIN actuel"}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
              />
              <input
                className="settings-input tabular-nums"
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder={en ? "New PIN (4–6 digits)" : "Nouveau PIN (4 à 6 chiffres)"}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
              />
              <input
                className="settings-input tabular-nums"
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder={en ? "Confirm PIN" : "Confirmer le PIN"}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
              />
              <button
                type="button"
                className="safepay-primary cyenoo-primary"
                disabled={busy}
                onClick={() => void savePin()}
              >
                {busy ? (en ? "Saving…" : "Enregistrement…") : en ? "Save PIN" : "Enregistrer"}
              </button>
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}
