import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { decidirEnvio } from "@/lib/leads/envio-site";
import { webhookLeadPayloadSchema } from "@/lib/validators/webhook";

const parcial = { id: "l1", completo: false };
const completo = { id: "l1", completo: true };

describe("decidirEnvio", () => {
  it("simulação nova cria o lead", () => {
    expect(decidirEnvio({ etapa: "criacao" }, null)).toEqual({ acao: "criar" });
    expect(decidirEnvio({}, null)).toEqual({ acao: "criar" });
  });

  it("1ª etapa reenviada não cria um segundo lead", () => {
    expect(decidirEnvio({ etapa: "criacao" }, parcial)).toEqual({ acao: "repetido", leadId: "l1" });
  });

  it("cadastro final sem lead_id completa o lead da 1ª etapa", () => {
    expect(decidirEnvio({ etapa: "completo" }, parcial)).toEqual({ acao: "atualizar", leadId: "l1" });
  });

  it("1ª etapa atrasada não passa por cima do cadastro final", () => {
    expect(decidirEnvio({ etapa: "criacao" }, completo)).toEqual({ acao: "repetido", leadId: "l1" });
    expect(decidirEnvio({ leadId: "l1", etapa: "criacao" }, completo)).toEqual({ acao: "repetido", leadId: "l1" });
  });

  it("quem volta e corrige a 1ª etapa atualiza o mesmo lead", () => {
    expect(decidirEnvio({ leadId: "l1", etapa: "criacao" }, parcial)).toEqual({ acao: "atualizar", leadId: "l1" });
  });

  it("sem envio_id vale o lead_id, como antes", () => {
    expect(decidirEnvio({ leadId: "l9" }, null)).toEqual({ acao: "atualizar", leadId: "l9" });
  });
});

describe("webhook — envio_id", () => {
  const base = { nome: "Fulano de Tal", whatsapp: "+5511999999999" };

  it("aceita o número da simulação", () => {
    const envio_id = "3f0e4a4e-95b1-4b7a-9f3e-0a1b2c3d4e5f";
    const r = webhookLeadPayloadSchema.parse({ ...base, envio_id, envio_etapa: "completo" });
    expect(r).toMatchObject({ envio_id, envio_etapa: "completo" });
  });

  it("número inválido não derruba o lead", () => {
    const r = webhookLeadPayloadSchema.safeParse({ ...base, envio_id: "x", envio_etapa: "y" });
    expect(r.success).toBe(true);
    expect(r.data?.envio_id).toBeUndefined();
  });
});
