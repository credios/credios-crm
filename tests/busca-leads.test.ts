import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  condicaoBusca,
  condicoesAtalhoSaude,
  pareceTelefoneOuDocumento,
  somenteDigitos,
} from "@/lib/leads/busca";
import { listLeadsQuerySchema } from "@/lib/validators/lead";

const dialect = new PgDialect();
const sqlDe = (expr: Parameters<PgDialect["sqlToQuery"]>[0]) =>
  dialect.sqlToQuery(expr);

describe("busca de leads", () => {
  describe("somenteDigitos", () => {
    it("tira máscara de telefone e CPF", () => {
      expect(somenteDigitos("(47) 99999-9999")).toBe("47999999999");
      expect(somenteDigitos("123.456.789-00")).toBe("12345678900");
      expect(somenteDigitos("+55 47 9 9999-9999")).toBe("5547999999999");
    });
  });

  describe("pareceTelefoneOuDocumento", () => {
    it("reconhece telefone e CPF com ou sem máscara", () => {
      expect(pareceTelefoneOuDocumento("(47) 99999-9999")).toBe(true);
      expect(pareceTelefoneOuDocumento("47999")).toBe(true);
      expect(pareceTelefoneOuDocumento("123.456.789-00")).toBe(true);
      expect(pareceTelefoneOuDocumento("+55 47")).toBe(true);
    });
    it("não trata nome nem e-mail como número", () => {
      expect(pareceTelefoneOuDocumento("Maria")).toBe(false);
      expect(pareceTelefoneOuDocumento("ana2")).toBe(false);
      expect(pareceTelefoneOuDocumento("a@b.com")).toBe(false);
    });
    it("exige 3 dígitos ou mais", () => {
      expect(pareceTelefoneOuDocumento("47")).toBe(false);
      expect(pareceTelefoneOuDocumento("(4)")).toBe(false);
    });
  });

  describe("condicaoBusca", () => {
    it("texto vazio não gera condição", () => {
      expect(condicaoBusca("", "admin")).toBeUndefined();
      expect(condicaoBusca("   ", "consultor")).toBeUndefined();
    });

    it("nome: procura em nome, e-mail, CPF e WhatsApp, sem comparar dígitos", () => {
      const q = sqlDe(condicaoBusca("Maria", "admin")!);
      expect(q.sql).toContain('"nome"');
      expect(q.sql).toContain('"email"');
      expect(q.sql).toContain('"cpf"');
      expect(q.sql).toContain('"whatsapp"');
      expect(q.sql).not.toContain("regexp_replace");
    });

    it("telefone com máscara: compara também só os dígitos", () => {
      const q = sqlDe(condicaoBusca("(47) 99999-9999", "consultor")!);
      expect(q.sql).toContain("regexp_replace");
      expect(q.params).toContain("%47999999999%");
    });

    it("marketing casa só pelo nome, mesmo digitando um número", () => {
      const q = sqlDe(condicaoBusca("(47) 99999-9999", "marketing")!);
      expect(q.sql).toContain('"nome"');
      expect(q.sql).not.toContain('"cpf"');
      expect(q.sql).not.toContain('"whatsapp"');
      expect(q.sql).not.toContain("regexp_replace");
    });
  });

  describe("atalhos dos cartões de saúde", () => {
    it("sem atalho, nenhuma condição", () => {
      expect(condicoesAtalhoSaude({})).toEqual([]);
    });

    it("cada atalho gera uma condição, e eles se combinam", () => {
      expect(condicoesAtalhoSaude({ ultimoContato: "esfriando" })).toHaveLength(1);
      expect(condicoesAtalhoSaude({ sla: "atrasado" })).toHaveLength(1);
      expect(condicoesAtalhoSaude({ acao: "pendente" })).toHaveLength(1);
      expect(
        condicoesAtalhoSaude({ ultimoContato: "esfriando", sla: "atrasado", acao: "pendente" }),
      ).toHaveLength(3);
    });

    it("esfriando usa 5 dias, como o contador do cartão", () => {
      const q = sqlDe(condicoesAtalhoSaude({ ultimoContato: "esfriando" })[0]!);
      expect(q.sql).toContain("INTERVAL '5 days'");
      expect(q.sql).toContain("evento_sistema");
    });

    it("SLA atrasado usa 30 minutos e exige status novo sem interação manual", () => {
      const q = sqlDe(condicoesAtalhoSaude({ sla: "atrasado" })[0]!);
      expect(q.sql).toContain("INTERVAL '30 minutes'");
      expect(q.sql).toContain("'novo'");
    });

    it("aguardando ação cobre novo, conversa inicial e aguardando documentação", () => {
      const q = sqlDe(condicoesAtalhoSaude({ acao: "pendente" })[0]!);
      expect(q.sql).toContain("INTERVAL '2 hours'");
      expect(q.sql).toContain("INTERVAL '24 hours'");
      expect(q.sql).toContain("'aguardando_documentacao'");
    });
  });

  describe("validador da listagem", () => {
    it("aceita os atalhos conhecidos", () => {
      const r = listLeadsQuerySchema.parse({
        ultimoContato: "esfriando",
        sla: "atrasado",
        acao: "pendente",
      });
      expect(r.ultimoContato).toBe("esfriando");
      expect(r.sla).toBe("atrasado");
      expect(r.acao).toBe("pendente");
    });

    it("valor desconhecido vira sem filtro, sem derrubar a página", () => {
      const r = listLeadsQuerySchema.parse({ ultimoContato: "xpto", sla: "?" });
      expect(r.ultimoContato).toBeUndefined();
      expect(r.sla).toBeUndefined();
    });
  });
});
