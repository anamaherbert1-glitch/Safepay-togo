"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";

export default function WithdrawDisabledPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/wallet");
  }, [router]);

  return (
    <AppShell>
      <section className="sp-page">
        <section className="sp-section-card sp-empty-list">
          <div className="sp-empty-icon">
            <ShieldCheck size={24} strokeWidth={2} />
          </div>
          <strong>Retrait manuel désactivé</strong>
          <span>
            En mode Escrow Cyenoo, les fonds sont versés automatiquement vers le numéro Flooz ou Mixx by Yas du vendeur dès que l&apos;acheteur valide la réception.
          </span>
          <button type="button" className="safepay-primary" onClick={() => router.replace("/wallet")}>
            Retour au portefeuille
          </button>
        </section>
      </section>
    </AppShell>
  );
}
