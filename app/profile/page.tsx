"use client";

import { ChangeEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Camera,
  Check,
  ChevronRight,
  Fingerprint,
  LifeBuoy,
  Lock,
  LogOut,
  MessageSquare,
  QrCode,
  Settings,
  User as UserIcon,
  X,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { CardLineArtwork } from "@/components/ui/AmbientArtwork";
import { CyenooLoader } from "@/components/ui/CyenooLoader";
import { createClient } from "@/lib/supabase/client";

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [account, setAccount] = useState<any>(null);
  const [security, setSecurity] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const [profileResult, accountResult, securityResult] = await Promise.all([
          supabase.rpc("get_my_profile"),
          supabase.rpc("get_my_account"),
          supabase.rpc("get_my_security"),
        ]);

        if (!mounted) return;
        if (!profileResult.error) {
          setProfile(profileResult.data);
        }
        if (!accountResult.error) setAccount(accountResult.data);
        if (!securityResult.error) setSecurity(securityResult.data);
      } catch (err) {
        if (mounted)
          setError(err instanceof Error ? err.message : "Impossible de charger le profil Cyenoo.");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  async function uploadAvatar(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Sélectionnez une image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("La photo doit faire 5 Mo maximum.");
      return;
    }
    setError("");
    setUploading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Session expirée.");
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${user.id}/avatar.${ext}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, {
        upsert: true,
        contentType: file.type,
        cacheControl: "3600",
      });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from("avatars").getPublicUrl(path);
      const rawUrl = publicData.publicUrl || "";
      const avatarUrl = rawUrl.startsWith("data:") ? rawUrl : `${rawUrl}?v=${Date.now()}`;
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: avatarUrl })
        .eq("id", user.id);
      if (updateError) throw updateError;
      const { data: updatedProfile } = await supabase.rpc("get_my_profile");
      setProfile(Array.isArray(updatedProfile) ? updatedProfile[0] : updatedProfile);
      window.dispatchEvent(new CustomEvent("cyenoo-avatar-updated", { detail: { url: avatarUrl } }));
      window.dispatchEvent(new CustomEvent("safepay-avatar-updated", { detail: { url: avatarUrl } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de modifier la photo de profil.");
    } finally {
      setUploading(false);
    }
  }

  async function logout() {
    setError("");
    setBiometricBusy(true);
    try {
      const supabase = createClient();
      const auth = supabase.auth as any;
      if (security?.biometric_enabled && typeof auth.signInWithPasskey === "function") {
        const { error: passkeyError } = await auth.signInWithPasskey();
        if (passkeyError) throw passkeyError;
      }
      try {
        sessionStorage.removeItem("cyenoo-profile-complete");
        sessionStorage.removeItem("safepay-profile-complete");
        sessionStorage.removeItem("cyenoo-biometric-unlocked");
        sessionStorage.removeItem("safepay-biometric-unlocked");
        sessionStorage.removeItem("cyenoo-fast-auth-ok");
        localStorage.removeItem("cyenoo-profile-complete");
      } catch {}
      await supabase.auth.signOut();
      router.replace("/");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Vérification biométrique requise avant la déconnexion."
      );
    } finally {
      setBiometricBusy(false);
    }
  }

  const normalizedProfile = Array.isArray(profile) ? profile[0] : profile;
  const fullName = normalizedProfile?.full_name || account?.name || "Utilisateur Cyenoo";
  const phone = normalizedProfile?.phone || account?.phone || "Non renseigné";
  const country = normalizedProfile?.country || account?.country || "TG";
  const avatarUrl = normalizedProfile?.avatar_url || "";
  const createdLabel = normalizedProfile?.created_at
    ? new Intl.DateTimeFormat("fr-FR", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      }).format(new Date(normalizedProfile.created_at))
    : `${phone} · ${country}`;

  return (
    <AppShell>
      <section className="cy-profile-page">
        <div className="cy-profile-hero">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="" className="cy-profile-hero-photo" />
          ) : null}
          <div className="cy-profile-hero-tint" />
          <CardLineArtwork />
          <button
            type="button"
            className="cy-profile-close"
            onClick={() => router.push("/dashboard")}
            aria-label="Fermer le profil"
          >
            <X size={20} strokeWidth={2.4} />
          </button>
        </div>

        {loading ? (
          <div className="sp-page-loading" style={{ minHeight: 280 }}>
            <CyenooLoader size={54} />
          </div>
        ) : (
          <>
            <div className="cy-profile-identity">
              <label className="cy-profile-avatar-btn" title="Changer la photo de profil">
                <div className="cy-profile-avatar">
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrl}
                      alt="Photo de profil"
                      onError={() =>
                        setProfile((p: any) =>
                          p ? { ...(Array.isArray(p) ? p[0] : p), avatar_url: "" } : p
                        )
                      }
                    />
                  ) : (
                    <UserIcon size={40} strokeWidth={1.7} />
                  )}
                </div>
                <span className="cy-profile-verified-dot" aria-label="Compte vérifié">
                  <Check size={14} strokeWidth={3} />
                </span>
                <input type="file" accept="image/*" onChange={uploadAvatar} disabled={uploading} />
              </label>

              <h1>{fullName}</h1>
              <p>{createdLabel}</p>

              <label className="cy-profile-photo-hint" style={{ cursor: "pointer" }}>
                <Camera size={13} strokeWidth={2.2} />
                <span>{uploading ? "Mise à jour…" : "Modifier la photo"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={uploadAvatar}
                  disabled={uploading}
                  style={{ display: "none" }}
                />
              </label>
            </div>

            <div className="cy-menu-list" role="navigation" aria-label="Menu profil">
              <button
                type="button"
                className="cy-menu-row"
                onClick={() => router.push("/receive")}
              >
                <span className="cy-menu-row-icon">
                  <QrCode size={21} strokeWidth={2} />
                </span>
                <span className="cy-menu-row-text">
                  <strong>Mon QR Code Cyenoo</strong>
                  <small>
                    {normalizedProfile?.qr_code
                      ? `ID ${normalizedProfile.qr_code} · Réception directe sans escrow`
                      : "Afficher mon QR pour recevoir sans escrow"}
                  </small>
                </span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>

              <button
                type="button"
                className="cy-menu-row"
                onClick={() => router.push("/security")}
              >
                <span className="cy-menu-row-icon">
                  <Fingerprint size={21} strokeWidth={2} />
                </span>
                <span className="cy-menu-row-text">
                  <strong>Sécurité &amp; Biométrie</strong>
                  <small>
                    {security?.biometric_enabled
                      ? "Biométrie et PIN 6 chiffres actifs"
                      : "Configurer la biométrie obligatoire"}
                  </small>
                </span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>

              <button
                type="button"
                className="cy-menu-row"
                onClick={() => router.push("/notifications")}
              >
                <span className="cy-menu-row-icon">
                  <Bell size={21} strokeWidth={2} />
                </span>
                <span className="cy-menu-row-text">
                  <strong>Notifications</strong>
                </span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>

              <button
                type="button"
                className="cy-menu-row"
                onClick={() => router.push("/support")}
              >
                <span className="cy-menu-row-icon">
                  <LifeBuoy size={21} strokeWidth={2} />
                </span>
                <span className="cy-menu-row-text">
                  <strong>Support &amp; Aide</strong>
                </span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>

              <button
                type="button"
                className="cy-menu-row"
                onClick={() => router.push("/feedback")}
              >
                <span className="cy-menu-row-icon">
                  <MessageSquare size={21} strokeWidth={2} />
                </span>
                <span className="cy-menu-row-text">
                  <strong>Donner mon avis</strong>
                </span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>

              <button
                type="button"
                className="cy-menu-row"
                onClick={() => router.push("/settings")}
                style={{ borderBottom: 0 }}
              >
                <span className="cy-menu-row-icon">
                  <Settings size={21} strokeWidth={2} />
                </span>
                <span className="cy-menu-row-text">
                  <strong>Paramètres</strong>
                </span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>
            </div>

            <div className="cy-profile-isolated-actions">
              <button
                type="button"
                className="cy-isolated-item"
                onClick={() => window.dispatchEvent(new Event("cyenoo-lock-app"))}
              >
                <span className="cy-menu-row-icon">
                  <Lock size={20} strokeWidth={2} />
                </span>
                <span>Verrouiller l&apos;application</span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>

              <button
                type="button"
                className="cy-isolated-item danger"
                onClick={() => void logout()}
                disabled={biometricBusy}
              >
                <span className="cy-menu-row-icon rose">
                  <LogOut size={20} strokeWidth={2} />
                </span>
                <span>{biometricBusy ? "Vérification…" : "Se déconnecter"}</span>
                <span className="cy-menu-chevron">
                  <ChevronRight size={18} strokeWidth={2.2} />
                </span>
              </button>
            </div>

            {error && (
              <div style={{ padding: "0 18px" }}>
                <p className="sp-form-error" role="alert">
                  {error}
                </p>
              </div>
            )}

            <p className="cy-profile-version">Version Cyenoo 2.0</p>
          </>
        )}
      </section>
    </AppShell>
  );
}
