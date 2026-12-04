import "server-only";

import { and, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";

import {
  leads,
  parceiroCarteiraHistorico,
  parceiroInteracoes,
  parceiros,
  users,
} from "../../../db/schema";
import { logAction } from "@/lib/audit";
import { db } from "@/lib/db";
import { reatribuirLead } from "@/lib/leads/atribuicao";

import { sendParceirosNaCarteiraEmail } from "./email";

import { podeSerResponsavel } from "./acesso";
import { leadAcompanhaTransferencia, STATUS_LEAD_ENCERRADO } from "./carteira-regras";

// Carteira de parceiros: quem é o responsável por cada parceiro, com histórico.
// Transferir um parceiro leva junto os leads dele que ainda estão no começo
// (até "aguardando documentação") e que estavam com o responsável anterior ou
// sem ninguém; os demais ficam com quem atende (plano de 04/12/2026, 3.3).

type Meta = { ip?: string | null; userAgent?: string | null };
type Autor = { id: string; nome: string };
type Exec = Pick<typeof db, "insert" | "update">;

/** Fecha o período em aberto e abre outro (se houver novo responsável). */
export async function registrarPeriodoNaCarteira(
  exec: Exec,
  input: { parceiroId: string; userId: string | null; motivo: string | null; feitoPor: string | null },
) {
  const agora = new Date();
  await exec
    .update(parceiroCarteiraHistorico)
    .set({ fim: agora })
    .where(
      and(
        eq(parceiroCarteiraHistorico.parceiroId, input.parceiroId),
        isNull(parceiroCarteiraHistorico.fim),
      ),
    );
  if (input.userId) {
    await exec.insert(parceiroCarteiraHistorico).values({
      parceiroId: input.parceiroId,
      userId: input.userId,
      inicio: agora,
      motivo: input.motivo,
      feitoPor: input.feitoPor,
    });
  }
}

export type LeadDaTransferencia = {
  id: string;
  nome: string;
  status: string;
  consultorId: string | null;
  consultorNome: string | null;
  /** Seleção padrão: vai junto com o parceiro? */
  acompanha: boolean;
};

/** Leads em aberto do parceiro, com a seleção padrão para a transferência. */
export async function leadsDaTransferencia(parceiroId: string): Promise<LeadDaTransferencia[]> {
  const [p] = await db
    .select({ consultorId: parceiros.consultorId })
    .from(parceiros)
    .where(eq(parceiros.id, parceiroId))
    .limit(1);
  if (!p) return [];
  const rows = await db
    .select({
      id: leads.id,
      nome: leads.nome,
      status: leads.status,
      consultorId: leads.consultorId,
      consultorNome: users.nome,
    })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.consultorId))
    .where(
      and(eq(leads.parceiroId, parceiroId), notInArray(leads.status, [...STATUS_LEAD_ENCERRADO])),
    );
  return rows.map((l) => ({
    ...l,
    acompanha:
      leadAcompanhaTransferencia(l.status) &&
      (l.consultorId === null || l.consultorId === p.consultorId),
  }));
}

export type ResultadoTransferencia =
  | { ok: true; transferidos: number; leadsMovidos: number }
  | { ok: false; status: 400 | 404; erro: string };

/**
 * Define o responsável por um ou mais parceiros (null = volta para a triagem).
 * `leadIds`: quais leads vão junto; ausente = a seleção padrão de cada parceiro.
 * Quem chama confere a permissão.
 */
export async function transferirParceiros(input: {
  parceiroIds: string[];
  novoResponsavelId: string | null;
  autor: Autor;
  motivo?: string | null;
  leadIds?: string[];
  meta?: Meta;
}): Promise<ResultadoTransferencia> {
  const ids = [...new Set(input.parceiroIds)];
  if (ids.length === 0) return { ok: false, status: 400, erro: "Nenhum parceiro selecionado." };

  let novo: { id: string; nome: string; email: string } | null = null;
  if (input.novoResponsavelId) {
    const [u] = await db
      .select({
        id: users.id,
        nome: users.nome,
        email: users.email,
        perfil: users.perfil,
        ativo: users.ativo,
        moduloParceiros: users.moduloParceiros,
      })
      .from(users)
      .where(eq(users.id, input.novoResponsavelId))
      .limit(1);
    if (!u || !podeSerResponsavel(u)) {
      return {
        ok: false,
        status: 400,
        erro: "Esta pessoa não pode ter carteira de parceiros. Ligue o módulo de parceiros para ela em Configurações → Usuários.",
      };
    }
    novo = { id: u.id, nome: u.nome, email: u.email };
  }

  const lista = await db
    .select({ id: parceiros.id, nome: parceiros.nome, consultorId: parceiros.consultorId })
    .from(parceiros)
    .where(inArray(parceiros.id, ids));
  if (lista.length === 0) return { ok: false, status: 404, erro: "Parceiro não encontrado." };

  const motivo = input.motivo?.trim() || null;
  let transferidos = 0;
  let leadsMovidos = 0;
  const recebidos: { id: string; nome: string }[] = [];

  for (const p of lista) {
    if (p.consultorId === (novo?.id ?? null)) continue;

    // Seleção de leads ANTES de mudar o dono (a padrão compara com o anterior).
    const abertos = await leadsDaTransferencia(p.id);
    const mover = input.leadIds
      ? abertos.filter((l) => input.leadIds!.includes(l.id))
      : abertos.filter((l) => l.acompanha);

    await db.transaction(async (tx) => {
      await tx
        .update(parceiros)
        .set({
          consultorId: novo?.id ?? null,
          atribuidoEm: novo ? new Date() : null,
          atribuidoPor: novo ? input.autor.id : null,
          updatedAt: new Date(),
        })
        .where(eq(parceiros.id, p.id));
      await registrarPeriodoNaCarteira(tx, {
        parceiroId: p.id,
        userId: novo?.id ?? null,
        motivo,
        feitoPor: input.autor.id,
      });
      await tx.insert(parceiroInteracoes).values({
        parceiroId: p.id,
        autorId: input.autor.id,
        tipo: "mudanca_atribuicao",
        conteudo: novo
          ? `Responsável: ${novo.nome} (por ${input.autor.nome})${motivo ? ` — ${motivo}` : ""}.${mover.length ? ` ${mover.length} lead(s) em andamento foram junto.` : ""}`
          : `Voltou para a triagem, sem responsável (por ${input.autor.nome})${motivo ? ` — ${motivo}` : ""}.`,
        metadata: {
          de: p.consultorId,
          para: novo?.id ?? null,
          motivo,
          leadsMovidos: mover.map((l) => l.id),
        },
      });
    });

    for (const l of mover) {
      const r = await reatribuirLead({
        leadId: l.id,
        consultorId: novo?.id ?? null,
        autor: input.autor,
        meta: input.meta,
        motivo: `transferência do parceiro ${p.nome}`,
      });
      if (r.ok) leadsMovidos++;
    }

    void logAction(
      null,
      input.autor.id,
      "parceiro_transferido",
      "parceiro",
      p.id,
      { de: p.consultorId, para: novo?.id ?? null, motivo, leads: mover.map((l) => l.id) },
      input.meta ?? {},
    );
    transferidos++;
    recebidos.push({ id: p.id, nome: p.nome });
  }

  // Um e-mail por lote para quem recebeu (não para quem transferiu para si).
  if (novo && novo.id !== input.autor.id && recebidos.length > 0) {
    await sendParceirosNaCarteiraEmail({
      para: { email: novo.email, nome: novo.nome },
      parceiros: recebidos,
      motivo,
      leadsMovidos,
    });
  }

  return { ok: true, transferidos, leadsMovidos };
}

/** Parceiros cujo responsável perdeu o acesso (inativo ou sem módulo). */
export async function parceirosSemResponsavelValido(): Promise<number> {
  const rows = await db
    .select({ id: parceiros.id, perfil: users.perfil, ativo: users.ativo, modulo: users.moduloParceiros })
    .from(parceiros)
    .innerJoin(users, eq(users.id, parceiros.consultorId))
    .where(or(eq(users.ativo, false), eq(users.moduloParceiros, false)));
  return rows.filter(
    (r) => !podeSerResponsavel({ id: r.id, perfil: r.perfil, ativo: r.ativo, moduloParceiros: r.modulo }),
  ).length;
}

/**
 * Distribuição automática da triagem (Configurações do módulo): o candidato
 * vai para quem tem o módulo e menos prospects em aberto. Empate: quem está
 * há mais tempo sem receber. Null se ninguém pode receber.
 */
export async function escolherResponsavelDaTriagem(): Promise<{ id: string; nome: string; email: string } | null> {
  const rows = await db.execute<{
    id: string;
    nome: string;
    email: string;
    perfil: "admin" | "gerente" | "consultor" | "marketing";
    ativo: boolean;
    modulo_parceiros: boolean;
    abertos: number;
    ultimo: Date | null;
  }>(sql`
    SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.modulo_parceiros,
      (SELECT count(*)::int FROM public.parceiros p
         WHERE p.consultor_id = u.id
           AND p.status IN ('novo', 'em_contato', 'reuniao', 'proposta_enviada', 'convidado_portal')) AS abertos,
      (SELECT max(p.atribuido_em) FROM public.parceiros p WHERE p.consultor_id = u.id) AS ultimo
    FROM public.users u
    WHERE u.ativo = true AND u.perfil = 'consultor' AND u.modulo_parceiros = true
  `);
  const elegiveis = [...rows]
    .filter((u) =>
      podeSerResponsavel({ id: u.id, perfil: u.perfil, ativo: u.ativo, moduloParceiros: u.modulo_parceiros }),
    )
    .sort(
      (a, b) =>
        a.abertos - b.abertos ||
        (a.ultimo ? new Date(a.ultimo).getTime() : 0) - (b.ultimo ? new Date(b.ultimo).getTime() : 0),
    );
  const u = elegiveis[0];
  return u ? { id: u.id, nome: u.nome, email: u.email } : null;
}
