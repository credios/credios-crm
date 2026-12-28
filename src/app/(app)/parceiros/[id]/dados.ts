import "server-only";

import { desc, eq, sql } from "drizzle-orm";

import { parceiroConversas } from "../../../../../db/schema";
import { comissaoEmVigor, type ComissaoEmVigor } from "@/components/parceiros/comissao-tela";
import type { ComissaoNaEmissao } from "@/components/parceiros/parceiro-emitir-contrato";
import { db } from "@/lib/db";
import type { ProdutoContrato } from "@/lib/portal-parceiro/contrato/modelo";
import { comissaoContratada } from "@/lib/portal-parceiro/contrato/servico";

// O que a ficha do parceiro busca além do cadastro, já no recorte de quem vê.

type ComPercentuais = {
  id: string;
  comissaoPadraoBps: number | null;
  comissaoCondominioBps: number | null;
};

/**
 * Comissão dos dois produtos. Percentual é dado do admin: para os demais,
 * `emVigor` é null e a emissão só diz se há percentual combinado, sem o número.
 */
export async function comissoesDaFicha(
  p: ComPercentuais,
  admin: boolean,
): Promise<{
  emVigor: Record<ProdutoContrato, ComissaoEmVigor> | null;
  emissao: Record<ProdutoContrato, ComissaoNaEmissao>;
}> {
  if (!admin) {
    const semNumero = (bps: number | null) => ({
      combinado: bps != null,
      bps: null,
      contratoAtual: null,
    });
    return {
      emVigor: null,
      emissao: {
        CGI: semNumero(p.comissaoPadraoBps),
        CONDOMINIO: semNumero(p.comissaoCondominioBps),
      },
    };
  }
  const agora = new Date();
  const [cgi, condominio] = await Promise.all([
    comissaoContratada(p.id, "CGI", agora),
    comissaoContratada(p.id, "CONDOMINIO", agora),
  ]);
  const emVigor = {
    CGI: comissaoEmVigor("CGI", p.comissaoPadraoBps, cgi),
    CONDOMINIO: comissaoEmVigor("CONDOMINIO", p.comissaoCondominioBps, condominio),
  };
  const emissao = (bps: number | null, v: ComissaoEmVigor) => ({
    combinado: bps != null,
    bps,
    contratoAtual: v.origem === "contrato" ? v.descricao : null,
  });
  return {
    emVigor,
    emissao: {
      CGI: emissao(p.comissaoPadraoBps, emVigor.CGI),
      CONDOMINIO: emissao(p.comissaoCondominioBps, emVigor.CONDOMINIO),
    },
  };
}

export type ConversaComHeloisa = {
  situacao: "ativa" | "humano" | "parou" | "concluida";
  ultimaRecebidaEm: Date | null;
  /** Conversa na caixa de entrada. Só o admin abre a caixa; null para os demais. */
  link: string | null;
};

/** A conversa mais recente do parceiro com a Heloísa. Nunca traz conteúdo. */
export async function conversaComHeloisa(
  parceiroId: string,
  admin: boolean,
): Promise<ConversaComHeloisa | null> {
  const [c] = await db
    .select({
      situacao: parceiroConversas.situacao,
      chave: parceiroConversas.chave,
      ultimaRecebidaEm: parceiroConversas.ultimaRecebidaEm,
    })
    .from(parceiroConversas)
    .where(eq(parceiroConversas.parceiroId, parceiroId))
    .orderBy(
      desc(sql`coalesce(${parceiroConversas.ultimaRecebidaEm}, ${parceiroConversas.criadoEm})`),
    )
    .limit(1);
  if (!c) return null;
  return {
    situacao: c.situacao,
    ultimaRecebidaEm: c.ultimaRecebidaEm,
    link: admin ? `/admin/whatsapp?c=${c.chave}` : null,
  };
}
