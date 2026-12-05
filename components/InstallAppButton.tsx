"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

type BIPEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function InstallAppButton({ className }: { className?: string }) {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const [hintText, setHintText] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    if (standalone) {
      setInstalled(true);
      return;
    }

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos) setIosHint(true);

    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);

    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("appinstalled", onInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  async function install() {
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
      setDeferred(null);
      return;
    }
    setHintText(
      iosHint
        ? "Sur iPhone : ouvrez Partager puis « Sur l’écran d’accueil »."
        : "Ouvrez le menu du navigateur puis « Installer l’application »."
    );
  }

  return (
    <div style={{ width: "100%", maxWidth: 340, display: "grid", gap: 6 }}>
      <button
        type="button"
        onClick={() => void install()}
        className={`sp-secondary-button ${className || ""}`}
        style={{ width: "100%", minHeight: 48, borderRadius: 6, fontWeight: 600 }}
      >
        <Download size={17} strokeWidth={2} aria-hidden="true" />
        Installer l’application
      </button>
      {hintText && (
        <p className="sp-muted" style={{ fontSize: 12, textAlign: "center" }}>
          {hintText}
        </p>
      )}
    </div>
  );
}
