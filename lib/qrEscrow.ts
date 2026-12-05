export type CyenooQrPayload =
  | {
      type: "cyenoo_pay";
      seller_phone: string;
      seller_name?: string;
      seller_operator: "Flooz (Moov)" | "Mixx by Yas (Togocel)";
      amount?: number;
      description?: string;
    }
  | {
      type: "cyenoo_order";
      tx_id: string;
      commande_id: string;
      buyer_phone?: string;
      seller_phone: string;
      seller_operator: string;
      amount: number;
      description: string;
    };

export function encodeCyenooQr(payload: CyenooQrPayload): string {
  return `CYENOO1:${JSON.stringify(payload)}`;
}

export function decodeCyenooQr(raw: string): CyenooQrPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const jsonPart = trimmed.startsWith("CYENOO1:") ? trimmed.slice("CYENOO1:".length) : trimmed;
    const parsed = JSON.parse(jsonPart) as Partial<CyenooQrPayload>;
    if (parsed?.type === "cyenoo_pay" && typeof parsed.seller_phone === "string") {
      return {
        type: "cyenoo_pay",
        seller_phone: parsed.seller_phone,
        seller_name: typeof parsed.seller_name === "string" ? parsed.seller_name : undefined,
        seller_operator:
          parsed.seller_operator === "Flooz (Moov)" ? "Flooz (Moov)" : "Mixx by Yas (Togocel)",
        amount: typeof parsed.amount === "number" && parsed.amount > 0 ? parsed.amount : undefined,
        description: typeof parsed.description === "string" ? parsed.description : undefined,
      };
    }
    if (
      parsed?.type === "cyenoo_order" &&
      typeof parsed.tx_id === "string" &&
      typeof parsed.commande_id === "string" &&
      typeof parsed.seller_phone === "string"
    ) {
      return {
        type: "cyenoo_order",
        tx_id: parsed.tx_id,
        commande_id: parsed.commande_id,
        buyer_phone: typeof parsed.buyer_phone === "string" ? parsed.buyer_phone : undefined,
        seller_phone: parsed.seller_phone,
        seller_operator:
          typeof parsed.seller_operator === "string"
            ? parsed.seller_operator
            : "Mixx by Yas (Togocel)",
        amount: Number(parsed.amount || 0),
        description: typeof parsed.description === "string" ? parsed.description : "Commande Cyenoo",
      };
    }
  } catch {
    // Also accept plain phone number QR codes
    if (/^\+?\d{8,15}$/.test(trimmed.replace(/\s/g, ""))) {
      return {
        type: "cyenoo_pay",
        seller_phone: trimmed.replace(/\s/g, ""),
        seller_operator: "Mixx by Yas (Togocel)",
      };
    }
  }
  return null;
}

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
