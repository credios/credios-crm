import { after, NextResponse, type NextRequest } from "next/server";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { assistenteDaTela, desligarAssistente } from "@/lib/whatsapp/assistente/estado";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { leadsDaChave, listarConversas, listarMensagens } from "@/lib/whatsapp/inbox/consultas";
import { excluirConversa } from "@/lib/whatsapp/inbox/enviar";
import { NUMERO_PRINCIPAL, numeroDaCaixa } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

/**
 * GET /api/admin/whatsapp/conversas/[chave]?numero=&antes=<cursor>
 * Cabeçalho da conversa + página de mensagens (as mais novas; `antes` pagina
 * para trás). Com `antes` só vêm as mensagens.
 */
export async function GET(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { chave } = await params;
  if (!ehChaveValida(chave)) {
    return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  }
  const url = new URL(request.url);
  const numero = numeroDaCaixa(url.searchParams.get("numero"), acesso.user.email);
  const antes = url.searchParams.get("antes");

  try {
    const leads = await leadsDaChave(chave);
    const leadIds = leads.map((l) => l.id);
    if (antes) {
      const pagina = await listarMensagens(chave, leadIds, { numero: numero.id, cursor: antes });
      return NextResponse.json(pagina, { headers: SEM_CACHE });
    }
    // O assistente é só do número de quem está usando.
    const meuNumero = numero.id !== NUMERO_PRINCIPAL && !numero.somenteLeitura;
    const [resumo, pagina, assistente] = await Promise.all([
      listarConversas({ numero: numero.id, chave }),
      listarMensagens(chave, leadIds, { numero: numero.id }),
      meuNumero ? assistenteDaTela(numero.id, chave) : null,
    ]);
    const conversa = resumo.conversas[0] ?? null;
    if (!conversa) {
      return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
    }
    return NextResponse.json(
      { conversa, leads, numero: numero.id, somenteLeitura: numero.somenteLeitura, assistente, ...pagina },
      { headers: SEM_CACHE },
    );
  } catch (e) {
    console.error("[whatsapp/inbox] conversa falhou:", e);
    return NextResponse.json({ error: "Não foi possível abrir a conversa." }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/whatsapp/conversas/[chave]?numero=
 * Exclui a conversa da caixa de entrada (ver `excluirConversa`): mensagens de
 * número sem cadastro e de número acompanhado são apagadas de vez; as de lead
 * continuam na ficha do lead. Não dá para desfazer.
 */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { chave } = await params;
  if (!ehChaveValida(chave)) {
    return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  }
  const numero = numeroDaCaixa(new URL(request.url).searchParams.get("numero"));
  try {
    // Conversa excluída não pode seguir sendo respondida sozinha.
    if (numero.id !== NUMERO_PRINCIPAL) {
      await desligarAssistente({ numero: numero.id, chave, usuario: { id: acesso.user.id, nome: acesso.user.nome } });
    }
    const { apagadas } = await excluirConversa(numero.id, chave);
    after(() =>
      logAction(
        null,
        acesso.user.id,
        "whatsapp_conversa_excluida",
        "whatsapp_conversa",
        null,
        { numero: numero.id, chave, mensagensApagadas: apagadas },
        extractRequestMeta(request),
      ),
    );
    return NextResponse.json({ ok: true, apagadas }, { headers: SEM_CACHE });
  } catch (e) {
    console.error("[whatsapp/inbox] excluir conversa falhou:", e);
    return NextResponse.json({ error: "Não foi possível excluir a conversa." }, { status: 500 });
  }
}
