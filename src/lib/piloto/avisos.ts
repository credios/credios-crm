import type { leads } from "../../../db/schema";
import { alertarEquipe } from "@/lib/whatsapp/alertas";

type Lead = typeof leads.$inferSelect;

/** O consultor fica sabendo da escolha: sem cobrança de ligar, mas informado. */
export async function avisarEscolhaIa(lead: Lead, mensagemCliente: string): Promise<void> {
  await alertarEquipe(lead, "piloto_escolheu_ia", mensagemCliente, "", {
    ouviu:
      "A Heloísa faz as perguntas, explica a operação e pede os documentos. Você não precisa ligar agora: recebe um aviso quando os documentos estiverem completos ou se o cliente pedir uma pessoa. Se falar com ele antes disso, registre o contato, e a Heloísa sai da conversa. Mudar a etapa do lead à mão também tira a Heloísa, menos quando for para registrar o envio ao banco.",
  });
}
