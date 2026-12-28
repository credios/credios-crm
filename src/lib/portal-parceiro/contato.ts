import "server-only";

import { and, eq } from "drizzle-orm";
import { cache } from "react";

import { users } from "../../../db/schema";
import { db } from "@/lib/db";
import { whatsappUrl } from "@/lib/formatters/phone";
import { quemFala } from "@/lib/leads/numero-consultor";
import { lerConfigParceiros } from "@/lib/parceiros/atribuicao";

/** O rosto do relacionamento com os parceiros, igual para todos eles. */
export type ContatoRelacionamento = {
  /** Nome completo. */
  nome: string;
  cargo: string;
  email: string;
  /** Número de trabalho, em E.164. Null = sem botão de WhatsApp. */
  whatsapp: string | null;
  /** Caminho em `public/`. Null = iniciais. */
  foto: string | null;
};

const CARGO_PADRAO = "Responsável pelo relacionamento com parceiros";

// Fotos em public/equipe. Fora da lista: aparecem as iniciais. Cada foto tem uma
// cópia .jpg do mesmo nome para o e-mail (o Outlook não abre .webp).
const FOTO_POR_EMAIL: Record<string, string> = {
  "gabriel.meirelles@credios.com.br": "/equipe/gabriel.webp",
};

/**
 * Quem o admin escolheu em Parceiros → Configurações. Aqui o nome completo, o
 * cargo e o e-mail aparecem (CLAUDE.md §14); o consultor de cada cliente segue
 * oculto. O WhatsApp é sempre o número de trabalho, nunca o do cadastro.
 * Null = ninguém configurado ou usuário inativo: a tela mostra o contato geral.
 */
export const contatoRelacionamento = cache(async (): Promise<ContatoRelacionamento | null> => {
  const config = await lerConfigParceiros();
  if (!config.relacionamentoUserId) return null;
  const [u] = await db
    .select({ nome: users.nome, email: users.email })
    .from(users)
    .where(and(eq(users.id, config.relacionamentoUserId), eq(users.ativo, true)))
    .limit(1);
  if (!u) return null;
  const { numero } = quemFala(u);
  return {
    nome: u.nome.trim(),
    cargo: config.relacionamentoCargo?.trim() || CARGO_PADRAO,
    email: u.email,
    whatsapp: numero ? `+${numero}` : null,
    foto: FOTO_POR_EMAIL[u.email.trim().toLowerCase()] ?? null,
  };
});

export const primeiroNomeDe = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

/** Abre a conversa com a mensagem pronta. `parceiro: false` = quem ainda não é. */
export function linkWhatsAppContato(
  c: Pick<ContatoRelacionamento, "nome" | "whatsapp">,
  { parceiro = true }: { parceiro?: boolean } = {},
): string | null {
  const url = whatsappUrl(c.whatsapp);
  if (!url) return null;
  const texto = parceiro
    ? `Oi, ${primeiroNomeDe(c.nome)}! Sou parceiro da Credios e queria falar com você.`
    : `Oi, ${primeiroNomeDe(c.nome)}! Quero saber mais sobre a parceria com a Credios.`;
  return `${url}?text=${encodeURIComponent(texto)}`;
}
