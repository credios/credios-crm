import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { CrediosLogo } from "@/components/shared/credios-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { decidirAutorizacao } from "./actions";
import { lerPedido } from "./autorizacao";

export const metadata: Metadata = {
  title: "Conectar o Claude ao CRM",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ authorization_id?: string; erro?: string }> };

export default async function AutorizarConectorPage({ searchParams }: Props) {
  const { authorization_id, erro } = await searchParams;
  const pedido = await lerPedido(typeof authorization_id === "string" ? authorization_id : undefined);
  if (pedido.tipo === "ja-autorizado") redirect(pedido.voltarPara);

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="space-y-3 text-center">
        <CrediosLogo size="lg" className="mx-auto" />
        <div className="space-y-1">
          <CardTitle className="text-xl">Conectar o Claude ao CRM</CardTitle>
          <CardDescription>
            {pedido.tipo === "pendente"
              ? `Você está como ${pedido.nome} (${pedido.email})`
              : "Não foi possível conectar"}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        {pedido.tipo === "recusado" ? (
          <>
            <p className="text-center text-muted-foreground">{pedido.motivo}</p>
            <Link href="/" className={buttonVariants({ variant: "outline", className: "w-full" })}>
              Ir para o CRM
            </Link>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <p className="font-medium">O Claude vai poder ver, só dos seus leads:</p>
              <p className="text-muted-foreground">
                sua mesa, a lista e a ficha dos leads (com telefone, e-mail e renda declarada), o
                histórico, as conversas de WhatsApp, as anotações e as suas reuniões.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-medium">Não vai poder:</p>
              <p className="text-muted-foreground">
                alterar nada no CRM, enviar mensagens, nem ver CPF, score, banco aprovador, valor
                liberado ou comissão.
              </p>
            </div>
            <p className="text-muted-foreground">
              Autorize somente se foi você que acabou de pedir essa conexão no Claude.
            </p>
            {erro ? (
              <p role="alert" className="text-destructive">
                Não deu certo. Tente de novo; se continuar, volte ao Claude e refaça a conexão.
              </p>
            ) : null}
            <form action={decidirAutorizacao} className="flex gap-3">
              <input type="hidden" name="authorization_id" value={pedido.id} />
              <Button type="submit" name="decisao" value="recusar" variant="outline" className="flex-1">
                Recusar
              </Button>
              <Button type="submit" name="decisao" value="autorizar" className="flex-1">
                Autorizar
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
