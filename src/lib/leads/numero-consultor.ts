// Número de trabalho que a Heloísa informa ao cliente ("quem vai falar com você
// é o Rodrigo, por este número"). NÃO é o `users.whatsapp` do cadastro: aquele
// recebe os avisos internos e pode ser pessoal. Definidos pelo owner em
// 25/12/2026. Consultor fora da lista: a frase sai sem número.

import type { QuemFala } from "@/lib/promessas/texto";

const POR_EMAIL: Record<string, { numero: string; artigo: "o" | "a" }> = {
  "rodrigo@credios.com.br": { numero: "5547933852630", artigo: "o" },
  "gabriel.meirelles@credios.com.br": { numero: "5547933894166", artigo: "o" },
};

export function quemFala(consultor: { nome: string; email: string }): QuemFala {
  const c = POR_EMAIL[consultor.email.trim().toLowerCase()];
  return {
    nome: consultor.nome.trim().split(/\s+/)[0] ?? consultor.nome,
    numero: c?.numero ?? null,
    artigo: c?.artigo ?? "",
  };
}
