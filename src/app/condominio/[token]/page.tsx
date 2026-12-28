import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { CondominioPagina } from "@/components/condominio-link/pagina";
import { CondominioVencido } from "@/components/condominio-link/avisos";
import { paginaDoLink, urlDoLink } from "@/lib/condominio/link";
import { lerEscolha } from "@/lib/condominio/simulacao";
import { oCondominio } from "@/lib/condominio/textos";

export const dynamic = "force-dynamic";

const carregar = cache(paginaDoLink);

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dados = await carregar((await params).token);
  // É a prévia do WhatsApp: só o nome do condomínio, nenhum valor.
  const title = dados ? `Crédito para ${oCondominio(dados.condominio.nome)}` : "Simulação de crédito";
  const description = "Simule o valor, a carência e o prazo, e veja os documentos e o texto para a ata.";
  return {
    title: `${title} · Credios`,
    description,
    openGraph: { title, description, siteName: "Credios", locale: "pt_BR", type: "website" },
    robots: { index: false, follow: false },
    // O endereço é o acesso do condomínio: não vaza para outros sites.
    referrer: "no-referrer",
  };
}

export default async function CondominioPage({ params, searchParams }: Props) {
  const { token } = await params;
  const dados = await carregar(token);
  if (!dados) notFound();

  const { condominio, condicoes, limites, inicial, validaAte, contato } = dados;
  if (dados.vencido) {
    return <CondominioVencido token={token} nome={condominio.nome} validaAte={validaAte} contato={contato} />;
  }

  const q = await searchParams;
  const um = (k: string) => (typeof q[k] === "string" ? q[k] : undefined);
  return (
    <CondominioPagina
      token={token}
      url={urlDoLink(token)}
      condominio={condominio}
      condicoes={condicoes}
      limites={limites}
      validaAte={validaAte}
      contato={contato}
      valorPedido={inicial.valor}
      unidadesDoCadastro={dados.unidadesDoCadastro}
      escolhaInicial={lerEscolha({ v: um("v"), c: um("c"), p: um("p"), u: um("u") }, inicial, condicoes, limites)}
    />
  );
}
