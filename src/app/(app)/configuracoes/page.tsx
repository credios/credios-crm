import { Activity, ArrowRight, Building2, Calculator, Compass, ListChecks, MessageSquare, Route, ShieldCheck, Target, Users, Workflow } from "lucide-react";
import Link from "next/link";

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const SECTIONS = [
  {
    href: "/configuracoes/usuarios",
    title: "Usuários",
    description:
      "Convidar novos consultores, mudar perfis, desativar ou excluir contas.",
    icon: Users,
  },
  {
    href: "/configuracoes/roteamento",
    title: "Regras de roteamento",
    description:
      "Distribuir leads automaticamente conforme valor, origem, UF e outras condições.",
    icon: Route,
  },
  {
    href: "/configuracoes/mensagens",
    title: "Templates de mensagens",
    description:
      "Editar o playbook que aparece dentro de cada lead, com variáveis e ordem.",
    icon: MessageSquare,
  },
  {
    href: "/configuracoes/cadencias",
    title: "Cadências de follow-up",
    description:
      "O playbook executável da Mesa: passos, dias, ligações obrigatórias e frases de energia por estágio.",
    icon: ListChecks,
  },
  {
    href: "/configuracoes/simulacao",
    title: "Simulação — faixas da proposta",
    description:
      "Faixas de taxa (pós e pré), prazos e parâmetros do PDF de proposta gerado com 1 clique no lead.",
    icon: Calculator,
  },
  {
    href: "/configuracoes/simulacao-condominio",
    title: "Simulação — condomínios",
    description:
      "Taxa por prazo, IOF, validade e faixa de valor da simulação em PDF que os parceiros geram no portal.",
    icon: Building2,
  },
  {
    href: "/configuracoes/status",
    title: "Status do funil",
    description:
      "Criar, renomear, reordenar ou desativar status. Lead em status removido cai no anterior.",
    icon: Workflow,
  },
  {
    href: "/configuracoes/tracking",
    title: "Tracking de origem",
    description:
      "Catálogo de fontes (channel × source), aliases e quarantine de leads com origem desconhecida.",
    icon: Compass,
  },
  {
    href: "/configuracoes/google-ads",
    title: "Conversões Google Ads",
    description:
      "Acompanhar as conversões offline enviadas ao Google Ads (qualificado e fechado), status de envio e falhas.",
    icon: Target,
  },
  {
    href: "/configuracoes/whatsapp",
    title: "Saúde do WhatsApp",
    description:
      "Métricas da Heloísa em tempo real: proativos enviados, taxa de entrega, falhas e respostas dos clientes.",
    icon: Activity,
  },
  {
    href: "/audit",
    title: "Auditoria",
    description:
      "Trilha de eventos do sistema (LGPD): quem fez o quê, e quando.",
    icon: ShieldCheck,
  },
];

export default function ConfiguracoesIndexPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-[-0.02em]">
          Configurações
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Restrito a administradores.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.href} href={s.href} className="group/setting block">
              <Card className="h-full transition-all duration-base hover:shadow-elev-md hover:ring-foreground/15">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50 text-primary dark:bg-blue-950/40">
                      <Icon className="size-4" strokeWidth={1.75} />
                    </div>
                    <ArrowRight
                      className="size-4 text-muted-foreground transition-all duration-fast group-hover/setting:translate-x-0.5 group-hover/setting:text-primary"
                      strokeWidth={1.75}
                    />
                  </div>
                  <CardTitle className="text-base">{s.title}</CardTitle>
                  <CardDescription className="leading-relaxed">
                    {s.description}
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
