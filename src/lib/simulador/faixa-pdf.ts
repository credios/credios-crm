import { formatPhoneNacional, whatsappUrl } from "@/lib/formatters/phone";

import type { PropostaFaixaResult } from "./faixa";
import { montarPdf } from "./faixa-pdf-base";
import { type Chamada, paginaDaConversa, primeiraPagina } from "./faixa-pdf-paginas";

// ═══════════════════════════════════════════════════════════
// SIMULAÇÃO DE CGI em PDF, gerada no servidor. Duas peças com a mesma conta
// (faixa.ts), as mesmas faixas do admin (/configuracoes/simulacao) e o mesmo
// desenho:
//   - Simulação indicativa: uma página, enviada pela Heloísa no WhatsApp ou
//     gerada pelo parceiro no portal (muda só a chamada do fim).
//   - Proposta do consultor: a mesma página, com o contato dele, e uma
//     segunda para a conversa (a conta aberta, a tabela SAC e os passos).
// O desenho está em faixa-pdf-paginas.ts e o formato em faixa-pdf-base.ts.
// ═══════════════════════════════════════════════════════════

/** Quem atende o lead: é com essa pessoa que o cliente fala. */
export type ContatoProposta = { nome: string; whatsapp: string | null; email: string | null };

type Identificacao = Pick<PropostaFaixaResult, "simulationId" | "clientName">;

/** Contato público da Credios: o número da conversa e o site. */
const CONTATO_CREDIOS: Chamada["alvos"] = [
  { texto: "(47) 2017-1026", url: "https://wa.me/554720171026" },
  { texto: "credios.com.br", url: "https://credios.com.br" },
];

/** A da Heloísa: o cliente recebe o PDF na conversa com ela. */
const CHAMADA_HELOISA: Chamada = {
  titulo: "Ficou com alguma dúvida? É só responder no WhatsApp.",
  alvos: CONTATO_CREDIOS,
};

function nomeArquivo(peca: "Simulacao" | "Proposta", sim: Identificacao): string {
  const primeiro = (sim.clientName.trim().split(/\s+/)[0] ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "")
    .slice(0, 30);
  return `${peca}_Credios_${primeiro || "Cliente"}_${sim.simulationId}.pdf`;
}

export function nomeArquivoSimulacaoIndicativa(sim: Identificacao): string {
  return nomeArquivo("Simulacao", sim);
}

export function nomeArquivoProposta(sim: Identificacao): string {
  return nomeArquivo("Proposta", sim);
}

/** `chamada` muda com quem o cliente fala, quando não é a Heloísa que envia (portal do parceiro). */
export async function renderSimulacaoIndicativaPdf(
  sim: PropostaFaixaResult,
  chamada: Chamada = CHAMADA_HELOISA,
): Promise<Uint8Array> {
  return montarPdf(
    {
      titulo: `Simulação indicativa ${sim.simulationId} para ${sim.clientName}`,
      assunto: "Simulação indicativa de crédito com garantia de imóvel",
    },
    [
      (f) =>
        primeiraPagina(f, sim, {
          documento: "Simulação",
          titulo: "Simulação indicativa de crédito com garantia de imóvel",
          chamada,
        }),
    ],
  );
}

/** Quem atende, com o que existir de contato; sem nenhum, o da Credios. */
function chamadaDoConsultor(contato: ContatoProposta): Chamada {
  const zap = whatsappUrl(contato.whatsapp);
  const email = contato.email?.trim();
  const alvos: Chamada["alvos"] = [
    ...(zap ? [{ texto: `WhatsApp ${formatPhoneNacional(contato.whatsapp)}`, url: zap }] : []),
    ...(email ? [{ texto: email, url: `mailto:${email}` }] : []),
  ];
  return {
    titulo: `Próximo passo: uma conversa com ${contato.nome.trim() || "a Credios"}`,
    alvos: alvos.length > 0 ? alvos : CONTATO_CREDIOS,
  };
}

export async function renderPropostaPdf(sim: PropostaFaixaResult, contato: ContatoProposta): Promise<Uint8Array> {
  return montarPdf(
    {
      titulo: `Proposta ${sim.simulationId} para ${sim.clientName}`,
      assunto: "Proposta inicial de crédito com garantia de imóvel",
    },
    [
      (f) =>
        primeiraPagina(f, sim, {
          documento: "Proposta",
          titulo: "Proposta inicial de crédito com garantia de imóvel",
          chamada: chamadaDoConsultor(contato),
        }),
      (f) => paginaDaConversa(f, sim),
    ],
  );
}
