"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import {
  DEFAULT_PROMO_BANNERS,
  PROMO_BANNERS_EVENT,
  PROMO_BANNERS_STORAGE_KEY,
  type PromoBanner,
  loadPromoBanners,
} from "@/lib/promoBanners";

export function PromoCarousel({ en = false }: { en?: boolean }) {
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [banners, setBanners] = useState<PromoBanner[]>(() =>
    DEFAULT_PROMO_BANNERS.filter((b) => b.active)
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const pausedRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      const active = loadPromoBanners(true);
      setBanners(active);
      setActiveIndex((idx) => (active.length ? Math.min(idx, active.length - 1) : 0));
    };
    sync();

    const onCustom = () => sync();
    const onStorage = (e: StorageEvent) => {
      if (e.key === PROMO_BANNERS_STORAGE_KEY) sync();
    };
    window.addEventListener(PROMO_BANNERS_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PROMO_BANNERS_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      if (pausedRef.current || !trackRef.current) return;
      setActiveIndex((prev) => {
        const next = (prev + 1) % banners.length;
        const el = trackRef.current;
        if (el) {
          el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
        }
        return next;
      });
    }, 5200);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  if (!banners.length) return null;

  function goTo(index: number) {
    const wrapped = (index + banners.length) % banners.length;
    setActiveIndex(wrapped);
    if (trackRef.current) {
      trackRef.current.scrollTo({ left: wrapped * trackRef.current.clientWidth, behavior: "smooth" });
    }
  }

  function onScroll() {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeIndex && idx >= 0 && idx < banners.length) {
      setActiveIndex(idx);
    }
  }

  return (
    <section
      className="sp-promo-wrap"
      aria-label={en ? "Promotions" : "Offres et actualités"}
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
      onTouchStart={() => {
        pausedRef.current = true;
      }}
      onTouchEnd={() => {
        pausedRef.current = false;
      }}
    >
      <div className="sp-promo-viewport">
        <div
          ref={trackRef}
          className="sp-promo-track"
          onScroll={onScroll}
          role="region"
          aria-roledescription="carousel"
        >
          {banners.map((banner) => {
            const broken = !!failedImages[banner.id] || !banner.image_url;
            return (
              <button
                key={banner.id}
                type="button"
                className="sp-promo-slide"
                onClick={() => banner.href && router.push(banner.href)}
                aria-label={banner.title}
              >
                {broken ? (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      background: "linear-gradient(135deg, #0284c7 0%, #1d4ed8 100%)",
                      display: "grid",
                      placeItems: "center",
                      color: "rgba(255,255,255,0.28)",
                    }}
                  >
                    <Sparkles size={44} strokeWidth={1.6} aria-hidden="true" />
                  </div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={banner.image_url}
                    alt={banner.title}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, [banner.id]: true }))}
                  />
                )}
                {(banner.title || banner.subtitle) && (
                  <div className="sp-promo-scrim">
                    {banner.title && <strong>{banner.title}</strong>}
                    {banner.subtitle && <span>{banner.subtitle}</span>}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {banners.length > 1 && (
          <>
            <button
              type="button"
              className="sp-promo-nav prev"
              onClick={() => goTo(activeIndex - 1)}
              aria-label={en ? "Previous slide" : "Image précédente"}
            >
              <ChevronLeft size={18} strokeWidth={2.4} />
            </button>
            <button
              type="button"
              className="sp-promo-nav next"
              onClick={() => goTo(activeIndex + 1)}
              aria-label={en ? "Next slide" : "Image suivante"}
            >
              <ChevronRight size={18} strokeWidth={2.4} />
            </button>
          </>
        )}
      </div>

      {banners.length > 1 && (
        <div className="sp-promo-dots" role="tablist" aria-label={en ? "Slides" : "Diapositives"}>
          {banners.map((b, i) => (
            <button
              key={b.id}
              type="button"
              role="tab"
              aria-selected={i === activeIndex}
              aria-label={`${b.title || "Slide"} ${i + 1}`}
              className={`sp-promo-dot${i === activeIndex ? " active" : ""}`}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
