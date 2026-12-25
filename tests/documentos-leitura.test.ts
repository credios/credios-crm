import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

import { motivoDoErro } from "@/lib/documentos/leitura";
import { horaDaEscolha } from "@/lib/portal/registrar";

const erro = (status: number, message: string) =>
  Anthropic.APIError.generate(
    status,
    { type: "error", error: { type: "invalid_request_error", message } },
    message,
    new Headers(),
  );

describe("motivoDoErro: só culpa o arquivo quando o problema é dele", () => {
  it("senha, arquivo corrompido e páginas demais", () => {
    expect(motivoDoErro(erro(400, "The PDF specified is password protected."))).toBe("senha");
    expect(motivoDoErro(erro(400, "The PDF specified was not valid."))).toBe("nao_abre");
    expect(motivoDoErro(erro(400, "A maximum of 100 PDF pages may be provided."))).toBe("nao_conferido");
    expect(motivoDoErro(erro(413, "Request too large"))).toBe("nao_conferido");
  });

  it("falta de crédito, limite e queda do serviço não são culpa do arquivo", () => {
    expect(motivoDoErro(erro(400, "Your credit balance is too low to access the Anthropic API."))).toBeNull();
    expect(motivoDoErro(erro(429, "rate limited"))).toBeNull();
    expect(motivoDoErro(erro(529, "Overloaded"))).toBeNull();
    expect(motivoDoErro(new Error("fetch failed"))).toBeNull();
  });
});

describe("horaDaEscolha: as páginas ficam na ordem em que o cliente escolheu", () => {
  const agora = Date.UTC(2026, 11, 28, 12);
  it("usa a hora da escolha quando ela faz sentido", () => {
    expect(horaDaEscolha(agora - 60_000, agora).getTime()).toBe(agora - 60_000);
  });
  it("relógio adiantado, de outro dia ou ausente → agora", () => {
    for (const v of [agora + 3_600_000, agora - 3 * 86_400_000, null, undefined, Number.NaN]) {
      expect(horaDaEscolha(v, agora).getTime()).toBe(agora);
    }
  });
});
