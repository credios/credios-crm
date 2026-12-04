import { NextResponse, type NextRequest } from "next/server";

import { ehHostDoPortal, loginSemCookie, rotaNoHostDoPortal } from "@/lib/portal-parceiro/host";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  // Domínio do portal de parceiros: só o portal existe nesse host. Decidido
  // antes de qualquer coisa de sessão — o CRM interno nem é alcançado por ele.
  if (ehHostDoPortal(request.headers.get("host"))) {
    const d = rotaNoHostDoPortal(request.nextUrl.pathname);
    if (d.tipo === "redirecionar") {
      return NextResponse.redirect(
        d.externo ? d.destino : new URL(d.destino, request.url),
      );
    }
  }
  // Área logada do portal sem cookie de sessão: 307 para o login já aqui, com
  // o caminho de volta (sem isso a página respondia 200 e redirecionava pelo
  // navegador). O gate de verdade continua em cada página.
  const login = loginSemCookie(request.nextUrl.pathname, request.cookies.has("cp_sessao"));
  if (login) return NextResponse.redirect(new URL(login, request.url));
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Casa todos os paths exceto:
     * - _next/static, _next/image, favicon.ico
     * - arquivos de imagem (svg, png, jpg, jpeg, gif, webp) FORA de /api/.
     *
     * O "fora de /api/" importa: sem ele, `/api/qualquer-coisa.png` pulava o
     * proxy inteiro — a barreira de MFA e o isolamento do host do portal.
     * Coberto em tests/proxy-matcher.test.ts.
     */
    "/((?!_next/static|_next/image|favicon.ico|(?!api/).*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
