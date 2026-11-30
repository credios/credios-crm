"use client";

import { useRouter } from "next/navigation";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  PRODUTO_LABEL,
  PRODUTO_LABEL_CURTO,
  PRODUTOS_ATIVOS,
  type Produto,
} from "@/lib/produtos";

/**
 * Produto do lead novo, no alto do formulário: segmentado (CGI ou condomínio).
 * Trocar de produto troca o formulário, então vai para o endereço do produto.
 */
export function NovoLeadProduto({ produto }: { produto: Produto }) {
  const router = useRouter();
  return (
    <Tabs
      value={produto}
      onValueChange={(v) => {
        const p = v as Produto;
        if (p === produto) return;
        router.push(p === "CGI" ? "/leads/novo" : `/leads/novo?produto=${p}`);
      }}
      className="mb-5"
    >
      <TabsList aria-label="Produto">
        {PRODUTOS_ATIVOS.map((p) => (
          <TabsTrigger key={p} value={p} className="px-3">
            {/* No celular o nome curto: os dois nomes completos não cabem em 390 px. */}
            <span className="sm:hidden">{PRODUTO_LABEL_CURTO[p]}</span>
            <span className="hidden sm:inline">{PRODUTO_LABEL[p]}</span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
