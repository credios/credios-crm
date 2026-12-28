import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Sem isto, um cliente inexistente (link antigo, indicação removida) caía no
// 404 padrão do Next, em inglês e sem caminho de volta.
export default function NaoEncontrado() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-xl font-semibold">Não encontramos esta página</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        O link pode estar incompleto ou o item pode ter sido removido. Os seus clientes
        continuam na lista.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link
          href="/portal-parceiro/clientes"
          className={cn(buttonVariants({ className: "h-11 sm:h-9" }))}
        >
          Ver meus clientes
        </Link>
        <Link
          href="/portal-parceiro"
          className={cn(buttonVariants({
            variant: "outline",
            className: "h-11 sm:h-9",
          }))}
        >
          Ir para o início
        </Link>
      </div>
    </div>
  );
}
