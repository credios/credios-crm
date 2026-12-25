import { describe, expect, it } from "vitest";

import { etapasComDecisao, podeEncerrarSozinho, type Candidato } from "@/lib/cadencia/coletor";
import { CADENCIAS_PADRAO } from "@/lib/cadencia/padrao";

const AGORA = new Date("2027-02-10T13:00:00Z");
const ha = (dias: number) => new Date(AGORA.getTime() - dias * 86_400_000);

const parado: Candidato = {
  cadenciaProximaEm: ha(8),
  ultimoContato: ha(20),
  reuniaoFutura: false,
  reuniaoSemRegistro: false,
  esperandoResposta: false,
};

describe("encerramento automático", () => {
  it("encerra quem ficou 7 dias na decisão, sem contato", () => {
    expect(podeEncerrarSozinho(parado, AGORA)).toBe(true);
    expect(podeEncerrarSozinho({ ...parado, ultimoContato: null }, AGORA)).toBe(true);
  });

  it("não encerra antes de 7 dias, nem quem teve contato na última semana", () => {
    expect(podeEncerrarSozinho({ ...parado, cadenciaProximaEm: ha(6) }, AGORA)).toBe(false);
    expect(podeEncerrarSozinho({ ...parado, ultimoContato: ha(3) }, AGORA)).toBe(false);
    expect(podeEncerrarSozinho({ ...parado, cadenciaProximaEm: null }, AGORA)).toBe(false);
  });

  it("não encerra cliente vivo", () => {
    for (const vivo of ["reuniaoFutura", "reuniaoSemRegistro", "esperandoResposta"] as const) {
      expect(podeEncerrarSozinho({ ...parado, [vivo]: true }, AGORA)).toBe(false);
    }
  });

  it("só olha a tarefa de decidir das cadências ligadas, e nunca análise ou negociação", () => {
    const ligadas = CADENCIAS_PADRAO.map((c, i) => ({ ...c, id: String(i), ativa: true }));
    expect(etapasComDecisao(ligadas)).toEqual([
      { status: "aguardando_resposta", produto: "CGI", passo: 2 },
      { status: "conversa_inicial", produto: "CGI", passo: 2 },
      { status: "aguardando_documentacao", produto: "CGI", passo: 2 },
      { status: "novo", produto: "CONDOMINIO", passo: 2 },
    ]);
    const analise = { ...ligadas[0]!, statusKey: "em_negociacao" };
    expect(etapasComDecisao([analise, { ...ligadas[1]!, ativa: false }])).toEqual([]);
  });
});
