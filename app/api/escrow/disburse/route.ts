import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import {
  getServerEscrowMemory,
  hmacSign,
  normalizeOperator,
  normalizePhoneE164,
} from "@/lib/server/escrowEngine";

/**
 * Outgoing seller Mobile Money payout (Flooz / Mixx by Yas) triggered ONLY on:
 * - Buyer confirmation ("Confirmer réception et libérer le paiement")
 * - 72h auto-release after shipment
 * - Admin dispute decision ("Transférer vers le numéro du vendeur")
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const commandeId = String(body.commande_id || "").trim();
    const sellerPhone = normalizePhoneE164(String(body.vendeur_telephone || ""));
    const operateur = normalizeOperator(String(body.vendeur_operateur || ""));
    const montantTotal = Math.round(Number(body.montant_total || 0));
    const commissionPct = Number(body.commission_percent ?? 3);

    if (!commandeId || !sellerPhone || !/^\+\d{8,15}$/.test(sellerPhone)) {
      return NextResponse.json(
        { error: "Numéro de retrait Mobile Money du vendeur requis (Flooz ou Mixx by Yas)." },
        { status: 400 }
      );
    }
    if (!operateur) {
      return NextResponse.json(
        { error: "Opérateur de retrait invalide (Flooz ou Mixx by Yas requis)." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(montantTotal) || montantTotal <= 0) {
      return NextResponse.json({ error: "Montant invalide." }, { status: 400 });
    }

    const commission = Math.round((montantTotal * commissionPct) / 100);
    const montantVendeur = Math.max(0, montantTotal - commission);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseAdmin =
      supabaseUrl && serviceKey ? createSupabaseAdmin(supabaseUrl, serviceKey) : null;

    const mem = getServerEscrowMemory();
    const existing = mem.disbursements.get(commandeId);
    if (existing) {
      return NextResponse.json({
        success: true,
        already_disbursed: true,
        payout_reference: existing.payout_reference,
        commission,
        montant_vendeur: montantVendeur,
        vendeur_telephone: existing.phone,
        vendeur_operateur: existing.operator,
      });
    }
    if (supabaseAdmin) {
      const { data: dbExisting } = await supabaseAdmin
        .from("disbursements")
        .select("*")
        .eq("commande_id", commandeId)
        .maybeSingle();
      if (dbExisting) {
        return NextResponse.json({
          success: true,
          already_disbursed: true,
          payout_reference: dbExisting.payout_reference,
          commission: Number(dbExisting.commission ?? commission),
          montant_vendeur: Number(dbExisting.amount ?? montantVendeur),
          vendeur_telephone: dbExisting.phone,
          vendeur_operateur: dbExisting.operator,
        });
      }
    }

    const payoutReference = `DISB-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const cinetpayApiKey = process.env.CINETPAY_APIKEY;
    const cinetpayPassword = process.env.CINETPAY_API_PASSWORD;
    const fedapaySecret = process.env.FEDAPAY_SECRET_KEY;

    let providerUsed: "cinetpay" | "fedapay" | "sandbox_disburse" = "sandbox_disburse";

    if (fedapaySecret) {
      providerUsed = "fedapay";
      const base =
        process.env.FEDAPAY_ENV === "live"
          ? "https://api.fedapay.com/v1"
          : "https://sandbox-api.fedapay.com/v1";
      const payoutRes = await fetch(`${base}/payouts`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${fedapaySecret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: montantVendeur,
          currency: { iso: "XOF" },
          mode: operateur === "Flooz (Moov)" ? "moov_tg" : "togocel",
          customer: {
            phone_number: {
              number: sellerPhone,
              country: "TG",
            },
          },
          custom_metadata: {
            commande_id: commandeId,
            payout_reference: payoutReference,
          },
        }),
      }).catch(() => null);
      if (payoutRes && !payoutRes.ok) {
        return NextResponse.json(
          { error: "Échec du transfert FedaPay vers le numéro du vendeur." },
          { status: 502 }
        );
      }
    } else if (cinetpayApiKey && cinetpayPassword) {
      providerUsed = "cinetpay";
      const loginRes = await fetch("https://client.cinetpay.com/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          apikey: cinetpayApiKey,
          password: cinetpayPassword,
          lang: "fr",
        }),
      }).catch(() => null);
      const loginJson = await loginRes?.json().catch(() => ({}));
      const token = loginJson?.data?.token;
      if (!token) {
        return NextResponse.json({ error: "Authentification CinetPay Transfer échouée." }, { status: 502 });
      }
      const digits = sellerPhone.replace(/^\+/, "");
      const prefix = digits.slice(0, 3);
      const local = digits.slice(3);
      const paymentMethod = operateur === "Flooz (Moov)" ? "MOOVTG" : "TMONEYTG";
      const transferRes = await fetch(
        "https://client.cinetpay.com/v1/transfer/money/send/contact?lang=fr",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            token,
            data: JSON.stringify([
              {
                prefix,
                phone: local,
                amount: montantVendeur,
                client_transaction_id: payoutReference,
                payment_method: paymentMethod,
              },
            ]),
          }),
        }
      ).catch(() => null);
      const transferJson = await transferRes?.json().catch(() => ({}));
      if (transferJson?.code !== 0) {
        return NextResponse.json(
          { error: "Échec du transfert CinetPay vers le numéro Mobile Money du vendeur." },
          { status: 502 }
        );
      }
    }

    mem.disbursements.set(commandeId, {
      payout_reference: payoutReference,
      amount: montantVendeur,
      phone: sellerPhone,
      operator: operateur,
      created_at: new Date().toISOString(),
    });

    const signature = hmacSign(`${commandeId}:${payoutReference}:${montantVendeur}:${sellerPhone}`);

    return NextResponse.json({
      success: true,
      payout_reference: payoutReference,
      payout_status: "ENVOYE",
      provider: providerUsed,
      commande_id: commandeId,
      commission,
      montant_vendeur: montantVendeur,
      vendeur_telephone: sellerPhone,
      vendeur_operateur: operateur,
      signature,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur de transfert vendeur." },
      { status: 500 }
    );
  }
}
