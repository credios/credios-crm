import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { preAnaliseAutomatica } from "@/lib/pre-analise/gerar";
import { ehCgi } from "@/lib/produtos";
import { isSystemTerminal } from "@/lib/status/canonical";
import { assistenteDisponivel, desligarAssistente, ligarAssistente } from "@/lib/whatsapp/assistente/estado";
import { LIMITE_ORIENTACAO } from "@/lib/whatsapp/assistente/limites";
import { comecarAssistente } from "@/lib/whatsapp/assistente/responder";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { responderPeloProprioNumero } from "@/lib/whatsapp/inbox/enviar";
import { leadDaConversa } from "@/lib/whatsapp/inbox/ficha";
import { NUMERO_PRINCIPAL, numeroParaEnviar } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida, LIMITE_TEXTO, normalizarTexto } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

const corpo = z.object({
  numero: z.string().max(40),
  ligado: z.boolean(),
  orientacao: z.string().max(LIMITE_ORIENTACAO).optional(),
  /** Sai agora, pelo número dele, antes de o assistente assumir. */
  mensagem: z.object({ texto: z.string().max(LIMITE_TEXTO), clientId: z.uuid() }).optional(),
});

// Ligou com mensagem do cliente esperando: a resposta sai logo depois (lê
// documentos e chama a IA).
export const maxDuration = 300;

/**
 * POST /api/admin/whatsapp/conversas/[chave]/assistente  { numero, ligado, orientacao?, mensagem? }
 * Liga ou desliga o assistente que responde em nome de quem está usando, pelo
 * número DELE, só nesta conversa. Nunca no número da Heloísa nem no de outra pessoa.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;
  const { user } = acesso;

  const { chave } = await params;
  if (!ehChaveValida(chave)) {
    return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  }
  const parsed = corpo.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: `A orientação pode ter até ${LIMITE_ORIENTACAO} caracteres.` },
      { status: 400 },
    );
  }
  const numero = numeroParaEnviar(parsed.data.numero, user.email);
  if (!numero || numero.id === NUMERO_PRINCIPAL) {
    return NextResponse.json({ error: "O assistente só responde pelo seu próprio número." }, { status: 403 });
  }
  const recusar = (error: string) => NextResponse.json({ error }, { status: 422 });

  try {
    let leadId: string | null = null;
    if (parsed.data.ligado) {
      if (!assistenteDisponivel()) return recusar("O assistente está desativado no sistema.");
      const lead = await leadDaConversa(chave, user.id);
      if (!lead) return recusar("Crie o lead desta conversa antes: o assistente usa os dados do cadastro.");
      if (!ehCgi(lead)) return recusar("O assistente atende só crédito com garantia de imóvel.");
      if (isSystemTerminal(lead.status)) return recusar("Este lead está encerrado. Reabra antes de ligar o assistente.");
      if (await contatoBloqueado(lead.whatsapp)) return recusar("Este cliente pediu para não receber mensagens.");
      leadId = lead.id;
      const abertura = parsed.data.mensagem && normalizarTexto(parsed.data.mensagem.texto);
      if (parsed.data.mensagem && abertura) {
        const r = await responderPeloProprioNumero({
          numero: numero.id,
          chave,
          texto: abertura,
          clientId: parsed.data.mensagem.clientId,
          usuario: { id: user.id },
          abertura: { whatsappDoLead: lead.whatsapp },
        });
        // Não saiu: nada foi ligado, e a tela mostra o motivo.
        if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status });
      }
      await ligarAssistente({
        numero: numero.id,
        chave,
        leadId,
        orientacao: (parsed.data.orientacao ?? "").replace(/\s+/g, " ").trim(),
        usuario: { id: user.id, nome: user.nome },
      });
      after(async () => {
        try {
          const r = await comecarAssistente(numero.id, chave);
          if (r) await preAnaliseAutomatica(r.preAnalise);
        } catch (e) {
          console.error("[assistente] começar falhou:", e);
        }
      });
    } else {
      await desligarAssistente({ numero: numero.id, chave, usuario: { id: user.id, nome: user.nome } });
    }
    after(() =>
      logAction(
        null,
        user.id,
        parsed.data.ligado ? "whatsapp_assistente_ligado" : "whatsapp_assistente_desligado",
        leadId ? "lead" : "whatsapp_conversa",
        leadId,
        { numero: numero.id, chave },
        extractRequestMeta(request),
      ),
    );
    return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
  } catch (e) {
    console.error("[assistente] liga/desliga falhou:", e);
    return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
  }
}
