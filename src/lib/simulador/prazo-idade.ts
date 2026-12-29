// Os prazos da simulação que cabem na idade de quem pede (owner, 29/12/2026):
// uma pessoa de 73 anos recebia parcelas em até 240 meses. Mesma régua da
// pré-análise: o contrato termina até os 80 anos. Puro.

import { idadeEm, parseData, prazoMaximoPelaIdade } from "@/lib/pre-analise/politica";

import type { SimulacaoFaixaConfig } from "./faixa-config";

/** `limitadoPelaIdade`: algum prazo da configuração ficou de fora. */
export type ConfigDoCliente = SimulacaoFaixaConfig & { limitadoPelaIdade?: boolean };

/**
 * A configuração só com os prazos que terminam até os 80 anos. Sem a data de
 * nascimento, ou com uma data impossível, nada muda. `prazos` vazio = nenhum
 * cabe: não há simulação a mostrar.
 */
export function configPelaIdade(
  config: SimulacaoFaixaConfig,
  nascimento: string | null | undefined,
  hoje: Date = new Date(),
): ConfigDoCliente {
  const data = parseData(nascimento);
  if (!data) return config;
  const idade = idadeEm(data, hoje);
  if (idade < 18 || idade > 110) return config;
  const max = prazoMaximoPelaIdade(data, hoje);
  const prazos = config.prazos.filter((p) => p <= max);
  if (prazos.length === config.prazos.length) return config;
  return {
    ...config,
    prazos,
    prazoDestaque: prazos.includes(config.prazoDestaque) ? config.prazoDestaque : (prazos.at(-1) ?? config.prazoDestaque),
    limitadoPelaIdade: true,
  };
}
