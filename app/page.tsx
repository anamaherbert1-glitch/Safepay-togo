"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import InstallAppButton from "@/components/InstallAppButton";
import { AmbientArtwork, CardLineArtwork } from "@/components/ui/AmbientArtwork";

type Phase = "intro" | "ready";

function CyenooMark({ size = 72 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <ellipse
        cx="60"
        cy="68"
        rx="46"
        ry="16"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="3.5"
        transform="rotate(-26 60 68)"
      />
      <path
        d="M82 26c-20-12-48-8-60 12-13 20-9 46 12 58 18 11 42 9 56-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="15"
        strokeLinecap="round"
      />
      <rect x="46" y="58" width="10" height="20" rx="2.5" fill="currentColor" />
      <rect x="59" y="48" width="10" height="30" rx="2.5" fill="currentColor" />
      <rect x="72" y="38" width="10" height="40" rx="2.5" fill="currentColor" />
      <rect x="85" y="28" width="10" height="50" rx="2.5" fill="currentColor" />
    </svg>
  );
}

export default function Home() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("intro");
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(media.matches);
    if (media.matches) {
      setPhase("ready");
      return;
    }
    const t = window.setTimeout(() => setPhase("ready"), 2200);
    return () => window.clearTimeout(t);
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
        if (session?.user) {
          router.replace("/dashboard");
        }
      } catch {
        // show onboarding if no session
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  function skip() {
    setPhase("ready");
  }

  if (phase === "intro") {
    return (
      <main className="cy-splash" onClick={skip} role="presentation">
        <AmbientArtwork />
        <div className={`cy-splash-stage ${reduceMotion ? "static" : ""}`}>
          <div className="cy-logo-plate" aria-hidden="true">
            <CardLineArtwork />
            <CyenooMark size={84} />
          </div>
          <strong className="cy-splash-wordmark">Cyenoo</strong>
          <p className="cy-splash-hint">Touchez pour continuer</p>
        </div>
        <style>{`
          .cy-splash {
            position: relative;
            min-height: 100dvh;
            width: 100%;
            margin: 0;
            display: grid;
            place-items: center;
            background: var(--sp-bg);
            background-image: var(--sp-bg-wash);
            color: var(--sp-text);
            overflow: hidden;
            cursor: pointer;
          }
          .cy-splash-stage {
            position: relative;
            z-index: 1;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 18px;
            animation: cy-enter 2.2s cubic-bezier(.16,1,.3,1) forwards;
          }
          .cy-splash-stage.static { animation: none; opacity: 1; transform: none; }
          .cy-logo-plate {
            position: relative;
            overflow: hidden;
            width: 124px;
            height: 124px;
            border-radius: 28px;
            display: grid;
            place-items: center;
            background: var(--sp-blue-card-bg);
            border: 1.5px solid var(--sp-blue-card-border);
            color: var(--sp-blue-card-text);
          }
          .cy-splash-wordmark {
            font-size: 32px;
            font-weight: 700;
            letter-spacing: -0.03em;
            color: var(--sp-text);
          }
          .cy-splash-hint {
            margin: 0;
            font-size: 13px;
            font-weight: 500;
            color: var(--sp-muted);
          }
          @keyframes cy-enter {
            0% { opacity: 0; transform: translateY(8px); }
            20% { opacity: 1; transform: translateY(0); }
            85% { opacity: 1; transform: translateY(0); }
            100% { opacity: 0; transform: translateY(-6px); }
          }
          @media (prefers-reduced-motion: reduce) {
            .cy-splash-stage { animation: none !important; opacity: 1; transform: none; }
          }
        `}</style>
      </main>
    );
  }

  return (
    <main className="safepay-shell onboarding-screen cy-entry">
      <AmbientArtwork />
      <header className="onboarding-header">
        <div className="onboarding-logo">
          <span className="cy-brand-badge" aria-hidden="true">
            <CyenooMark size={24} />
          </span>
          <strong>Cyenoo</strong>
        </div>
      </header>
      <section className="onboarding-content" style={{ justifyContent: "center", gap: 24 }}>
        <div className="cy-entry-hero" aria-hidden="true">
          <div className="cy-entry-mark">
            <CardLineArtwork />
            <CyenooMark size={68} />
          </div>
        </div>
        <div className="onboarding-copy cy-entry-copy">
          <h1>Votre argent, en toute simplicité.</h1>
          <p>Envoyez et recevez de l&apos;argent à distance avec une protection intégrée.</p>
        </div>
        <div className="onboarding-actions">
          <Link href="/auth" className="safepay-primary onboarding-primary">
            Créer un compte
            <ArrowRight size={17} strokeWidth={2.2} aria-hidden="true" />
          </Link>
          <Link href="/login" className="onboarding-secondary">
            <LogIn size={17} strokeWidth={2.1} aria-hidden="true" />
            J&apos;ai déjà un compte
          </Link>
          <InstallAppButton />
        </div>
      </section>
      <style>{`
        .cy-brand-badge {
          display: grid;
          place-items: center;
          width: 40px;
          height: 40px;
          border-radius: 12px;
          border: 1.5px solid var(--sp-line-strong);
          background: var(--sp-card);
          color: var(--sp-text);
        }
        .cy-entry-hero { display: grid; place-items: center; }
        .cy-entry-mark {
          position: relative;
          overflow: hidden;
          width: 96px;
          height: 96px;
          border-radius: 24px;
          background: var(--sp-blue-card-bg);
          color: var(--sp-blue-card-text);
          display: grid;
          place-items: center;
          border: 1.5px solid var(--sp-blue-card-border);
        }
        .cy-entry-mark > svg:not(.cy-card-art) { position: relative; z-index: 1; }
      `}</style>
    </main>
  );
}
