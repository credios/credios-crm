import { describe, expect, it } from "vitest";

import { bateComBusca, pertenceAoFiltro } from "@/lib/parceiros/filtros";
import {
  conversao,
  ordenarLinhas,
  passaNosFiltros,
  situacaoContrato,
  situacaoPortal,
  type LinhaParceiro,
} from "@/lib/parceiros/lista-regras";

const base: LinhaParceiro = {
  id: "1",
  nome: "Ana",
  empresa: null,
  segmento: "corretor",
  cidade: "Blumenau",
  estado: "SC",
  status: "ativo",
  whatsapp: null,
  email: "ana@ex.com",
  cpfCnpj: "52998224725",
  consultorId: "c1",
  consultorNome: "Caio",
  produtosHabilitados: ["CGI"],
  produtosContratados: ["CGI"],
  portalAcesso: "ativo",
  temSenha: true,
  conviteExpiraEm: null,
  ultimoLoginEm: "2026-12-01T00:00:00Z",
  temPendente: false,
  faltaCredios: false,
  temVigente: true,
  diasPendente: null,
  ultimoContato: null,
  createdAt: "2026-01-01T00:00:00Z",
  ativoEm: "2026-02-01T00:00:00Z",
  leadsPeriodo: 2,
  fechadosPeriodo: 1,
  emAndamento: 1,
  leads180: 4,
  fechados180: 1,
  ultimaIndicacao: "2026-11-20T00:00:00Z",
  valorLiberadoPeriodo: null,
  comissaoAPagar: null,
  comissaoPagaPeriodo: null,
  saude: "produtivo",
  alerta: null,
};
const l = (x: Partial<LinhaParceiro>): LinhaParceiro => ({ ...base, ...x });

describe("situação do contrato na lista", () => {
  it("sem contrato, aguardando, falta Credios, produto pendente, assinado", () => {
    expect(situacaoContrato(l({ temVigente: false }))).toBe("sem_contrato");
    expect(situacaoContrato(l({ temVigente: false, temPendente: true }))).toBe("aguardando_parceiro");
    expect(situacaoContrato(l({ faltaCredios: true }))).toBe("falta_credios");
    expect(
      situacaoContrato(l({ produtosHabilitados: ["CGI", "CONDOMINIO"], produtosContratados: ["CGI"] })),
    ).toBe("produto_pendente");
    expect(situacaoContrato(l({}))).toBe("concluido");
  });
});

describe("situação do portal", () => {
  const agora = new Date("2026-12-04T00:00:00Z");
  it("convite pendente, vencido, nunca entrou, usa", () => {
    expect(situacaoPortal(l({ portalAcesso: "sem_acesso" }), agora)).toBe("sem_acesso");
    expect(situacaoPortal(l({ portalAcesso: "convidado", temSenha: false, conviteExpiraEm: "2026-12-10T00:00:00Z" }), agora)).toBe("convite_pendente");
    expect(situacaoPortal(l({ portalAcesso: "convidado", temSenha: false, conviteExpiraEm: "2026-11-10T00:00:00Z" }), agora)).toBe("convite_vencido");
    expect(situacaoPortal(l({ ultimoLoginEm: null }), agora)).toBe("nunca_entrou");
    expect(situacaoPortal(l({}), agora)).toBe("ativo");
    expect(situacaoPortal(l({ portalAcesso: "suspenso" }), agora)).toBe("suspenso");
  });
});

describe("filtros e ordenação", () => {
  it("produto, indicou e UF", () => {
    expect(passaNosFiltros(l({}), { produto: "CONDOMINIO" })).toBe(false);
    expect(passaNosFiltros(l({ produtosHabilitados: ["CGI", "CONDOMINIO"] }), { produto: "ambos" })).toBe(true);
    expect(passaNosFiltros(l({ leadsPeriodo: 0 }), { indicou: "sim" })).toBe(false);
    expect(passaNosFiltros(l({ leadsPeriodo: 0 }), { indicou: "nao" })).toBe(true);
    expect(passaNosFiltros(l({}), { uf: "sp" })).toBe(false);
  });

  it("estágios: esfriando, inativos e encerrados", () => {
    expect(pertenceAoFiltro({ status: "ativo", consultorId: "c", saude: "esfriando" }, "esfriando")).toBe(true);
    expect(pertenceAoFiltro({ status: "ativo", consultorId: "c", saude: "produtivo" }, "esfriando")).toBe(false);
    expect(pertenceAoFiltro({ status: "encerrado", consultorId: "c" }, "perdidos")).toBe(true);
  });

  it("busca por documento (com ou sem pontuação) e e-mail", () => {
    expect(bateComBusca(l({}), "529.982")).toBe(true);
    expect(bateComBusca(l({}), "ana@ex")).toBe(true);
    expect(bateComBusca(l({}), "zé")).toBe(false);
  });

  it("conversão sem base é nula", () => {
    expect(conversao(l({ leads180: 0 }))).toBeNull();
    expect(conversao(l({}))).toBe(0.25);
  });

  it("ordenar por leads e por há mais tempo sem indicar", () => {
    const a = l({ id: "a", nome: "A", leadsPeriodo: 1, ultimaIndicacao: "2026-11-01T00:00:00Z" });
    const b = l({ id: "b", nome: "B", leadsPeriodo: 5, ultimaIndicacao: "2026-12-01T00:00:00Z" });
    const c = l({ id: "c", nome: "C", leadsPeriodo: 0, ultimaIndicacao: null });
    expect(ordenarLinhas([a, b, c], "leads").map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(ordenarLinhas([a, b, c], "sem_indicar").map((x) => x.id)).toEqual(["c", "a", "b"]);
  });
});
