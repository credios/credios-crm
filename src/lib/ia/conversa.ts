import Anthropic from "@anthropic-ai/sdk";

import { comReserva, formatoFalhou } from "@/lib/ia/modelos";

// Uma rodada de conversa com saída estruturada (JSON), usada pela Heloísa e
// pelo assistente do número do consultor.

// Cliente lazy: se ANTHROPIC_API_KEY não estiver setada, o construtor lança —
// e queremos que esse erro só apareça dentro da rodada (pego por quem chama),
// não no load do módulo (que derrubaria o endpoint todo).
let _anthropic: Anthropic | null = null;
function anthropic(): Anthropic {
  // maxRetries: o SDK re-tenta sozinho em 429/5xx/529 (overload) com backoff
  // exponencial. Rodamos no after() do webhook (sem o teto de 5s do Meta), então
  // dá pra ter paciência e aguentar picos de sobrecarga da API.
  if (!_anthropic) _anthropic = new Anthropic({ maxRetries: 5 });
  return _anthropic;
}

/** Mensagem pronta pra API (texto, ou texto + imagem/PDF do cliente). */
export type Mensagem = Anthropic.MessageParam;

type Rodada = {
  /** Quem fala, para os logs e erros ("heloisa", "assistente"). */
  quem: string;
  /** Texto estável (vai para o cache do provedor). */
  sistema: string;
  /** Contexto desta conversa e correções, na ordem. */
  contexto: string[];
  mensagens: Mensagem[];
  schema: Record<string, unknown>;
};

/** Devolve o JSON em texto ou lança (quem chama decide o que fazer sem resposta). */
export function gerarJson(r: Rodada): Promise<string> {
  return comReserva((modelo, pedido) => gerarNo(modelo, pedido, r));
}

async function gerarNo(
  modelo: string,
  pedido: Anthropic.RequestOptions | undefined,
  r: Rodada,
): Promise<string> {
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: r.sistema, cache_control: { type: "ephemeral" } },
    ...r.contexto.map((text) => ({ type: "text" as const, text })),
  ];
  const base = {
    model: modelo,
    // Inclui o pensamento adaptativo (conta no max_tokens mesmo sem aparecer).
    max_tokens: 8192,
    messages: r.mensagens,
  };
  const comFormato = () =>
    anthropic().messages.create({
      ...base,
      system,
      output_config: { effort: "low", format: { type: "json_schema", schema: r.schema } },
    }, pedido);
  let response: Anthropic.Message;
  try {
    response = await comFormato();
    // Resposta fora do formato (HTTP 200): descarta e repete uma vez.
    if (formatoFalhou(response.stop_reason)) {
      console.warn(`[${r.quem}] resposta fora do formato — repetindo`);
      response = await comFormato();
    }
  } catch (e) {
    // Rede de segurança: se a API recusar o schema (400), a conversa não pode
    // parar — repete pedindo o JSON pelo prompt; quem lê é tolerante.
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    console.error(`[${r.quem}] saída estruturada recusada — repetindo sem schema:`, e.message);
    response = await anthropic().messages.create({
      ...base,
      system: [
        ...system,
        {
          type: "text",
          text: `Responda SOMENTE com um objeto JSON (sem texto fora dele) que siga este JSON Schema:\n${JSON.stringify(r.schema)}`,
        },
      ],
      output_config: { effort: "low" },
    }, pedido);
  }

  if (formatoFalhou(response.stop_reason)) {
    throw new Error(`${r.quem}: resposta fora do formato duas vezes`);
  }
  if (response.stop_reason === "refusal") {
    throw new Error(`${r.quem}: resposta recusada pelo modelo`);
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error(`${r.quem}: resposta cortada (max_tokens)`);
  }

  // Lê por tipo de bloco: com pensamento adaptativo a resposta pode começar
  // com um bloco `thinking` (vazio) antes do texto.
  return response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}
