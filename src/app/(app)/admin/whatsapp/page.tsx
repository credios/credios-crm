import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { LeadsSections } from "@/components/shared/secoes";
import { CaixaWhatsapp } from "@/components/whatsapp-inbox/caixa-whatsapp";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { contarEsperandoPorNumero, listarConversas } from "@/lib/whatsapp/inbox/consultas";
import { NUMERO_PRINCIPAL, numerosDaCaixa } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida } from "@/lib/whatsapp/inbox/regras";
import { ETAPA_CONVERSA_LABEL, SITUACAO_CONVERSA_LABEL } from "@/lib/whatsapp/parceiros";

// Caixa de entrada do WhatsApp da Credios — só admin (owner, 04/12/2026).
// Conversas do número da Heloísa (leads e números sem cadastro), ao vivo, com
// resposta pelo próprio número dentro da janela de 24h do Meta; e os números de
// consultores configurados (WHATSAPP_NUMEROS_MONITORADOS), em que só o dono
// responde: para os outros é só leitura.
export const dynamic = "force-dynamic";

// ?c=<8 últimos dígitos>: abre direto essa conversa no número da Heloísa. É o
// endereço dos e-mails, dos alertas e da ficha do parceiro.
type Props = { searchParams: Promise<{ c?: string | string[] }> };

export default async function WhatsappPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const { c } = await searchParams;
  const [inicial, esperando] = await Promise.all([
    listarConversas({ numero: NUMERO_PRINCIPAL, filtro: "todas" }).catch((e) => {
      console.error("[whatsapp/inbox] lista inicial falhou:", e);
      return null;
    }),
    contarEsperandoPorNumero()
      .then((r) => r.porNumero)
      .catch(() => ({}) as Record<string, number>),
  ]);

  return (
    <>
      <PageWidth width="full" />
      <PageHeader title="WhatsApp" tabs={<LeadsSections />} />
      <CaixaWhatsapp
        inicial={inicial}
        esperandoInicial={esperando}
        numeros={numerosDaCaixa(user.email)}
        chaveInicial={typeof c === "string" && ehChaveValida(c) ? c : null}
        rotulosParceiro={{ etapa: ETAPA_CONVERSA_LABEL, situacao: SITUACAO_CONVERSA_LABEL }}
        usuarioNome={user.nome}
        agoraServidor={new Date().toISOString()}
      />
    </>
  );
}
