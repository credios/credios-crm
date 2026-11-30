"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AbaFicha } from "@/lib/leads/situacao";
import { cn } from "@/lib/utils";

// Corpo da ficha (plano de design, 3.2): painel de dados de 344 px à esquerda e
// abas à direita. Abaixo de 1100 px o painel vira a aba "Dados" e tudo cabe numa
// coluna. A aba atual fica num contexto para o "Próximo passo" e a "Situação"
// (que ficam fora do corpo) poderem levar o usuário a uma aba.

type Contexto = {
  aba: AbaFicha;
  irPara: (aba: AbaFicha) => void;
};

const FichaAbasContexto = createContext<Contexto | null>(null);

const ABAS_VALIDAS: AbaFicha[] = ["atividade", "dados", "conversa", "credito", "documentos"];

export function FichaAbasProvider({
  abaInicial,
  children,
}: {
  abaInicial: AbaFicha;
  children: ReactNode;
}) {
  const [aba, setAba] = useState<AbaFicha>(abaInicial);

  // Endereço com âncora (/leads/…#documentos) abre direto na aba.
  useEffect(() => {
    const aplicar = () => {
      const alvo = window.location.hash.replace("#", "") as AbaFicha;
      if (ABAS_VALIDAS.includes(alvo)) setAba(alvo);
    };
    const quadro = requestAnimationFrame(aplicar);
    window.addEventListener("hashchange", aplicar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("hashchange", aplicar);
    };
  }, []);

  const irPara = useCallback((destino: AbaFicha) => {
    setAba(destino);
    // Em coluna única a lista de abas pode estar fora da tela.
    requestAnimationFrame(() => {
      document
        .getElementById("ficha-abas")
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }, []);

  const valor = useMemo(() => ({ aba, irPara }), [aba, irPara]);
  return <FichaAbasContexto.Provider value={valor}>{children}</FichaAbasContexto.Provider>;
}

export function useFichaAbas(): Contexto {
  const ctx = useContext(FichaAbasContexto);
  // Fora do provedor (fixture, teste), as chamadas viram no-op.
  return ctx ?? { aba: "atividade", irPara: () => {} };
}

const CONSULTA_LARGO = "(min-width: 1100px)";

function assinarLargura(aoMudar: () => void) {
  const mql = window.matchMedia(CONSULTA_LARGO);
  mql.addEventListener("change", aoMudar);
  return () => mql.removeEventListener("change", aoMudar);
}

/** Janela com 1100 px ou mais (painel ao lado). No servidor, assume desktop. */
function useJanelaLarga(): boolean {
  return useSyncExternalStore(
    assinarLargura,
    () => window.matchMedia(CONSULTA_LARGO).matches,
    () => true,
  );
}

export type AbaDef = {
  id: Exclude<AbaFicha, "dados">;
  rotulo: string;
  /** Contador no rótulo: número ou "2/6". */
  contador?: string | number | null;
  conteudo: ReactNode;
  /** Mantém montada ao trocar de aba (preserva o texto digitado). */
  manter?: boolean;
};

export function LeadFichaCorpo({
  painel,
  abas,
}: {
  painel: ReactNode;
  abas: AbaDef[];
}) {
  const { aba, irPara } = useFichaAbas();
  const largo = useJanelaLarga();

  // Aba pedida que não existe (ex.: marketing não tem Atividade) ou "Dados" com
  // o painel ao lado: cai na primeira aba que existe.
  const ids: string[] = abas.map((a) => a.id);
  const primeira = ids[0] ?? "atividade";
  const ativa: string =
    aba === "dados" ? (largo ? primeira : "dados") : ids.includes(aba) ? aba : (ids[0] ?? "dados");

  // Sem nenhuma aba (nenhum bloco visível) e com o painel ao lado, só o painel.
  const semAbas = abas.length === 0 && largo;

  return (
    <div
      className={cn(
        "grid gap-6",
        largo ? (semAbas ? "grid-cols-1" : "grid-cols-[344px_minmax(0,1fr)]") : "grid-cols-1",
      )}
    >
      {largo && <aside className="min-w-0">{painel}</aside>}

      {(!largo || abas.length > 0) && (
        <div className="min-w-0" id="ficha-abas">
          <Tabs value={ativa} onValueChange={(v) => irPara(v as AbaFicha)}>
            <TabsList variant="line" className="overflow-x-auto">
              {abas.slice(0, 1).map((a) => (
                <TriggerAba key={a.id} aba={a} />
              ))}
              {!largo && (
                <TabsTrigger value="dados" className="flex-none">
                  Dados
                </TabsTrigger>
              )}
              {abas.slice(1).map((a) => (
                <TriggerAba key={a.id} aba={a} />
              ))}
            </TabsList>

            {abas.map((a) => (
              <TabsContent key={a.id} value={a.id} keepMounted={a.manter} className="pt-3">
                {a.conteudo}
              </TabsContent>
            ))}
            {!largo && (
              <TabsContent value="dados" className="pt-3">
                {painel}
              </TabsContent>
            )}
          </Tabs>
        </div>
      )}
    </div>
  );
}

function TriggerAba({ aba }: { aba: AbaDef }) {
  return (
    <TabsTrigger value={aba.id} className="flex-none">
      {aba.rotulo}
      {aba.contador != null && aba.contador !== "" && aba.contador !== 0 && (
        <Badge variant="count">{aba.contador}</Badge>
      )}
    </TabsTrigger>
  );
}
