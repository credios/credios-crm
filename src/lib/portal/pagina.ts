import "server-only";

import { asc, eq } from "drizzle-orm";

import { leadDocumentos, leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { situacaoDocumentos, type ArquivoSemLugar } from "@/lib/documentos/leitura";
import { CHAVE_OUTROS } from "@/lib/documentos/lista";
import { quemFala } from "@/lib/leads/numero-consultor";
import { montarAndamento, type Andamento } from "@/lib/piloto/andamento";
import { pilotoDaPagina } from "@/lib/piloto/pagina";
import {
  itemDoArquivo,
  montarPagina,
  perguntasDaLista,
  type BlocoPagina,
  type Pergunta,
} from "@/lib/portal/checklist";

export type ArquivoDaPagina = {
  id: string;
  /** Item da página em que o arquivo aparece. */
  item: string;
  nome: string;
  tamanho: number;
  /** Só o que o cliente mandou por aqui pode ser removido por aqui. */
  removivel: boolean;
  /** Mandado sem escolher o documento: a leitura ainda vai dizer qual é. */
  separando?: boolean;
  /** A leitura não achou o documento dele, e por quê. */
  semLugar?: ArquivoSemLugar["motivo"];
};

export type DadosDaPagina = {
  /** Hora do servidor (ms): ordena os arquivos pela escolha do cliente. */
  agora: number;
  primeiroNome: string;
  blocos: BlocoPagina[];
  perguntas: Pergunta[];
  arquivos: ArquivoDaPagina[];
  /** O caminho do pedido, para quem escolheu o atendimento por IA. */
  andamento: Andamento | null;
  /** Dúvidas primeiro com a Heloísa (o consultor é a segunda opção). */
  comHeloisa: boolean;
  /** Quem cuida do caso (nome e WhatsApp de trabalho). */
  consultor: { nome: string; numero: string } | null;
};

/** Passado este tempo sem leitura, a página para de dizer que está separando. */
const SEPARANDO_MS = 10 * 60_000;

/** Tudo que a página do cliente mostra. Null = lead não existe mais. */
export async function carregarPagina(leadId: string): Promise<DadosDaPagina | null> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return null;
  const [situacao, docs, [dono], piloto] = await Promise.all([
    situacaoDocumentos(leadId),
    db
      .select({
        id: leadDocumentos.id,
        tipo: leadDocumentos.tipo,
        nome: leadDocumentos.filenameOriginal,
        rotulo: leadDocumentos.rotulo,
        tamanho: leadDocumentos.tamanhoBytes,
        origem: leadDocumentos.origem,
        criadoEm: leadDocumentos.createdAt,
      })
      .from(leadDocumentos)
      .where(eq(leadDocumentos.leadId, leadId))
      .orderBy(asc(leadDocumentos.createdAt)),
    lead.consultorId
      ? db
          .select({ nome: users.nome, email: users.email })
          .from(users)
          .where(eq(users.id, lead.consultorId))
          .limit(1)
      : Promise.resolve([]),
    pilotoDaPagina(lead),
  ]);

  const dispensados = new Set<string>();
  if (situacao.irDispensado.titular) dispensados.add("irpf");
  if (situacao.irDispensado.conjuge) dispensados.add("conjuge_irpf");

  // Fora da página: o que chegou pelo WhatsApp e não é documento da lista, ou
  // ainda não foi lido (o cliente não reconheceria).
  const naFila = new Set(situacao.naFila);
  const semLugar = new Map(situacao.semLugar.map((a) => [a.id, a.motivo]));
  const arquivos = docs
    .filter((d) => d.tipo !== "whatsapp" && d.tipo !== "whatsapp_outro")
    .map((d) => ({
      id: d.id,
      item: itemDoArquivo(lead, d.tipo) ?? CHAVE_OUTROS,
      nome: d.nome ?? d.rotulo,
      tamanho: d.tamanho ?? 0,
      removivel: d.origem === "portal",
      separando:
        d.tipo === CHAVE_OUTROS && naFila.has(d.id) && Date.now() - d.criadoEm.getTime() < SEPARANDO_MS,
      semLugar: semLugar.get(d.id),
    }));

  const quem = dono ? quemFala(dono) : null;
  return {
    agora: Date.now(),
    primeiroNome: lead.nome.trim().split(/\s+/)[0] ?? "",
    blocos: montarPagina(lead, situacao.itens, dispensados),
    perguntas: perguntasDaLista(lead),
    arquivos,
    andamento: piloto
      ? montarAndamento({
          status: lead.status,
          criadoEm: lead.createdAt,
          conversaEm: piloto.conversaEm,
          documentos: {
            recebidos: situacao.itens.filter((i) => i.ok).length,
            total: situacao.itens.length,
            // Com arquivo ainda na fila de leitura, "completo" pode voltar atrás. Depois
            // da primeira vez, mandar um documento a mais não faz a página recuar.
            completo: situacao.completo && situacao.algumRecebido && (!situacao.lendo || !!piloto.completoEm),
            completoEm: piloto.completoEm,
            faltaContato: !!situacao.contatoFalta,
            algumArquivo: situacao.algumRecebido,
          },
          bancos: piloto.bancos,
          consultor: quem?.nome ?? null,
          artigo: quem?.artigo,
        })
      : null,
    comHeloisa: piloto?.ativo ?? false,
    consultor: quem?.numero ? { nome: quem.nome, numero: quem.numero } : null,
  };
}
