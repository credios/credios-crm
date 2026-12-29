import { describe, expect, it } from "vitest";

import {
  ACAO_ROTULO,
  descreverRegraAplicada,
  resumirAcao,
  resumirCondicoes,
} from "@/components/configuracoes/regras-texto";

const semNbsp = (s: string) => s.replace(/\u00a0/g, " ");

describe("textos das regras de roteamento", () => {
  it("as ações usam o vocabulário sem jargão", () => {
    expect(ACAO_ROTULO.round_robin_grupo).toBe("Revezar entre consultores");
    expect(ACAO_ROTULO.pool_nao_atribuido).toBe("Deixar sem dono (triagem manual)");
    for (const texto of Object.values(ACAO_ROTULO)) {
      expect(texto.toLowerCase()).not.toMatch(/pool|round-robin/);
    }
  });

  it("resume as condições em frases", () => {
    expect(resumirCondicoes({})).toBe("qualquer lead (sem condições)");
    expect(
      semNbsp(
        resumirCondicoes({
          valor_credito_min: 50_000_000,
          estado_in: ["SC", "PR"],
          horario_comercial: true,
        }),
      ),
    ).toBe("crédito a partir de R$ 500.000 · UF: SC, PR · no horário comercial");
    expect(resumirCondicoes({ produto_in: ["CONDOMINIO"], perfil_in: ["AA", "padrao"] })).toBe(
      "produto: Condomínio · perfil: AA, Padrão",
    );
    expect(resumirCondicoes({ valida_ate: "2026-12-31" })).toBe("vale até 31/12/2026");
    expect(resumirCondicoes({ horario_comercial: false })).toBe("fora do horário comercial");
  });

  const usuarios = [
    { id: "u1", nome: "Gabriel" },
    { id: "u2", nome: "Rodrigo" },
  ];

  it("resume a ação sem dizer pool nem round-robin", () => {
    expect(resumirAcao("atribuir_usuario", { usuario_id: "u1" }, usuarios)).toBe("atribui a Gabriel");
    expect(resumirAcao("atribuir_usuario", {}, usuarios)).toBe("atribui (falta escolher a pessoa)");
    expect(resumirAcao("round_robin_grupo", { grupo_usuarios: ["u1", "u2"] }, usuarios)).toBe(
      "reveza entre Gabriel, Rodrigo",
    );
    expect(resumirAcao("round_robin_grupo", { grupo_usuarios: [] }, usuarios)).toBe(
      "reveza entre consultores (falta escolher quem)",
    );
    expect(resumirAcao("pool_nao_atribuido", null, usuarios)).toBe("deixa sem dono (triagem manual)");
  });

  it("usuário que saiu da lista não vira identificador interno", () => {
    expect(resumirAcao("atribuir_usuario", { usuario_id: "697810d6-aaaa" }, usuarios)).not.toMatch(
      /697810d6/,
    );
    expect(resumirAcao("round_robin_grupo", { grupo_usuarios: ["u1", "zzz"] }, usuarios)).toBe(
      "reveza entre Gabriel, usuário inativo",
    );
  });

  it("traduz o resultado do motor de roteamento", () => {
    expect(descreverRegraAplicada("pool_default")).toBe("Nenhuma regra se aplicou");
    expect(descreverRegraAplicada("Crédito alto → pool (nenhum usuário elegível)")).toBe(
      "Crédito alto (sem consultor elegível no momento)",
    );
    expect(descreverRegraAplicada("Revezamento geral")).toBe("Revezamento geral");
  });
});
