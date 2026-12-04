import { describe, expect, it } from "vitest";

import {
  podeAdministrarContratos,
  podeAtribuirParceiros,
  podeCadastrarParceiro,
  podeDefinirComercial,
  podeGerirParceiro,
  podeSerResponsavel,
  podeVerParceiro,
  podeVerValoresDeParceiro,
  temModuloParceiros,
  veTodosOsParceiros,
  type UsuarioModulo,
} from "@/lib/parceiros/acesso";
import {
  decidirResponsavel,
  leadAcompanhaTransferencia,
  leadEncerrado,
} from "@/lib/parceiros/carteira-regras";
import { diasDesde, saudeDoParceiro } from "@/lib/parceiros/saude";

// Módulo de parceiros por usuário e carteira (plano de 04/12/2026, seções 2 e 3).

const admin: UsuarioModulo = { id: "a", perfil: "admin", ativo: true };
const gerente: UsuarioModulo = { id: "g", perfil: "gerente", ativo: true };
const comModulo: UsuarioModulo = { id: "c1", perfil: "consultor", ativo: true, moduloParceiros: true };
const semModulo: UsuarioModulo = { id: "c2", perfil: "consultor", ativo: true, moduloParceiros: false };
const marketing: UsuarioModulo = { id: "m", perfil: "marketing", ativo: true, moduloParceiros: true };
const inativo: UsuarioModulo = { id: "c3", perfil: "consultor", ativo: false, moduloParceiros: true };

const doC1 = { consultorId: "c1" };
const deOutro = { consultorId: "x" };

describe("permissões do módulo de parceiros", () => {
  it("admin e gerente têm o módulo sempre; consultor pela chave", () => {
    expect(temModuloParceiros(admin)).toBe(true);
    expect(temModuloParceiros(gerente)).toBe(true);
    expect(temModuloParceiros(comModulo)).toBe(true);
    expect(temModuloParceiros(semModulo)).toBe(false);
    expect(temModuloParceiros(inativo)).toBe(false);
    expect(temModuloParceiros(null)).toBe(false);
  });

  it("quem tem o módulo vê e gere só a própria carteira", () => {
    expect(podeVerParceiro(comModulo, doC1)).toBe(true);
    expect(podeVerParceiro(comModulo, deOutro)).toBe(false);
    expect(podeGerirParceiro(comModulo, doC1)).toBe(true);
    expect(podeVerParceiro(semModulo, { consultorId: "c2" })).toBe(false);
    expect(podeVerParceiro(gerente, deOutro)).toBe(true);
    expect(veTodosOsParceiros(comModulo)).toBe(false);
    expect(veTodosOsParceiros(gerente)).toBe(true);
  });

  it("cadastrar: quem tem o módulo; atribuir/transferir: admin e gerente", () => {
    expect(podeCadastrarParceiro(comModulo)).toBe(true);
    expect(podeCadastrarParceiro(semModulo)).toBe(false);
    expect(podeAtribuirParceiros(comModulo)).toBe(false);
    expect(podeAtribuirParceiros(gerente)).toBe(true);
  });

  it("valores, percentual fora do padrão e contra-assinatura: só admin", () => {
    for (const u of [gerente, comModulo, semModulo]) {
      expect(podeVerValoresDeParceiro(u)).toBe(false);
      expect(podeDefinirComercial(u)).toBe(false);
      expect(podeAdministrarContratos(u)).toBe(false);
    }
    expect(podeVerValoresDeParceiro(admin)).toBe(true);
    expect(podeDefinirComercial(admin)).toBe(true);
    expect(podeAdministrarContratos(admin)).toBe(true);
  });

  it("marketing e inativo nunca são responsáveis", () => {
    expect(podeSerResponsavel(marketing)).toBe(false);
    expect(podeSerResponsavel(inativo)).toBe(false);
    expect(podeSerResponsavel(semModulo)).toBe(false);
    expect(podeSerResponsavel(comModulo)).toBe(true);
    expect(podeSerResponsavel(gerente)).toBe(true);
  });
});

describe("lead de parceiro vai para o responsável", () => {
  const cfg = { condominioParaResponsavel: true };

  it("responsável ativo com o módulo recebe", () => {
    expect(decidirResponsavel({ responsavel: { ...comModulo, ativo: true }, produto: "CGI", config: cfg })).toBe("c1");
    expect(decidirResponsavel({ responsavel: { ...gerente, ativo: true }, produto: "CGI", config: cfg })).toBe("g");
  });

  it("sem responsável, inativo ou sem o módulo: segue o roteamento", () => {
    expect(decidirResponsavel({ responsavel: null, produto: "CGI", config: cfg })).toBeNull();
    expect(decidirResponsavel({ responsavel: { ...inativo, ativo: false }, produto: "CGI", config: cfg })).toBeNull();
    expect(decidirResponsavel({ responsavel: { ...semModulo, ativo: true }, produto: "CGI", config: cfg })).toBeNull();
    expect(decidirResponsavel({ responsavel: { ...marketing, ativo: true }, produto: "CGI", config: cfg })).toBeNull();
  });

  it("condomínio respeita a chave da configuração", () => {
    const r = { ...comModulo, ativo: true };
    expect(decidirResponsavel({ responsavel: r, produto: "CONDOMINIO", config: cfg })).toBe("c1");
    expect(
      decidirResponsavel({ responsavel: r, produto: "CONDOMINIO", config: { condominioParaResponsavel: false } }),
    ).toBeNull();
    // A chave é só do condomínio.
    expect(
      decidirResponsavel({ responsavel: r, produto: "CGI", config: { condominioParaResponsavel: false } }),
    ).toBe("c1");
  });
});

describe("transferência: quais leads vão junto", () => {
  it("até aguardando documentação vai; daí em diante fica com quem atende", () => {
    for (const s of ["novo", "conversa_inicial", "reuniao_agendada", "aguardando_resposta", "aguardando_documentacao"]) {
      expect(leadAcompanhaTransferencia(s)).toBe(true);
    }
    for (const s of ["documentacao_enviada", "aguardando_cadastro", "em_negociacao", "fechado", "perdido"]) {
      expect(leadAcompanhaTransferencia(s)).toBe(false);
    }
  });

  it("encerrados nunca entram", () => {
    expect(leadEncerrado("fechado")).toBe(true);
    expect(leadEncerrado("desqualificado")).toBe(true);
    expect(leadEncerrado("em_negociacao")).toBe(false);
  });
});

describe("saúde do parceiro", () => {
  const agora = new Date("2026-12-04T12:00:00Z");
  const dias = (n: number) => new Date(agora.getTime() - n * 86_400_000);

  it("só vale para ativo", () => {
    expect(saudeDoParceiro({ status: "em_contato", ativoEm: null, ultimaIndicacao: null, agora })).toBeNull();
  });

  it("novo, produtivo, esfriando, inativo", () => {
    expect(saudeDoParceiro({ status: "ativo", ativoEm: dias(10), ultimaIndicacao: null, agora })).toBe("novo");
    expect(saudeDoParceiro({ status: "ativo", ativoEm: dias(40), ultimaIndicacao: null, agora })).toBe("inativo");
    expect(saudeDoParceiro({ status: "ativo", ativoEm: dias(200), ultimaIndicacao: dias(20), agora })).toBe("produtivo");
    expect(saudeDoParceiro({ status: "ativo", ativoEm: dias(200), ultimaIndicacao: dias(90), agora })).toBe("esfriando");
    expect(saudeDoParceiro({ status: "ativo", ativoEm: dias(300), ultimaIndicacao: dias(150), agora })).toBe("inativo");
  });

  it("dias desde", () => {
    expect(diasDesde(dias(3), agora)).toBe(3);
    expect(diasDesde(null, agora)).toBeNull();
  });
});
