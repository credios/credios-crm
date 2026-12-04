import "server-only";

import { NextResponse, type NextRequest } from "next/server";

import { clientIp, rateLimit } from "@/lib/rate-limit";

// Utilitários das rotas /api/portal-parceiro/*. Essas rotas são públicas no
// middleware (o gate é a sessão do parceiro, checada em cada handler).

export function metaDoRequest(request: NextRequest) {
  return {
    ip: clientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
  };
}

/**
 * Barreira anti-CSRF pras rotas que mudam estado: o cookie é SameSite=Lax,
 * mas conferir o Origin fecha também o caso de subdomínio/site comprometido.
 * Navegador sempre manda Origin em POST; ausente (curl) passa.
 */
export function origemInvalida(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

/** 429 se o IP estourou o limite; senão null. */
export function limitar(
  request: NextRequest,
  chave: string,
  max: number,
  janelaMs: number,
): NextResponse | null {
  if (rateLimit(`pp:${chave}:${clientIp(request.headers)}`, max, janelaMs)) return null;
  return NextResponse.json(
    { error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." },
    { status: 429 },
  );
}

export async function lerJson(request: NextRequest): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// Códigos técnicos que as rotas usam por concisão → texto que o parceiro lê.
// Os formulários mostram `error` como veio; antes, sessão expirada aparecia
// como "unauthorized" na tela, sem dizer o que fazer.
const MENSAGEM_AO_PARCEIRO: Record<string, string> = {
  unauthorized:
    "Sua sessão expirou. Entre de novo no portal em outra aba e volte aqui — o que você digitou continua nesta tela.",
  forbidden: "Não conseguimos confirmar o envio. Recarregue a página e tente de novo.",
  "não encontrado": "Não encontramos este item. Ele pode ter sido removido — recarregue a página.",
  inválido: "Algo não saiu como esperado. Recarregue a página e tente de novo.",
};

export const erro = (mensagem: string, status = 400, extra?: Record<string, unknown>) =>
  NextResponse.json(
    {
      error: MENSAGEM_AO_PARCEIRO[mensagem] ?? mensagem,
      // Código estável pra quem precisar reagir (ex.: tela de sessão expirada).
      ...(status === 401 ? { codigo: "sessao_expirada" } : {}),
      ...extra,
    },
    { status },
  );

/**
 * Downloads (PDF de contrato, simulação, comprovante) são navegação GET: sem
 * sessão, mandar pro login em vez de abrir uma página com JSON cru.
 */
export function irParaLogin(request: NextRequest): NextResponse {
  return NextResponse.redirect(new URL("/portal-parceiro/entrar", request.url), 303);
}
