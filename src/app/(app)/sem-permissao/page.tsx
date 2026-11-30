import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export default function SemPermissaoPage() {
  return (
    <EmptyState
      className="py-24"
      title="Sem permissão"
      description="Você não tem permissão para abrir esta área. Se acha que é um engano, fale com um administrador."
      action={
        <Button nativeButton={false} render={<Link href="/leads">Voltar para Leads</Link>} />
      }
    />
  );
}
