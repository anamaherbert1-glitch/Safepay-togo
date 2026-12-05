"use client";

import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  FileText,
  History,
  LifeBuoy,
  Send,
  Settings,
  ShieldAlert,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";

const services = [
  {
    title: "Recharger",
    description: "Alimenter votre wallet via Mobile Money",
    color: "orange",
    href: "/wallet/deposit",
    Icon: ArrowDownLeft,
  },
  {
    title: "Retirer",
    description: "Transférer vers Mobile Money",
    color: "violet",
    href: "/wallet/withdraw",
    Icon: ArrowUpRight,
  },
  {
    title: "Envoyer",
    description: "Paiement ou transfert protégé",
    color: "green",
    href: "/transactions/new",
    Icon: Send,
  },
  {
    title: "Transactions",
    description: "Historique et suivi en cours",
    color: "blue",
    href: "/transactions",
    Icon: History,
  },
  {
    title: "Litiges",
    description: "Suivre vos demandes de médiation",
    color: "violet",
    href: "/disputes",
    Icon: ShieldAlert,
  },
  {
    title: "Factures",
    description: "Consulter vos reçus financiers",
    color: "blue",
    href: "/invoices",
    Icon: FileText,
  },
  {
    title: "Support",
    description: "Contacter l'équipe Cyenoo",
    color: "green",
    href: "/support",
    Icon: LifeBuoy,
  },
  {
    title: "Paramètres",
    description: "Thème, langue, devise et PIN",
    color: "blue",
    href: "/settings",
    Icon: Settings,
  },
] as const;

export default function ServicesPage() {
  const router = useRouter();
  return (
    <AppShell>
      <section className="sp-page">
        <div className="sp-page-head">
          <div>
            <h1 className="sp-title">Services</h1>
          </div>
        </div>

        <section className="sp-services-page">
          {services.map(({ title, description, color, href, Icon }) => (
            <button
              type="button"
              key={title}
              className="sp-service-card"
              onClick={() => router.push(href)}
            >
              <span className={`service-icon ${color}`}>
                <Icon size={21} strokeWidth={2.2} />
              </span>
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <ChevronRight size={18} strokeWidth={2.1} className="sp-muted" />
            </button>
          ))}
        </section>
      </section>
    </AppShell>
  );
}
