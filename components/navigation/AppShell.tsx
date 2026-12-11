"use client";

import { ReactNode, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, Bell, Home, ScanLine, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getNotificationSoundEnabled, getTheme, type CyenooTheme } from "@/lib/preferences";
import { playNotificationSound } from "@/lib/notificationSound";
import { useCyenooLanguage } from "@/lib/i18n";
import { AmbientArtwork } from "@/components/ui/AmbientArtwork";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { CyenooLockScreen } from "@/components/auth/CyenooLockScreen";
import { QrScannerModal } from "@/components/ui/QrScannerModal";
import { DirectQrBiometricPopup } from "@/components/ui/DirectQrBiometricPopup";

const PROFILE_FLAG = "cyenoo-profile-complete";
const BIO_FLAG = "cyenoo-biometric-unlocked";
const FAST_AUTH_FLAG = "cyenoo-fast-auth-ok";

let memoryAuthorized = false;
let memoryAvatarUrl = "";
let clientHydrated = false;

function canFastAuthorizeSync(): boolean {
  if (!clientHydrated) return false;
  if (memoryAuthorized) return true;
  if (typeof window === "undefined") return false;
  try {
    if (window.sessionStorage.getItem(FAST_AUTH_FLAG) === "1") return true;
    const raw = window.localStorage.getItem("cyenoo-test-mode-store-v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.session?.user && parsed?.profile?.full_name) {
        if (parsed.profile.avatar_url) memoryAvatarUrl = parsed.profile.avatar_url;
        return true;
      }
    }
  } catch {
    // ignore storage read error
  }
  return false;
}

function withTimeout<T>(promise: PromiseLike<T>, ms = 8000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Chargement trop long.")), ms)),
  ]);
}

function fallbackPath(pathname: string) {
  if (pathname.startsWith("/transactions/")) return "/transactions";
  if (pathname.startsWith("/wallet/")) return "/wallet";
  if (pathname.startsWith("/services/")) return "/services";
  if (pathname.startsWith("/support/")) return "/support";
  return "/dashboard";
}

function headerTitle(pathname: string, en: boolean) {
  if (pathname.startsWith("/wallet/deposit")) return en ? "Top up" : "Recharger";
  if (pathname.startsWith("/wallet")) return "Portefeuille";
  if (pathname.startsWith("/receive")) return en ? "My QR Code" : "Mon QR Code";
  if (pathname.startsWith("/transactions/new")) return en ? "New order" : "Nouvelle commande";
  if (pathname.startsWith("/transactions/")) return en ? "Order details" : "Détails escrow";
  if (pathname.startsWith("/transactions")) return "Transactions";
  if (pathname.startsWith("/notifications")) return "Notifications";
  if (pathname.startsWith("/profile")) return en ? "Profile" : "Profil";
  if (pathname.startsWith("/settings")) return en ? "Settings" : "Paramètres";
  if (pathname.startsWith("/security")) return en ? "Security" : "Sécurité";
  if (pathname.startsWith("/services")) return "Services";
  if (pathname.startsWith("/mobile-money")) return "Mobile Money";
  if (pathname.startsWith("/disputes")) return en ? "Disputes" : "Litiges";
  if (pathname.startsWith("/invoices")) return en ? "Invoices" : "Factures";
  if (pathname.startsWith("/support")) return "Support";
  if (pathname.startsWith("/feedback")) return en ? "Feedback" : "Votre avis";
  return "Cyenoo";
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { language } = useCyenooLanguage();
  const en = language === "en";

  const initialFastOk = canFastAuthorizeSync();
  const [checking, setChecking] = useState(!initialFastOk);
  const [authorized, setAuthorized] = useState(initialFastOk);
  const [locked, setLocked] = useState(false);
  const [lockUserName, setLockUserName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState(() => memoryAvatarUrl);
  const [headerBalance, setHeaderBalance] = useState<number | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const [currentUserPhone, setCurrentUserPhone] = useState("");
  const [qrOpen, setQrOpen] = useState(false);

  const leftItems = [
    { href: "/dashboard", label: en ? "Home" : "Accueil", Icon: Home },
    { href: "/transactions", label: "Transactions", Icon: ArrowLeftRight },
  ];
  const rightItems = [
    { href: "/notifications", label: "Notifications", Icon: Bell },
    { href: "/profile", label: en ? "Profile" : "Profil", Icon: User },
  ];

  useEffect(() => {
    [...leftItems, ...rightItems].forEach((item) => {
      if (item.href !== pathname) {
        try {
          router.prefetch(item.href);
        } catch {}
      }
    });
    try {
      router.prefetch("/transactions/new");
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    clientHydrated = true;
    let active = true;
    let notificationChannel: any = null;
    const supabase = createClient();

    const syncTopBalance = async () => {
      try {
        const { data } = await supabase.rpc("get_my_wallet");
        if (active && data && typeof (data as { balance?: number }).balance === "number") {
          setHeaderBalance(Number((data as { balance: number }).balance));
        }
      } catch {}
    };

    const load = async () => {
      if (!canFastAuthorizeSync()) {
        setChecking(true);
      }
      try {
        const sessionRes = await withTimeout(supabase.auth.getSession());
        if (!active) return;

        let user = sessionRes.data.session?.user ?? null;
        if (!user) {
          const {
            data: { user: u2 },
            error: uErr,
          } = await withTimeout(supabase.auth.getUser());
          if (!active) return;
          if (uErr || !u2) {
            memoryAuthorized = false;
            try {
              sessionStorage.removeItem(FAST_AUTH_FLAG);
            } catch {}
            router.replace("/login");
            return;
          }
          user = u2;
        }
        if (user?.id) setCurrentUserId(user.id);
        if (user?.phone) setCurrentUserPhone(user.phone);

        const cachedComplete =
          typeof window !== "undefined" &&
          (localStorage.getItem(PROFILE_FLAG) === "1" || sessionStorage.getItem("cyenoo-profile-complete") === "1");

        if (!cachedComplete) {
          const { data: rawProfile, error: profileError } = await withTimeout(supabase.rpc("get_my_profile"));
          if (!active) return;
          if (!profileError) {
            const profile = Array.isArray(rawProfile) ? rawProfile[0] : rawProfile;
            if (!profile || !profile.full_name) {
              router.replace("/auth?resume=1");
              return;
            }
            try {
              localStorage.setItem(PROFILE_FLAG, "1");
              sessionStorage.setItem("cyenoo-profile-complete", "1");
            } catch {}
            if (profile.avatar_url) {
              memoryAvatarUrl = profile.avatar_url;
              setAvatarUrl(profile.avatar_url);
            }
          }
        }

        memoryAuthorized = true;
        try {
          sessionStorage.setItem(FAST_AUTH_FLAG, "1");
        } catch {}
        setAuthorized(true);
        setChecking(false);

        // Enforce 72h auto-release & sync header balance cleanly
        void Promise.resolve(supabase.rpc("check_auto_release_escrow")).catch(() => {});
        void fetch("/api/escrow/auto-release", { method: "POST" }).catch(() => {});
        void syncTopBalance();

        if (
          typeof window !== "undefined" &&
          sessionStorage.getItem(BIO_FLAG) !== "1" &&
          sessionStorage.getItem("cyenoo-biometric-unlocked") !== "1"
        ) {
          void Promise.resolve(
            Promise.all([supabase.rpc("get_my_security"), supabase.rpc("get_my_profile")])
          )
            .then(([secRes, profRes]) => {
              if (!active) return;
              const sec = secRes?.data as { biometric_enabled?: boolean } | null;
              const prof = Array.isArray(profRes?.data) ? profRes.data[0] : profRes?.data;
              if (prof?.full_name) setLockUserName(prof.full_name);
              if (prof?.phone) setCurrentUserPhone(String(prof.phone));
              if (sec?.biometric_enabled) {
                setLocked(true);
              }
            })
            .catch(() => {});
        }

        notificationChannel = supabase
          .channel(`cyenoo-global-notifications-${user.id}`)
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
            async () => {
              if (active && getNotificationSoundEnabled()) await playNotificationSound();
            }
          )
          .subscribe();
      } catch (err) {
        console.warn("[Cyenoo] AppShell auth", err);
        if (!active) return;
        try {
          const {
            data: { session: s2 },
          } = await supabase.auth.getSession();
          if (!s2) router.replace("/login");
          else {
            memoryAuthorized = true;
            setAuthorized(true);
          }
        } catch {
          if (active) router.replace("/login");
        }
      } finally {
        if (active) setChecking(false);
      }
    };

    load();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        memoryAuthorized = false;
        memoryAvatarUrl = "";
        setAuthorized(false);
        try {
          localStorage.removeItem(PROFILE_FLAG);
          sessionStorage.removeItem("cyenoo-profile-complete");
          sessionStorage.removeItem(BIO_FLAG);
          sessionStorage.removeItem("cyenoo-biometric-unlocked");
          sessionStorage.removeItem(FAST_AUTH_FLAG);
        } catch {}
        router.replace("/login");
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") {
        if (session?.user) {
          memoryAuthorized = true;
          setAuthorized(true);
        }
      }
    });

    const onAvatarUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ url?: string }>;
      const nextUrl = custom.detail?.url || "";
      memoryAvatarUrl = nextUrl;
      setAvatarUrl(nextUrl);
    };
    const onThemeUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ theme?: CyenooTheme }>;
      const theme = custom.detail?.theme || getTheme();
      if (typeof document !== "undefined") {
        if (theme === "system") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = theme;
      }
    };
    const onStoreUpdated = () => {
      void syncTopBalance();
    };
    const clearBiometricOnPageHide = () => {
      try {
        sessionStorage.removeItem(BIO_FLAG);
        sessionStorage.removeItem("cyenoo-biometric-unlocked");
      } catch {}
    };
    const onLockApp = () => {
      try {
        sessionStorage.removeItem(BIO_FLAG);
        sessionStorage.removeItem("cyenoo-biometric-unlocked");
      } catch {}
      setLocked(true);
    };
    const onOpenScanner = () => setQrOpen(true);
    window.addEventListener("cyenoo-avatar-updated", onAvatarUpdated);
    window.addEventListener("cyenoo-theme-updated", onThemeUpdated);
    window.addEventListener("cyenoo-store-updated", onStoreUpdated);
    window.addEventListener("cyenoo-lock-app", onLockApp);
    window.addEventListener("cyenoo-open-qr-scanner", onOpenScanner);
    window.addEventListener("pagehide", clearBiometricOnPageHide);
    return () => {
      active = false;
      listener.subscription.unsubscribe();
      if (notificationChannel) void supabase.removeChannel(notificationChannel);
      window.removeEventListener("cyenoo-avatar-updated", onAvatarUpdated);
      window.removeEventListener("cyenoo-theme-updated", onThemeUpdated);
      window.removeEventListener("cyenoo-store-updated", onStoreUpdated);
      window.removeEventListener("cyenoo-lock-app", onLockApp);
      window.removeEventListener("cyenoo-open-qr-scanner", onOpenScanner);
      window.removeEventListener("pagehide", clearBiometricOnPageHide);
    };
  }, [router, pathname]);

  function goBack() {
    if (pathname === "/dashboard") return;
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.replace(fallbackPath(pathname));
  }

  function navigate(href: string) {
    if (href !== pathname) router.push(href);
  }

  if (checking || !authorized) {
    return (
      <div className="cyenoo-shell cyenoo-dashboard">
        <AmbientArtwork />
        <div className="sp-page-loading" style={{ position: "relative", zIndex: 1, minHeight: "80dvh" }}>
          <CyenooLoader size={58} />
        </div>
      </div>
    );
  }

  if (locked) {
    return (
      <CyenooLockScreen
        mode="unlock"
        userName={lockUserName}
        onUnlocked={() => setLocked(false)}
        onFallbackSignOut={async () => {
          const s = createClient();
          await s.auth.signOut();
          router.replace("/login");
        }}
      />
    );
  }

  return (
    <div className="cyenoo-shell cyenoo-dashboard">
      <AmbientArtwork />
      {!["/dashboard", "/profile", "/support"].includes(pathname) && (
        <header className="sp-header">
          <button className="sp-back" onClick={goBack} aria-label={en ? "Back" : "Retour"}>
            <ArrowLeft size={20} strokeWidth={2.35} aria-hidden="true" />
          </button>
          <strong>{headerTitle(pathname, en)}</strong>
          <button
            type="button"
            className="sp-header-balance tabular-nums"
            onClick={() => navigate("/wallet")}
            aria-label="Solde portefeuille"
          >
            {headerBalance !== null ? `${Math.round(headerBalance).toLocaleString("fr-FR")} F` : "— F"}
          </button>
        </header>
      )}
      <main className={`sp-content${pathname === "/profile" || pathname === "/support" ? " sp-content-bleed" : ""}`}>
        {children}
      </main>
      <nav className="sp-bottom-nav" aria-label={en ? "Main navigation" : "Navigation principale"}>
        {leftItems.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <button
              key={href}
              className={active ? "active" : ""}
              onClick={() => navigate(href)}
              aria-current={active ? "page" : undefined}
            >
              <span aria-hidden="true">
                <Icon size={25} strokeWidth={active ? 2.75 : 2.4} />
              </span>
              <small>{label}</small>
            </button>
          );
        })}

        <div className="sp-nav-qr-slot">
          <button
            type="button"
            className="sp-nav-qr-btn"
            onClick={() => setQrOpen(true)}
            aria-label="Scanner un QR code"
            title="Scanner un QR code"
          >
            <ScanLine size={26} strokeWidth={2.4} aria-hidden="true" />
          </button>
          <small>Scanner</small>
        </div>

        {rightItems.map(({ href, label, Icon }) => {
          const isProfile = href === "/profile";
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <button
              key={href}
              className={active ? "active" : ""}
              onClick={() => navigate(href)}
              aria-current={active ? "page" : undefined}
            >
              <span className={isProfile ? "sp-nav-profile-icon" : ""} aria-hidden="true">
                {isProfile && avatarUrl ? (
                  <img src={avatarUrl} alt="" onError={() => setAvatarUrl("")} />
                ) : (
                  <Icon size={25} strokeWidth={active ? 2.75 : 2.4} />
                )}
              </span>
              <small>{label}</small>
            </button>
          );
        })}
      </nav>

      <QrScannerModal open={qrOpen} onClose={() => setQrOpen(false)} />
      {currentUserId && (
        <DirectQrBiometricPopup userId={currentUserId} userPhone={currentUserPhone} />
      )}
    </div>
  );
}
