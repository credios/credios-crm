import Link from "next/link";

import { CREDIOS } from "@/lib/portal-parceiro/contrato/modelo";

/** Página de cadastro fechada, ou link da conversa que venceu ou já foi usado. */
export function CadastroFechado({ linkVencido = false }: { linkVencido?: boolean }) {
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">
        {linkVencido ? "Este link não vale mais" : "Cadastro em atualização"}
      </h1>
      <p className="text-sm text-muted-foreground">
        {linkVencido
          ? "O link vale por 7 dias e só pode ser usado uma vez. Se você já enviou o cadastro, confira o seu e-mail. Se não, peça um novo link na conversa do WhatsApp."
          : "Estamos ajustando o cadastro de parceiros. Enquanto isso, fale com a gente que ajudamos você a começar."}
      </p>
      <p className="text-sm">
        Escreva para{" "}
        <a href={`mailto:${CREDIOS.emailParcerias}`} className="text-primary hover:underline">
          {CREDIOS.emailParcerias}
        </a>
        .
      </p>
      <p className="pt-1 text-sm">
        <Link href="/portal-parceiro/entrar" className="inline-flex min-h-11 items-center text-primary hover:underline">
          Já sou parceiro e quero entrar
        </Link>
      </p>
    </div>
  );
}
