import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PropostaVisualizador } from "@/components/leads/proposta-visualizador";
import { getAppUser } from "@/lib/auth/get-app-user";
import { nomeArquivoProposta } from "@/lib/simulador/faixa-pdf";
import { propostaDoLead } from "@/lib/simulador/proposta-do-lead";

// Página própria (route group `(print)`, sem menu) da proposta em faixa,
// aberta em nova aba pelo diálogo da ficha. O PDF é gerado no servidor
// (GET /api/leads/[id]/proposta): sai igual em qualquer navegador e celular.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposta" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PropostaPage({ params, searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const sp = await searchParams;
  // `sid` é o nome antigo do parâmetro (abas e links já abertos).
  const numero = [sp.numero, sp.sid].find((v) => typeof v === "string") as string | undefined;

  const p = await propostaDoLead(user, id, numero ?? "");
  if (!p.ok) {
    if (p.status === 403) redirect("/sem-permissao");
    notFound();
  }

  return (
    <PropostaVisualizador
      leadId={id}
      cliente={p.sim.clientName}
      numero={p.sim.simulationId}
      arquivo={nomeArquivoProposta(p.sim)}
    />
  );
}
