import { PortalInvalido } from "@/components/portal/portal-invalido";
import { PortalPagina } from "@/components/portal/portal-pagina";
import { carregarPagina } from "@/lib/portal/pagina";
import { resolvePortalToken } from "@/lib/portal/token";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Seus documentos · Credios",
  description: "Envie os documentos da sua solicitação de crédito.",
  robots: { index: false, follow: false },
  // O endereço traz o acesso do cliente: não vaza para outros sites.
  referrer: "no-referrer",
};

type Props = { params: Promise<{ token: string }> };

export default async function PortalPage({ params }: Props) {
  const { token } = await params;
  const leadId = await resolvePortalToken(token);
  const dados = leadId ? await carregarPagina(leadId) : null;
  if (!dados) return <PortalInvalido />;
  return <PortalPagina token={token} dados={dados} />;
}
