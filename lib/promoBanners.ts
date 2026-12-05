export type PromoBanner = {
  id: string;
  title: string;
  subtitle: string;
  image_url: string;
  href?: string;
  active: boolean;
  sort_order: number;
  created_at: string;
};

export const PROMO_BANNERS_STORAGE_KEY = "cyenoo-promo-banners-v1";
export const PROMO_BANNERS_EVENT = "cyenoo-banners-updated";

export const DEFAULT_PROMO_BANNERS: PromoBanner[] = [
  {
    id: "promo-1",
    title: "Transferts instantanés",
    subtitle: "Envoyez vers Mixx by Yas & Moov Money en quelques secondes",
    image_url: "/banners/promo_instant.jpg",
    href: "/transactions/new",
    active: true,
    sort_order: 1,
    created_at: "2026-12-01T09:00:00.000Z",
  },
  {
    id: "promo-2",
    title: "Protection Escrow intégrée",
    subtitle: "Vos fonds restent sécurisés jusqu'à confirmation de livraison",
    image_url: "/banners/promo_escrow.jpg",
    href: "/transactions",
    active: true,
    sort_order: 2,
    created_at: "2026-12-02T09:00:00.000Z",
  },
  {
    id: "promo-3",
    title: "Encaissez en toute confiance",
    subtitle: "Rechargez et gérez vos ventes Mobile Money sans friction",
    image_url: "/banners/promo_merchant.jpg",
    href: "/wallet/deposit",
    active: true,
    sort_order: 3,
    created_at: "2026-12-03T09:00:00.000Z",
  },
];

export function loadPromoBanners(onlyActive = false): PromoBanner[] {
  if (typeof window === "undefined") {
    return onlyActive ? DEFAULT_PROMO_BANNERS.filter((b) => b.active) : DEFAULT_PROMO_BANNERS;
  }
  try {
    const raw = window.localStorage.getItem(PROMO_BANNERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sorted = [...parsed].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        return onlyActive ? sorted.filter((b) => b.active !== false) : sorted;
      }
    } else {
      window.localStorage.setItem(PROMO_BANNERS_STORAGE_KEY, JSON.stringify(DEFAULT_PROMO_BANNERS));
    }
  } catch {
    // ignore storage read errors
  }
  return onlyActive ? DEFAULT_PROMO_BANNERS.filter((b) => b.active) : DEFAULT_PROMO_BANNERS;
}

export function savePromoBanners(banners: PromoBanner[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROMO_BANNERS_STORAGE_KEY, JSON.stringify(banners));
    window.dispatchEvent(new CustomEvent(PROMO_BANNERS_EVENT, { detail: banners }));
  } catch {
    // ignore storage quota errors
  }
}

export function addPromoBanner(input: {
  title: string;
  subtitle?: string;
  image_url: string;
  href?: string;
}): PromoBanner[] {
  const existing = loadPromoBanners(false);
  const next: PromoBanner[] = [
    ...existing,
    {
      id: `promo-${Date.now()}`,
      title: input.title.trim() || "Nouvelle offre",
      subtitle: input.subtitle?.trim() || "",
      image_url: input.image_url.trim(),
      href: input.href?.trim() || "/transactions/new",
      active: true,
      sort_order: existing.length + 1,
      created_at: new Date().toISOString(),
    },
  ];
  savePromoBanners(next);
  return next;
}

export function togglePromoBanner(id: string): PromoBanner[] {
  const next = loadPromoBanners(false).map((b) =>
    b.id === id ? { ...b, active: !b.active } : b
  );
  savePromoBanners(next);
  return next;
}

export function deletePromoBanner(id: string): PromoBanner[] {
  const next = loadPromoBanners(false).filter((b) => b.id !== id);
  savePromoBanners(next);
  return next;
}

export function updatePromoBanner(
  id: string,
  patch: Partial<Pick<PromoBanner, "title" | "subtitle" | "image_url" | "href" | "active">>
): PromoBanner[] {
  const next = loadPromoBanners(false).map((b) => (b.id === id ? { ...b, ...patch } : b));
  savePromoBanners(next);
  return next;
}

export function movePromoBanner(id: string, direction: "up" | "down"): PromoBanner[] {
  const list = [...loadPromoBanners(false)];
  const idx = list.findIndex((b) => b.id === id);
  if (idx < 0) return list;
  const swapWith = direction === "up" ? idx - 1 : idx + 1;
  if (swapWith < 0 || swapWith >= list.length) return list;
  [list[idx], list[swapWith]] = [list[swapWith], list[idx]];
  const reordered = list.map((b, i) => ({ ...b, sort_order: i + 1 }));
  savePromoBanners(reordered);
  return reordered;
}
