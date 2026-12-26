import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Os "Números do painel" (Painel executivo) quebraram porque uma consulta
// seguiu lendo uma view que a migration 0057 apagou do banco.

const executadas: string[] = [];
const execute = vi.fn(async (q: SQL) => {
  executadas.push(new PgDialect().sqlToQuery(q).sql);
  return [
    { mes: "2026-08", comissao: "1000", liberado: "50000", ticket: "25000.0", ciclo: "42.5" },
    { mes: "2026-09", comissao: "3000", liberado: "90000", ticket: "30000.0", ciclo: null },
  ];
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/db", () => ({ db: { execute } }));

const { fetchSparkRevenue } = await import("@/lib/reports/queries");

beforeEach(() => {
  executadas.length = 0;
});

describe("linhas de tendência dos Números do painel", () => {
  it.each([undefined, "CGI", "CONDOMINIO"] as const)("lê direto de leads (produto: %s)", async (produto) => {
    const spark = await fetchSparkRevenue(6, produto);

    expect(executadas).toHaveLength(1);
    expect(executadas[0]).toMatch(/from public\.leads/i);
    expect(executadas[0]).not.toMatch(/\bmv_/);
    if (produto) expect(executadas[0]).toContain(`produto = '${produto}'`);
    else expect(executadas[0]).not.toContain("produto =");
    expect(spark.comissao).toEqual([
      { mes: "2026-08", valor: 1000 },
      { mes: "2026-09", valor: 3000 },
    ]);
    expect(spark.cicloMedio.map((p) => p.valor)).toEqual([42.5, 0]);
  });
});

describe("tabelas e views apagadas por migration", () => {
  const raiz = join(__dirname, "..");

  /** Nomes que alguma migration apagou e nenhuma recriou depois. */
  function apagadas(): string[] {
    const pasta = join(raiz, "db/migrations");
    const vivas = new Map<string, boolean>();
    for (const arq of readdirSync(pasta).filter((a) => a.endsWith(".sql")).sort()) {
      const texto = readFileSync(join(pasta, arq), "utf8").replace(/--.*$/gm, "");
      const comandos = texto.matchAll(
        /\b(create|drop)\s+(?:table|materialized\s+view|(?:or\s+replace\s+)?view)\s+(?:if\s+(?:not\s+)?exists\s+)?(?:"?public"?\.)?"?(\w+)"?/gi,
      );
      for (const [, acao, nome] of comandos) vivas.set(nome!, acao!.toLowerCase() === "create");
    }
    return [...vivas].filter(([, viva]) => !viva).map(([nome]) => nome);
  }

  function arquivosTs(pasta: string): string[] {
    return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
      const caminho = join(pasta, e.name);
      if (e.isDirectory()) return arquivosTs(caminho);
      return /\.tsx?$/.test(e.name) ? [caminho] : [];
    });
  }

  it("nenhum código do app lê o que já não existe no banco", () => {
    const nomes = apagadas();
    expect(nomes).toEqual(expect.arrayContaining(["mv_leads_diarios", "mv_fechados_diarios"]));

    // Só em posição de SQL: "tarefas" também é palavra comum no código.
    const alt = nomes.join("|");
    const usos = new RegExp(`\\bpublic\\.(${alt})\\b|\\b(from|join|into|update)\\s+"?(${alt})\\b`, "i");
    const culpados = arquivosTs(join(raiz, "src")).filter((arq) => {
      const semComentarios = readFileSync(arq, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|\s)\/\/.*$/gm, "");
      return usos.test(semComentarios);
    });
    expect(culpados).toEqual([]);
  });
});
