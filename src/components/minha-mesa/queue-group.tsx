"use client";

import { useCallback, useSyncExternalStore, type ReactNode } from "react";

import { QueueRow } from "./queue-row";
import { Button } from "@/components/ui/button";
import {
  GRUPO_TITULO,
  ITENS_VISIVEIS_POR_GRUPO,
  type FilaItem,
  type GrupoMesa,
} from "@/lib/minha-mesa/grupos";

// Grupo da fila (plano de design, 2.4.2): título, contador ("5 de 12"), "ver
// todos / recolher" e UM contêiner com as linhas separadas por fio — não um
// cartão por item. Mostra 5 linhas; o estado aberto ou fechado fica no navegador.

type Props = {
  chave: GrupoMesa;
  /** Contagem real do grupo (pode ser maior que as linhas recebidas). */
  total: number;
  itens: FilaItem[];
  somenteLeitura: boolean;
  /** `chave` das linhas escondidas agora (resolvidas ou com "Desfazer" pendente). */
  ocultos: ReadonlySet<string>;
  onResolvido: (chave: string) => void;
  onOcultar: (chave: string) => void;
  onReexibir: (chave: string) => void;
  /** Texto de apoio sob as linhas (a faxina é dosada por dia). */
  rodape?: ReactNode;
};

const CHAVE_ARMAZENAMENTO = (g: GrupoMesa) => `crm:mesa:grupo:${g}`;
const EVENTO_PREFERENCIA = "crm:mesa:grupo";

/** "Ver todos" de um grupo, lembrado só neste navegador (nunca no banco). */
function useVerTodos(chave: GrupoMesa): [boolean, () => void] {
  const assinar = useCallback((aviso: () => void) => {
    window.addEventListener("storage", aviso);
    window.addEventListener(EVENTO_PREFERENCIA, aviso);
    return () => {
      window.removeEventListener("storage", aviso);
      window.removeEventListener(EVENTO_PREFERENCIA, aviso);
    };
  }, []);
  const ler = useCallback(() => {
    try {
      return window.localStorage.getItem(CHAVE_ARMAZENAMENTO(chave)) === "1";
    } catch {
      return false; // armazenamento bloqueado: o grupo abre recolhido
    }
  }, [chave]);
  const todos = useSyncExternalStore(assinar, ler, () => false);

  const alternar = useCallback(() => {
    try {
      window.localStorage.setItem(CHAVE_ARMAZENAMENTO(chave), ler() ? "0" : "1");
    } catch {
      /* idem */
    }
    window.dispatchEvent(new Event(EVENTO_PREFERENCIA));
  }, [chave, ler]);

  return [todos, alternar];
}

export function QueueGroup({
  chave,
  total,
  itens,
  somenteLeitura,
  ocultos,
  onResolvido,
  onOcultar,
  onReexibir,
  rodape,
}: Props) {
  const [todos, alternar] = useVerTodos(chave);

  const visiveis = itens.filter((i) => !ocultos.has(i.chave));
  // Os escondidos saem da contagem também.
  const totalAtual = Math.max(visiveis.length, total - (itens.length - visiveis.length));
  if (totalAtual === 0) return null;

  const mostradas = todos ? visiveis : visiveis.slice(0, ITENS_VISIVEIS_POR_GRUPO);
  const podeAlternar = visiveis.length > ITENS_VISIVEIS_POR_GRUPO;
  const contador =
    mostradas.length < totalAtual ? `${mostradas.length} de ${totalAtual}` : String(totalAtual);

  return (
    <section id={`grupo-${chave}`} className="scroll-mt-20" aria-label={GRUPO_TITULO[chave]}>
      <header className="mb-1.5 flex min-h-7 items-center gap-2">
        <h2 className="text-sm font-semibold tracking-tight text-fg-primary">
          {GRUPO_TITULO[chave]}
        </h2>
        <span className="text-xs tabular-nums text-fg-tertiary">{contador}</span>
        {podeAlternar && (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={alternar}>
            {todos ? "recolher" : "ver todos"}
          </Button>
        )}
      </header>
      <div
        role="list"
        className="divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-card"
      >
        {mostradas.map((item) => (
          <QueueRow
            key={item.chave}
            item={item}
            somenteLeitura={somenteLeitura}
            onResolvido={() => onResolvido(item.chave)}
            onOcultar={() => onOcultar(item.chave)}
            onReexibir={() => onReexibir(item.chave)}
          />
        ))}
      </div>
      {rodape && <div className="mt-1.5 text-xs text-fg-tertiary">{rodape}</div>}
    </section>
  );
}
