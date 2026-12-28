import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ehIdDoMeta, lerAvisoDoMeta } from "@/lib/whatsapp/conexao";
import { ligarContaAoCrm } from "@/lib/whatsapp/conexao-conta";

const META = "https://www.facebook.com";
const aviso = (event: string, data: unknown) => JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event, data });

describe("lerAvisoDoMeta", () => {
  it("lê a conta conectada nos dois formatos do Meta", () => {
    const evento = "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING";
    expect(lerAvisoDoMeta(META, aviso(evento, { waba_id: "1234567890" }))).toEqual({
      tipo: "concluido",
      contaId: "1234567890",
    });
    expect(lerAvisoDoMeta(META, aviso(evento, { messaging_account_ids: ["9876543210"] }))).toEqual({
      tipo: "concluido",
      contaId: "9876543210",
    });
  });

  it("conclusão sem conta válida vira erro, não sucesso", () => {
    expect(lerAvisoDoMeta(META, aviso("FINISH", { waba_id: "../me" }))?.tipo).toBe("erro");
    expect(lerAvisoDoMeta(META, aviso("FINISH", null))?.tipo).toBe("erro");
  });

  it("separa desistência de erro", () => {
    expect(lerAvisoDoMeta(META, aviso("CANCEL", { current_step: "PHONE_NUMBER_SETUP" }))).toEqual({
      tipo: "cancelado",
      etapa: "PHONE_NUMBER_SETUP",
    });
    expect(lerAvisoDoMeta(META, aviso("ERROR", { error_message: "Sem permissão", error_code: 2655111 }))).toEqual({
      tipo: "erro",
      mensagem: "Sem permissão",
      codigo: "2655111",
    });
    expect(lerAvisoDoMeta(META, aviso("CANCEL", { error_message: "Falhou", error_id: "77" }))).toEqual({
      tipo: "erro",
      mensagem: "Falhou",
      codigo: "77",
    });
  });

  it("ignora outra origem e mensagem que não é do cadastro", () => {
    const ok = aviso("FINISH", { waba_id: "1234567890" });
    for (const origem of ["https://malfacebook.com", "https://facebook.com.golpe.com", "http://www.facebook.com", "null", ""]) {
      expect(lerAvisoDoMeta(origem, ok)).toBeNull();
    }
    expect(lerAvisoDoMeta(META, "cb=abc&domain=crm")).toBeNull();
    expect(lerAvisoDoMeta(META, "null")).toBeNull();
    expect(lerAvisoDoMeta(META, { type: "WA_EMBEDDED_SIGNUP" })).toBeNull();
    expect(lerAvisoDoMeta(META, JSON.stringify({ type: "outro", event: "FINISH" }))).toBeNull();
  });
});

describe("ehIdDoMeta", () => {
  it("só aceita dígitos", () => {
    expect(ehIdDoMeta("1610924586724979")).toBe(true);
    for (const v of ["", "123", "12345/../me", "12345?x=1", 1610924586724979, null]) expect(ehIdDoMeta(v)).toBe(false);
  });
});

describe("ligarContaAoCrm", () => {
  const CONTA = "1234567890";
  const fetchMock = vi.fn();
  const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

  beforeEach(() => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-de-teste");
    vi.stubGlobal("fetch", fetchMock.mockReset());
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("assina a conta e devolve os números dela", async () => {
    fetchMock.mockResolvedValueOnce(resposta({ success: true })).mockResolvedValueOnce(
      resposta({
        data: [
          { id: "1111111111", display_phone_number: "+55 47 90000-0000", verified_name: "Credios", is_on_biz_app: true, platform_type: "CLOUD_API" },
          { id: "2222222222", is_on_biz_app: false, platform_type: "NOT_APPLICABLE" },
        ],
      }),
    );
    expect(await ligarContaAoCrm(CONTA)).toEqual({
      ok: true,
      numeros: [
        { id: "1111111111", telefone: "+55 47 90000-0000", nome: "Credios", ligado: true },
        { id: "2222222222", telefone: null, nome: null, ligado: false },
      ],
    });
    const chamadas = fetchMock.mock.calls.map(([url, o]) => `${o.method} ${new URL(url).pathname}`);
    expect(chamadas).toEqual([`POST /v23.0/${CONTA}/subscribed_apps`, `GET /v23.0/${CONTA}/phone_numbers`]);
  });

  it("diferencia falta de acesso de falha do Meta", async () => {
    fetchMock.mockResolvedValueOnce(resposta({ error: { code: 200, message: "sem permissão" } }, 403));
    expect(await ligarContaAoCrm(CONTA)).toEqual({ ok: false, motivo: "acesso" });
    fetchMock.mockResolvedValueOnce(resposta({ error: { code: 2 } }, 500));
    expect(await ligarContaAoCrm(CONTA)).toEqual({ ok: false, motivo: "meta" });
    fetchMock.mockRejectedValueOnce(new Error("tempo esgotado"));
    expect(await ligarContaAoCrm(CONTA)).toEqual({ ok: false, motivo: "meta" });
  });

  it("não chama o Meta com identificador inválido", async () => {
    expect(await ligarContaAoCrm("me/accounts")).toEqual({ ok: false, motivo: "meta" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
