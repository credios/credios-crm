import "server-only";

import crypto from "node:crypto";

import { and, eq, isNull, sql } from "drizzle-orm";

import { condominioLinks, leadCondominio, leads, users } from "../../../db/schema";
import { NUMERO_HELOISA } from "@/components/portal/textos";
import { todayYmdBrt } from "@/lib/datetime/brt";
import { db } from "@/lib/db";
import { quemFala } from "@/lib/leads/numero-consultor";
import { getSimulacaoCondominioConfig } from "@/lib/simulador/config";
import { condicoesSchema } from "@/lib/validators/condominio-link";

import { FINALIDADES_CONDOMINIO } from "./constants";
import {
  type CondicoesCondominio,
  type EscolhaCondominio,
  type LimitesValor,
  prazoInicial,
  validadeDoLink,
  valorDePartida,
} from "./simulacao";

/** Link de simulação do condomínio: um por lead (tabela `condominio_links`). */
export type LinkCondominio = {
  url: string;
  condicoes: CondicoesCondominio;
  valorInicialCentavos: number | null;
  geradaEm: string;
  validaAte: string;
  vencido: boolean;
  acessos: number;
  ultimoAcessoEm: string | null;
};

/** O que a página do cliente recebe. Nada interno: nem etapa, nem CPF, nem contato do síndico. */
export type PaginaCondominio = {
  leadId: string;
  condominio: { nome: string; cnpj: string | null; finalidade: string | null };
  condicoes: CondicoesCondominio;
  limites: LimitesValor;
  /** Com que a simulação abre. */
  inicial: EscolhaCondominio;
  /** Só para já vir escrito no campo, se o síndico pedir o valor por unidade. */
  unidadesDoCadastro: number | null;
  geradaEm: string;
  validaAte: string;
  vencido: boolean;
  /** Quem atende, pelo número de trabalho; sem ele, o WhatsApp geral da Credios. */
  contato: { nome: string | null; numero: string };
};

export function urlDoLink(token: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return `${base}/condominio/${token}`;
}

const novoToken = () => crypto.randomBytes(16).toString("base64url");

type Linha = typeof condominioLinks.$inferSelect;

function paraEquipe(l: Linha): LinkCondominio | null {
  const condicoes = condicoesSchema.safeParse(l.condicoes);
  if (!condicoes.success) return null;
  return {
    url: urlDoLink(l.token),
    condicoes: condicoes.data,
    valorInicialCentavos: l.valorInicialCentavos,
    geradaEm: l.geradaEm,
    validaAte: l.validaAte,
    vencido: l.validaAte < todayYmdBrt(),
    acessos: l.acessos,
    ultimoAcessoEm: l.ultimoAcessoEm?.toISOString() ?? null,
  };
}

/** Link em vigor do lead, ou null (nunca gerado ou desativado). */
export async function linkDoLead(leadId: string): Promise<LinkCondominio | null> {
  const [l] = await db
    .select()
    .from(condominioLinks)
    .where(and(eq(condominioLinks.leadId, leadId), isNull(condominioLinks.revogadoEm)))
    .limit(1);
  return l ? paraEquipe(l) : null;
}

/**
 * Gera o link ou muda as condições dele. O endereço continua o mesmo e a
 * validade recomeça (60 dias a partir de hoje). Link desativado volta com
 * endereço novo: o antigo não pode reviver.
 */
export async function salvarLink(input: {
  leadId: string;
  condicoes: CondicoesCondominio;
  valorInicialCentavos: number | null;
  userId: string;
}): Promise<{ link: LinkCondominio; novo: boolean }> {
  const geradaEm = todayYmdBrt();
  const token = novoToken();
  const campos = {
    condicoes: input.condicoes,
    valorInicialCentavos: input.valorInicialCentavos,
    geradaEm,
    validaAte: validadeDoLink(geradaEm),
  };
  const [l] = await db
    .insert(condominioLinks)
    .values({ leadId: input.leadId, token, criadoPor: input.userId, ...campos })
    .onConflictDoUpdate({
      target: condominioLinks.leadId,
      set: {
        ...campos,
        token: sql`case when ${condominioLinks.revogadoEm} is null then ${condominioLinks.token} else excluded.token end`,
        acessos: sql`case when ${condominioLinks.revogadoEm} is null then ${condominioLinks.acessos} else 0 end`,
        ultimoAcessoEm: sql`case when ${condominioLinks.revogadoEm} is null then ${condominioLinks.ultimoAcessoEm} end`,
        revogadoEm: null,
        atualizadoEm: new Date(),
      },
    })
    .returning();
  return { link: paraEquipe(l!)!, novo: l!.token === token };
}

/** Desativa o link; quem abrir vê o aviso de link inativo. */
export async function desativarLink(leadId: string): Promise<boolean> {
  const r = await db
    .update(condominioLinks)
    .set({ revogadoEm: new Date(), atualizadoEm: new Date() })
    .where(and(eq(condominioLinks.leadId, leadId), isNull(condominioLinks.revogadoEm)))
    .returning({ id: condominioLinks.id });
  return r.length > 0;
}

/** Só o que vem da lista fechada vai para a página pública; texto livre é da equipe. */
function finalidadePublica(f: string | null): string | null {
  return f && f !== "Outro" && (FINALIDADES_CONDOMINIO as readonly string[]).includes(f) ? f : null;
}

const TOKEN = /^[A-Za-z0-9_-]{22}$/;

/** Token da URL → dados da página. Null = não existe ou foi desativado. */
export async function paginaDoLink(token: string): Promise<PaginaCondominio | null> {
  if (!TOKEN.test(token)) return null;
  const [r] = await db
    .select({
      link: condominioLinks,
      nome: leads.nome,
      finalidade: leads.objetivoCredito,
      valorCreditoCentavos: leads.valorCreditoCentavos,
      cnpj: leadCondominio.cnpj,
      unidades: leadCondominio.numUnidades,
      prazoDesejado: leadCondominio.prazoDesejadoMeses,
      consultorNome: users.nome,
      consultorEmail: users.email,
    })
    .from(condominioLinks)
    .innerJoin(leads, eq(leads.id, condominioLinks.leadId))
    .leftJoin(leadCondominio, eq(leadCondominio.leadId, leads.id))
    .leftJoin(users, and(eq(users.id, leads.consultorId), eq(users.ativo, true)))
    .where(and(eq(condominioLinks.token, token), isNull(condominioLinks.revogadoEm)))
    .limit(1);
  if (!r) return null;
  const condicoes = condicoesSchema.safeParse(r.link.condicoes);
  if (!condicoes.success) return null;

  const cfg = await getSimulacaoCondominioConfig();
  const limites = { minimo: cfg.valorMinimo, maximo: cfg.valorMaximo };

  const fala = r.consultorNome && r.consultorEmail
    ? quemFala({ nome: r.consultorNome, email: r.consultorEmail })
    : null;

  return {
    leadId: r.link.leadId,
    condominio: { nome: r.nome, cnpj: r.cnpj, finalidade: finalidadePublica(r.finalidade) },
    condicoes: condicoes.data,
    limites,
    inicial: {
      valor: valorDePartida(r.link.valorInicialCentavos ?? r.valorCreditoCentavos, limites),
      carencia: 30,
      meses: prazoInicial(condicoes.data, r.prazoDesejado),
      // O custo por unidade só aparece se o síndico pedir (owner, 28/12/2026).
      unidades: null,
    },
    unidadesDoCadastro: r.unidades,
    geradaEm: r.link.geradaEm,
    validaAte: r.link.validaAte,
    vencido: r.link.validaAte < todayYmdBrt(),
    contato: fala?.numero ? { nome: fala.nome, numero: fala.numero } : { nome: null, numero: NUMERO_HELOISA },
  };
}

/** A página avisa que abriu de verdade (a prévia do WhatsApp não executa script). */
export async function registrarAcesso(token: string): Promise<void> {
  if (!TOKEN.test(token)) return;
  await db
    .update(condominioLinks)
    .set({ acessos: sql`${condominioLinks.acessos} + 1`, ultimoAcessoEm: new Date() })
    .where(and(eq(condominioLinks.token, token), isNull(condominioLinks.revogadoEm)));
}
