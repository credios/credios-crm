import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { parceiros } from "../../../../../../../db/schema";
import { getAppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { podeGerirParceiro } from "@/lib/parceiros/acesso";
import { mesclarContratoPrevia, normalizarProdutos } from "@/lib/portal-parceiro/contrato/previa";

type Ctx = { params: Promise<{ id: string }> };

/** Percentual da prévia: o informado, a tabela vigente (null) ou o do cadastro. */
const bps = (v: string | null, doCadastro: number | null) => {
  if (v === "tabela") return null;
  if (v == null || v === "") return doCadastro;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : doCadastro;
};

// GET /api/parceiros/[id]/contratos/previa?produtos=CGI,CONDOMINIO&cgi=300&cond=tabela
// Texto do contrato que "Emitir contrato" vai gerar — nada é gravado. `cgi` e
// `cond`: número em bps = percentual combinado; "tabela" = tabela vigente (o que
// a emissão recebe como null); ausente = o que está no cadastro.
export async function GET(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const [p] = await db.select().from(parceiros).where(eq(parceiros.id, id)).limit(1);
  if (!p || !podeGerirParceiro(user, p)) {
    return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  }
  const sp = request.nextUrl.searchParams;
  const produtos = normalizarProdutos((sp.get("produtos") ?? "").split(","));
  if (produtos.length === 0) return NextResponse.json({ error: "Marque um produto." }, { status: 400 });

  const html = mesclarContratoPrevia(
    {
      nome: p.nome,
      empresa: sp.get("empresa") || p.empresa,
      cpfCnpj: limparDocumento(sp.get("doc") || p.cpfCnpj) || "",
      email: sp.get("email") || p.email || "",
      whatsapp: p.whatsapp,
      comissaoPadraoBps: bps(sp.get("cgi"), p.comissaoPadraoBps),
      comissaoCondominioBps: bps(sp.get("cond"), p.comissaoCondominioBps),
      representanteNome: sp.get("repNome") || p.representanteNome,
      representanteCpf: sp.get("repCpf") || p.representanteCpf,
      produtos,
    },
    produtos,
  );
  return NextResponse.json({ html });
}
