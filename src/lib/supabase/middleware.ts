import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Rotas que NÃO exigem autenticação Supabase. CADA uma deve ter seu próprio
// gate (secret header, IP allowlist, etc) dentro do handler.
const PUBLIC_PATH_PREFIXES = [
  "/login",
  "/recuperar-senha",
  "/auth/callback",
  "/auth/logout",
  "/desafio-mfa",
  "/api/webhooks", // gate: x-webhook-secret
  "/api/cron", // gate: Authorization: Bearer ${CRON_SECRET} (Vercel Cron)
  "/api/internal", // gate: Authorization: Bearer ${CRON_SECRET} (ações internas server-side)
  "/api/public", // gate: token HMAC no path (agenda pública do simulador)
  "/agendar", // página pública de agendamento (gate: token HMAC na URL)
  "/condominio/", // simulação do condomínio (gate: token do link, validado na página)
  "/falar", // atalho do lembrete para o WhatsApp do consultor (gate: id da reunião)
  "/api/version", // só retorna o SHA do commit — info já pública no GitHub
  "/portal", // gate: token do portal de documentos (validado no handler)
  "/api/portal", // gate: token do portal (upload/validação no handler)
  // Portal do PARCEIRO: login próprio (cookie cp_sessao), sem Supabase Auth.
  // Já casavam pelos prefixos /portal e /api/portal acima — explícitos aqui
  // pra ninguém "arrumar" o prefixo e trancar o portal sem perceber.
  "/portal-parceiro", // gate: exigirParceiro() em cada página da área logada
  "/api/portal-parceiro", // gate: getParceiroSessao() em cada handler
  "/api/mcp", // conector do Claude — gate: Bearer do OAuth do Supabase (lib/mcp/acesso)
  "/.well-known/oauth-protected-resource", // descoberta do login do conector (sem dado)
  "/api/whatsapp", // gate: verify token (GET) + assinatura X-Hub-Signature-256 do Meta
  "/privacidade", // página legal pública (Meta/LGPD) — sem dados sensíveis
  "/termos", // página legal pública
  "/exclusao-de-dados", // página legal pública (instruções de exclusão)
];

// Rotas que, se acessadas por usuário já autenticado, devem ser redirecionadas para a app.
const AUTH_ONLY_PUBLIC_PREFIXES = ["/login", "/recuperar-senha"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATH_PREFIXES.some((p) => pathname.startsWith(p));
}

function isAuthOnlyPublicPath(pathname: string): boolean {
  return AUTH_ONLY_PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANTE: getClaims() é a única chamada entre createServerClient e o
  // return. Inserir lógica entre eles pode silenciosamente deslogar usuários
  // (ver docs do @supabase/ssr). Ela também renova a sessão vencida.
  //
  // getClaims (era getUser): com as chaves de assinatura assimétricas do
  // Supabase Auth, valida o JWT localmente — zero ida ao servidor do Auth por
  // navegação. Sem elas, cai sozinha no getUser (mesmo custo de antes).
  const { data: claimsData } = await supabase.auth.getClaims();
  // `client_id` = token do conector do Claude, que não vale como sessão do CRM.
  const claims = claimsData?.claims;
  const user = claims?.sub && !claims.client_id ? { id: claims.sub } : null;

  const path = request.nextUrl.pathname;

  // Logado e tentando acessar /login ou /recuperar-senha → manda para a app.
  if (user && isAuthOnlyPublicPath(path)) {
    return NextResponse.redirect(new URL("/leads", request.url));
  }

  // Rotas públicas em geral: passa.
  if (isPublicPath(path)) {
    return supabaseResponse;
  }

  // Raiz: redireciona conforme estado de auth.
  if (path === "/") {
    return NextResponse.redirect(
      new URL(user ? "/leads" : "/login", request.url),
    );
  }

  // Demais rotas: exigem autenticação.
  if (!user) {
    const loginUrl = new URL("/login", request.url);
    if (path !== "/") {
      loginUrl.searchParams.set("redirectTo", path + request.nextUrl.search);
    }
    return NextResponse.redirect(loginUrl);
  }

  // API autenticada: sessão com MFA cadastrado mas NÃO verificado (aal1 com
  // nextLevel aal2) não pode chamar a API — senão o TOTP protege só as
  // páginas e uma senha vazada opera tudo via fetch direto. As páginas já
  // redirecionam pra /desafio-mfa no layout; aqui é a barreira da API.
  if (path.startsWith("/api")) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel === "aal1" && aal?.nextLevel === "aal2") {
      return NextResponse.json(
        { error: "mfa_required" },
        { status: 401 },
      );
    }
  }

  return supabaseResponse;
}
