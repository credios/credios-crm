import type { NextRequest } from "next/server";

/** As rotas públicas da agenda só respondem ao site da Credios. */
const ORIGENS_PERMITIDAS = new Set([
  "https://credios.com.br",
  "https://www.credios.com.br",
  "http://localhost:3000",
  "http://localhost:3001",
]);

export function corsAgenda(request: NextRequest): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  if (!ORIGENS_PERMITIDAS.has(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
