import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizarCodigoVerificacao } from "@/lib/portal-parceiro/tokens";

export const metadata = { title: "Verificar contrato" };

type Props = { searchParams: Promise<{ codigo?: string | string[] }> };

export default async function VerificarPage({ searchParams }: Props) {
  const { codigo: bruto } = await searchParams;
  const codigo = Array.isArray(bruto) ? bruto[0] : bruto;
  if (codigo?.trim()) {
    // Aceita como a pessoa digita ("crd abcd efgh", sem hífens) e leva pra URL
    // canônica; código fora do formato segue como veio e a página mostra
    // "não encontrado".
    const canonico = normalizarCodigoVerificacao(codigo) ?? codigo.trim().toUpperCase();
    redirect(`/portal-parceiro/verificar/${encodeURIComponent(canonico)}`);
  }
  return (
    <form className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Verificar contrato</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Informe o código impresso no rodapé do contrato para conferir a autenticidade.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="vf-codigo">Código de verificação</Label>
        <Input id="vf-codigo" name="codigo" placeholder="CRD-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false} required />
      </div>
      <Button type="submit" className="w-full">Verificar</Button>
    </form>
  );
}
