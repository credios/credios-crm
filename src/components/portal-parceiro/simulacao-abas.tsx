"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Um simulador por produto habilitado; com um só, sem abas. */
export function SimulacaoAbas({
  abas,
}: {
  abas: { produto: string; rotulo: string; conteudo: React.ReactNode }[];
}) {
  if (abas.length === 1) return abas[0]!.conteudo;
  return (
    <Tabs defaultValue={abas[0]?.produto} className="gap-6">
      <TabsList variant="line" aria-label="Produto" className="group-data-horizontal/tabs:data-[variant=line]:h-11">
        {abas.map((a) => (
          <TabsTrigger key={a.produto} value={a.produto}>
            {a.rotulo}
          </TabsTrigger>
        ))}
      </TabsList>
      {abas.map((a) => (
        // Montadas sempre: trocar de aba não apaga o que foi digitado.
        <TabsContent key={a.produto} value={a.produto} keepMounted>
          {a.conteudo}
        </TabsContent>
      ))}
    </Tabs>
  );
}
