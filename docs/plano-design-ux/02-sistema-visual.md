> **Anexo 2 do [plano de design e experiência do CRM](../plano-design-ux-crm.md).** Sistema visual: diagnóstico, referências, tokens, componentes e desenho base das telas, entregue pelo agente de design e reproduzido sem edição. Onde a estrutura de uma tela difere do [anexo 1](01-especificacao-final.md), vale o anexo 1. "Print NN" são capturas de produção de 30/11/2026 (perfil admin); não foram versionadas porque mostram dados de clientes.

# Plano de design — CRM Credios (30/11/2026)

Autor: agente de design. Escopo: CRM interno (`src/app/(app)/**`). Portais externos (parceiro, cliente, agenda) e PDFs ficam fora, salvo onde indicado. Nada foi alterado no repositório; este documento é para o engenheiro implementar sem tomar novas decisões de design.

Convenções: `arquivo:linha` aponta para o código lido; "print NN" aponta para `scratchpad/telas/NN-*.jpg`. Medidas em px. Itens que mudam uma decisão já aprovada pelo owner estão marcados **[DECISÃO DO OWNER Dn]** e detalhados na seção 8.

---

## 1. Diagnóstico

### 1.1 Resumo

O CRM não parece cru por falta de tokens — ele tem tokens demais. Parece cru por quatro motivos, nesta ordem de peso:

1. **Não existe composição de página.** Toda tela é "título + subtítulo + pilha de cartões brancos de largura total". Não há cabeçalho de página, barra de ferramentas, lista de definições nem cartão de estatística compartilhados; cada tela reinventou os seus.
2. **A densidade está nos lugares errados.** Os filtros da lista ocupam ~250 px permanentes e sobram 4 linhas de tabela na primeira dobra (print 02); no kanban cabem 2 cartões por coluna (print 03); na Minha mesa, 2 itens e meio (print 01); na ficha, a primeira dobra mostra 6 botões, um cartão explicativo e cinco linhas das quais quatro são "—" (print 06).
3. **Cor e tipografia competem em vez de ordenar.** Há 3 ou 4 famílias de fonte por tela, 11 status em 9 matizes, selo âmbar saturado, pílula azul cheia, botão dourado com brilho, botão verde, cartões vermelhos e verdes inteiros — e o texto "secundário" é quase tão escuro quanto o principal.
4. **Sobram sinais de coisa inacabada.** Chaves internas e UUID na timeline, rota de API no formulário, cabeçalho translúcido com o conteúdo vazando por trás, barra lateral que some ao rolar, dois estados vazios na mesma tela, rótulos de filtro desalinhados.

### 1.2 Por que o redesign de maio/2026 não entregou

Li `docs/REDESIGN_PLAN.md` inteiro e comparei com o código.

**a) O que estava errado no plano (decisões que geraram ruído)**

| Decisão do plano | Efeito medido hoje |
|---|---|
| 5 famílias de fonte (§3.3), com Inter no papel de "mono" | `font-mono` em 189 pontos / 75 arquivos, `font-display` em 88 / 68, `font-serif` em 29 / 25, `font-outfit` em 3. Num único cartão de triagem: nome em Space Grotesk (`leads-novos-board.tsx:157`), rótulo em Inter caixa alta (`:266`), valor em Plus Jakarta. Numa única linha de tabela: nome em Jakarta, valor em Inter (`lead-list.tsx:155`). |
| 4 materiais de vidro (§3.6) | Cabeçalho a 72% de opacidade deixa o conteúdo legível por trás da busca (prints 07–09; `header.tsx:25`, `globals.css:330-338`). Vidro também na sidebar (`(app)/layout.tsx:48`), na coluna do kanban (`lead-kanban.tsx:631,642` — o próprio plano proibia), no diálogo a 55% (`dialog.tsx:56`), no toast (`sonner.tsx:44`) e no tooltip dos gráficos (`charts/theme.ts:51`). |
| Paleta de status com 10 matizes, "1% da UI" (§3.1–3.2) | O status aparece em toda linha, todo cartão e todo cabeçalho de coluna: na prática é a cor dominante da tela (prints 02, 03). |
| Dourado como segundo CTA (`accent`, §4.3) | Duas cores de ação na mesma tela: "Mudar status" dourado com brilho (`lead-detail-header.tsx:248`) e "Registrar" azul (`lead-timeline.tsx:369`); na Minha mesa o primário é verde (print 01). |
| Serifa itálica para "humanizar" (§3.3) | 25 ocorrências em 22 arquivos, inclusive em instrução operacional (`card-fazer-agora.tsx:115-121`) e nota de rodapé de relatório (print 14). |
| Gradiente radial em KPI e no topo da ficha (§4.7–4.8) | `kpi-card.tsx:38-48`; `lead-detail-header.tsx:176` — e o gradiente da ficha procura `--color-status-<chave>`, que só existe para 5 dos 11 status (os tokens se chamam `aguardando-resp`, `conversa`, `doc-enviada`; as chaves são `aguardando_resposta`, `conversa_inicial`, `documentacao_enviada`), então cai no azul padrão. |
| Raio 10/14/18/24 + sombra em todo cartão (§3.5) | Aparência macia de produto de consumo; 87 `rounded-xl`, 14 `rounded-2xl`. |
| Contas de contraste (§3.2, §8) | O plano afirma "blue-500 sobre ivory: 4,6:1". Medido: **3,69:1**; texto branco no botão azul: **3,99:1** (abaixo de AA). "gold-700 sobre ivory 5,4:1": medido **4,19:1**. `--muted-foreground` (#353d55, 528 usos) dá **9,96:1** contra 15,4:1 do texto principal — o texto secundário não recua. `fg-subtle` no cabeçalho da tabela (10 px, caixa alta): **3,47:1**. |

**b) O que estava certo e não foi executado**

- Ficha com abas, barra de ações fixa e edição enxuta (decisão 3): a ficha continua com até 18 blocos empilhados na coluna esquerda (`leads/[id]/page.tsx:327-465`).
- Título de página único (h1 28 px, Jakarta 600): há 4 variantes em 30 páginas (ver 1.3).
- "Componentes consomem tokens, nunca cor crua": 355 classes de paleta crua do Tailwind em 57 arquivos (emerald 144, amber 70, rose 49, violet 18, red 14, yellow 12, indigo 12…).
- Modelo de estado vazio: `<EmptyState>` é usado 6 vezes; há 9 caixas tracejadas feitas à mão.
- Tamanhos de botão (padrão 36 px): o padrão ficou 32 px e `size="sm"` (28 px) aparece 114 vezes, quase sempre em botão.
- Visibilidade de colunas e densidade na tabela: não existe; a densidade só altera o padding de `td` (`globals.css:518-521`).
- Timeline agrupada por dia: não feita.
- Proibição de vidro no kanban: descumprida.
- Biblioteca Motion: não instalada (e não deve ser).

**c) O que o plano não cobria**

- **Composição das telas.** Nenhum wireframe, nenhuma meta de primeira dobra, nenhuma grade, nenhuma largura máxima por tipo de tela.
- **Primitivos de página.** Cabeçalho de página, barra de filtros, estatística, tabela, lista de definições, aviso (callout) e seção nunca foram especificados como componentes; o plano parou nos átomos (botão, input, cartão).
- **Regras de uso.** Quantos botões primários por tela, quando um conteúdo merece cartão, quando cor é permitida.
- **Tudo o que nasceu depois de maio**: Minha mesa, Leads novos, Em negociação, Parceiros, Painel executivo, Meu desempenho, e os blocos da ficha (score, cadastro PF, pré-análise, documentos, conversa, proposta, simulação). Foram construídos sem sistema, cada um com seu desenho.
- **Texto de interface** (chaves internas, jargão, rota de API) e **estados** (erro de seção, vazio duplicado).
- **Governança**: nada impede `text-[10px]` ou `bg-emerald-500/15` de entrar.

Conclusão: um novo plano que só troque tokens falharia do mesmo jeito. Este plano troca poucos tokens, **remove** camadas (fontes, vidro, gradiente, matizes) e gasta a maior parte do esforço em seis primitivos de página e na recomposição de quatro telas.

### 1.3 Inconsistências contadas no código

| O quê | Contagem | Evidência |
|---|---|---|
| Jeitos de fazer título de página (só em `(app)`) | 4, em duas famílias | (a) `font-display text-3xl` — 18 páginas, 7 delas com ícone no título (`minha-mesa/page.tsx:88`, `parceiros/page.tsx:113`, `negociacoes/page.tsx:61`…); (b) `font-display text-2xl` — 3 (`atividades/page.tsx:42`); (c) `text-2xl font-semibold tracking-tight` em Jakarta — 8, **inclusive Leads e Kanban** (`leads/page.tsx:44`, `leads/kanban/page.tsx:49`); (d) ficha: `text-2xl sm:text-3xl` (`lead-detail-header.tsx:189`). |
| Jeitos de fazer cartão de número | 8 | `minha-mesa/mini-placar.tsx:67-78` (ícone em chip + rótulo mono + número 18 px); `relatorios/kpi-card.tsx` (gradiente + número 24/30 px + delta em pílula); `relatorios/saude-cards.tsx:20-24` (cartão inteiro verde/dourado/vermelho); `parceiros/page.tsx:141-150` (número 24 px sem fonte display, rótulo embaixo); `relatorios/disciplina-followup.tsx` (células centralizadas); `relatorios/kpi-executive.tsx:75` (34 px); `relatorios/projecao-mes.tsx:44` (44 px); `negociacoes/negociacoes-board.tsx:107-135` (chips de resumo). |
| Jeitos de fazer uma caixa | 3 | `<Card>` (111 usos / 68 arquivos), `.surface-solid` (51 / 28), `rounded-xl border …` à mão (69 / 50). |
| Estado vazio | 3 padrões | `<EmptyState>` (6), caixa tracejada à mão (9), frase em serifa itálica solta (25 ocorrências). Atividades mostra dois ao mesmo tempo (`atividades-kpi-cards.tsx:32` + `atividades-timeline.tsx:98`; print 15). |
| Tamanhos de fonte arbitrários | 212 em 85 arquivos | `text-[10px]` 89, `text-[11px]` 80, `text-[13px]` 18, `text-[12px]` 10, `text-[9px]` 4, `text-[12.5px]` 3, mais 15/14,5/26/34/44 px. |
| Rótulos em caixa alta | 97 ocorrências / 65 arquivos | com 9 espaçamentos diferentes: `tracking-[0.12em]` 18, `[0.14em]` 20, `[0.16em]` 2, `[0.18em]` 4, `[0.22em]` 2, `[0.24em]`, `[0.4em]`, `tracking-wider`, `tracking-wide`. |
| Fontes de verdade para cor de status | 3, dessincronizadas | `globals.css:69-77` (9 tokens), `leads/status-badge.tsx:7-27` (11 classes cruas), `relatorios/charts/theme.ts:26-38` (11 hex). Status criado pelo admin cai em cinza. A coluna `status_lead_config.cor` existe no banco e na API (`db/schema.ts:591`, `validators/status.ts:10-15`) mas a tela `/configuracoes/status` não a expõe nem a lê (`status-config-list.tsx`). |
| Barra lateral colorida de 3–4 px como "tom" | 15 pontos | 7 cores só na fila da Minha mesa (`card-fazer-agora.tsx:24-35`: vermelho, teal, verde, azul, âmbar, violeta). |
| Variantes realmente usadas (`variant="…"`, botão, selo e item de menu somados) | `outline` 107, `ghost` 51, `destructive` 32, `soft` 7, `accent` 3, `secondary` 2 | O dourado (`accent`) existe para 3 usos: duas vezes no botão "Mudar status" (`lead-detail-header.tsx:238, 248`) e uma em `lead-anotacoes.tsx:378`. `secondary` só aparece em 2 selos; nenhum botão usa. |
| Barras de filtro | 4 desenhos | grade de selects com rótulo em cima, sem moldura (`lead-filters.tsx:152`); a mesma coisa dentro de cartão (`report-filters.tsx:101`, com rótulos em alturas diferentes — prints 10, 14); pílulas-link (`parceiros/page.tsx:164-185`); segmentado escuro + select (`negociacoes/page.tsx`, print 04). |

### 1.4 Defeitos visíveis (não são gosto; são bugs de apresentação)

1. **A barra lateral rola junto com a página e some**, deixando uma faixa vazia de 240 px (prints 07–09). `(app)/layout.tsx:47-48`: `aside` sem `sticky`/altura fixa dentro de `min-h-screen`.
2. **Conteúdo vaza por trás do cabeçalho** ao rolar (prints 07–09). `header.tsx:25`.
3. **Linhas da tabela com 68 px** porque telefone e consultor quebram em duas linhas (print 02); nenhuma célula tem `whitespace-nowrap` (`lead-list.tsx:161-192`).
4. **Kanban com duas rolagens verticais**: a página rola (filtros em cima) e cada coluna rola por dentro (`lead-kanban.tsx:415,675`).
5. **Rótulos de filtro desalinhados** em Relatórios e Meu desempenho ("Período" 6 px acima de "Consultor"; prints 10, 14).
6. **Selects com largura do conteúdo ao lado de inputs de largura total** no formulário de novo lead (print 17; `ui/select.tsx:44` usa `w-fit`).
7. **Eixo do gráfico quebra "R$ / 2,8 mi" em duas linhas** e a linha suavizada inventa uma curva entre meses (print 11). O gráfico usa **dois eixos Y** (liberado à esquerda, comissão à direita), o que fabrica uma correlação visual.
8. **Ícone errado**: o botão "Último contato" usa o ícone de menu "⋮" (`lead-detail-header.tsx:219`).
9. **Texto técnico na tela**: `Status alterado de novo para aguardando_resposta`, `Lead atribuído (de pool para <uuid>)`, `Lead criado via webhook (pool_default)` (print 07; gravados em `api/leads/[id]/status/route.ts:131`, `api/leads/[id]/atribuicao/route.ts:95`, `lib/routing/engine.ts:13`); `POST /api/webhooks/lead` no subtítulo do formulário (`leads/novo/page.tsx:70-72`); "Origem (somente leitura)"; "pool"; "rolling 90d".
10. **Toasts no canto superior direito**, por cima do sino e do menu do usuário (`app/layout.tsx`, `position="top-right"`).
11. **Bloco de erro ocupando 75 px** no Painel executivo (print 11) com a instrução "recarregue a página".
12. **"Valor buscado" em azul de link** nos cartões de triagem, sem ser link (print 05).

### 1.5 O que está bom e fica

- A arquitetura de tokens em duas camadas (marca → semânticos → ponte shadcn) em `globals.css`. Só os valores e a quantidade mudam.
- Preferências de tema, densidade e redução de movimento (`preferences-bootstrap.tsx`, `aparencia-card.tsx`).
- `@base-ui/react`, lucide, recharts, dnd-kit, TanStack Table, cmdk, sonner. **Nenhuma dependência nova é necessária.**
- A lógica de arrastar do kanban, o realtime, o streaming por `Suspense`, os skeletons por seção.
- A decisão de edição por seção na ficha (`lead-editable-card.tsx`) — fica; só muda a apresentação.
- Fontes locais em `src/app/fonts/` (todas variáveis — conferido no diretório de tabelas dos `.woff2`).

---

## 2. Referências e o que copiar

Só entram referências cuja página eu consegui abrir. O que não abriu está na seção 10.

| # | Produto | Fonte aberta | O que copiar | Onde |
|---|---|---|---|---|
| 1 | **Linear** — redesign de 2024 | https://linear.app/now/how-we-redesigned-the-linear-ui | Tema gerado de 3 entradas (base, acento, contraste) em vez de dezenas de variáveis; acento limitado no cálculo "para uma paleta mais neutra e atemporal"; uma só família (Inter; Inter Display nos títulos); alinhar rótulos, ícones e botões da moldura (sidebar/abas/cabeçalhos) para reduzir ruído. | Sistema visual inteiro; sidebar e cabeçalho. |
| 2 | **Linear** — refresh de 2026 | https://linear.app/now/behind-the-latest-design-refresh | Dois princípios que cito literalmente: *"Don't compete for attention you haven't earned"* (navegação recua, conteúdo aparece) e *"Structure should be felt not seen"* (menos divisórias, contraste mais suave). Ícones menores e menos frequentes, sem fundo colorido. Cinza levemente quente, com o aviso de que quente demais fica "barrento". | Sidebar apagada; remoção de ícones dos títulos e dos chips coloridos; neutros mornos. |
| 3 | **Attio** — página de registro | https://attio.com/changelog/2026/record-page-redesign · https://attio.com/help/reference/managing-your-data/records/configure-record-pages | Nome, informação-chave e ações principais juntos no topo ("act without hunting"); painel de detalhes **à esquerda**; até **6 destaques** no topo; abas (Visão geral, Atividade, Notas, Tarefas, E-mails, Arquivos); eventos de automação **recolhidos por padrão** na timeline; lista completa de atributos acessível sob demanda. | Ficha do lead. |
| 4 | **HubSpot** — registro em 3 áreas | https://knowledge.hubspot.com/records/work-with-records | Coluna esquerda com destaque + ícones de registrar atividade (nota, e-mail, ligação, tarefa) + propriedades editáveis; coluna do meio em abas com a timeline; menu "Ações" para o que é raro/destrutivo (mesclar, clonar, excluir). | Ficha: ações raras no menu "Mais"; excluir sai do primeiro nível. |
| 5 | **Stripe Apps** — padrões e estilo | https://docs.stripe.com/stripe-apps/patterns · https://docs.stripe.com/stripe-apps/style | Estilo deliberadamente restrito: não se escolhe fonte nem cor arbitrária, só tokens; escala de espaçamento curta (2, 4, 8, 16, 24, 32, 48); selo com **6 variantes** semânticas (neutral, urgent, warning, negative, positive, info); padrões nomeados para estado vazio, carregamento, filtros (chips sobre a tabela) e botões de ação. | Regras de uso de cor; escala de espaçamento; variantes do selo; barra de filtros em chips. |
| 6 | **Vercel Geist** | https://vercel.com/geist/colors · https://vercel.com/geist/typography · https://vercel.com/geist/materials | Cada passo da escala tem um papel (fundo, fundo-hover, borda, borda-hover, sólido, texto secundário, texto primário); só **dois** fundos de página, o segundo "com parcimônia"; tipografia por papel (Label 12/13/14 para linha única, Copy para parágrafo; Label 13 tabular para números); materiais descritos só por raio e elevação: 6 (superfície), 12 (menu, modal), 16 (tela cheia). | Papéis das cores; escala tipográfica; raios e elevação. |
| 7 | **Radix Colors** | https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale | Os 12 passos com função fixa: 1–2 fundos, 3–5 fundos de componente (normal/hover/selecionado), 6–8 bordas, 9–10 sólidos, 11 texto de baixo contraste, 12 texto de alto contraste. | Como derivar tintas (selo, linha selecionada, hover) sem inventar cor. |
| 8 | **IBM Carbon** — indicadores de status | https://carbondesignsystem.com/patterns/status-indicator-pattern/ | Status nunca só por cor: combinar cor + forma + rótulo; indicador de **forma** (pequeno) para varrer tabelas; paleta com significado fixo (vermelho erro, laranja/amarelo alerta, verde ok, azul progresso, cinza não iniciado); **não usar indicador quando não há ação a tomar** — texto simples; mais de 5–6 indicadores na tela sobrecarregam. | Sistema de status do funil; alertas de SLA/esfriando. |
| 9 | **Salesforce Lightning** — Path | http://v1.lightningdesignsystem.com/components/path/ | Estágios como progresso: completo, atual, incompleto, **ganho** e **perdido** como estados terminais distintos. | Ícone de status por progresso; verde só para ganho, cinza para perdido. |
| 10 | **Close** — Inbox | https://help.close.com/docs/inbox | Fila única com Inbox / Feito / Futuro; linha com nome, status, assunto, tempo relativo; ações por item "Feito" e "Adiar"; abas de tipo no topo; botão "Próximo lead". | Minha mesa: item em linha, ação principal + adiar. |
| 11 | **Pipedrive** — negócio parado | https://support.pipedrive.com/en/article/the-rotting-feature | Um único sinal para "parado há tempo demais" (o cartão fica vermelho), com limite por etapa. | Kanban: um só indicador de atraso, não três. |
| 12 | **shadcn/ui** — tabela de dados | https://ui.shadcn.com/docs/components/data-table | Barra sobre a tabela: busca à esquerda (`max-w-sm`), "Colunas" à direita; cabeçalho ordenável; seleção com contagem; paginação embaixo com contagem à esquerda e controles à direita. Já é a stack do projeto (TanStack). | Lista de leads, Parceiros, Auditoria, Usuários. |
| 13 | **Tremor** — gráficos sobre Recharts | https://www.tremor.so/docs/visualizations/area-chart | Padrões que funcionam com o Recharts que já temos: só linhas de grade horizontais, eixos sem linha nem marca, texto de eixo pequeno e cinza, traço de 2 px, legenda no topo, tooltip em painel branco com borda, valores tabulares. | Tema dos gráficos. |
| 14 | **Twenty CRM** (código aberto) | https://raw.githubusercontent.com/twentyhq/twenty/main/packages/twenty-ui/src/theme/constants/ThemeCommon.ts | Constantes confirmadas: múltiplo de espaçamento 4; ícones 14/16/20/24; célula de tabela com 8 px de padding horizontal; coluna de checkbox com 32 px. | Medidas da tabela e dos ícones. |
| 15 | **Superhuman** — paleta de comandos | https://blog.superhuman.com/how-to-build-a-remarkable-command-palette/ | Um atalho só, disponível em toda tela; todo comando na paleta; busca tolerante com sinônimos; comandos relevantes ao contexto sobem. | Paleta de comandos. |
| 16 | **Inter** | https://rsms.me/inter/ | Recursos OpenType para dados: `tnum` (algarismos tabulares com a mesma largura em todos os pesos), `case`, `zero`, `cv11`, `ss01`; pesos 100–900; licença OFL. | Família única; números. |

---

## 3. Direção e princípios

### 3.1 Direção: "Extrato, não vitrine"

O CRM deve parecer um **extrato bem composto sobre uma mesa de operação**: papel branco, tinta grafite, uma única família tipográfica, números alinhados, e cor só onde ela informa. A moldura (sidebar, cabeçalho) recua em marfim; o conteúdo fica no branco. O azul da Credios marca o que é clicável e o que está selecionado; o dourado marca valor (lead Perfil A, operação concluída); verde, âmbar e vermelho ficam reservados a resultado e prazo.

Por que isso serve a quem opera crédito de ticket alto o dia inteiro: a pessoa decide olhando três coisas — **quanto**, **em que pé** e **há quanto tempo**. Uma tela que deixa esses três dados alinhados, legíveis de relance e sem enfeite em volta passa a mesma confiança que um bom extrato bancário. Enfeite (vidro, gradiente, itálico, cinco fontes) lê como "site"; ordem lê como "instrumento". É a mesma tese do Linear ("não dispute atenção que você não conquistou") e do Stripe (estilo restrito de propósito).

### 3.2 Princípios

Cada um permite dizer "isto está errado" olhando uma tela.

1. **Página é papel; cartão é objeto.** Conteúdo fica direto na página, separado por espaço e por um fio. Cartão só para o que é um objeto que se move, se repete ou flutua: cartão do kanban, item da fila, grupo de estatísticas, popover, diálogo. *Errado:* dois cartões empilhados de mesma largura contendo só rótulo e valor.
2. **Um primário por tela.** Só um botão azul cheio visível por vez (cabeçalho da página ou rodapé do diálogo). Ações repetidas em linhas usam o botão tonal. Ação destrutiva nunca fica no primeiro nível. *Errado:* seis botões de mesmo peso no topo da ficha, com "Excluir" entre eles.
3. **Cor é informação.** Matiz só tem cinco usos: azul = clicável/selecionado; verde = ganho/ok; âmbar = atenção com prazo; vermelho = atrasado/erro/perda; dourado = Perfil A/valor. Status do funil é neutro, com ícone de progresso. *Errado:* tapando os textos, sobram mais de três matizes na dobra.
4. **Uma família, seis tamanhos.** Inter. 11, 12, 13, 14, 16, 20 (24 e 28 só para número em destaque). Caixa alta só em cabeçalho de tabela e rótulo de grupo da sidebar. *Errado:* `text-[…]`, serifa, itálico decorativo, rótulo mono em caixa alta sobre um número.
5. **Número em primeiro lugar.** Algarismos tabulares, alinhados à direita em tabela, valor sempre mais forte que o rótulo, R$ sem centavos fora de comissão/parcela. *Errado:* "R$ 500.000,00" quebrando coluna; rótulo mais chamativo que o número.
6. **Densidade onde se trabalha.** Linha de 36 px, barra de ferramentas de 32 px, filtros em uma linha. Meta de primeira dobra (1440×900): 18 linhas na lista, 7 cartões por coluna no kanban, 6 itens na fila, e na ficha nome + status + valores + contato + compositor + 8 eventos. *Errado:* qualquer controle permanente com mais de 48 px de altura acima do conteúdo principal.
7. **Nada cru chega à tela.** Sem chave interna, UUID, rota de API, "—" em bloco, jargão ("pool", "rolling 90d"); um estado vazio por tela; erro de seção em uma linha com "Tentar de novo". *Errado:* qualquer texto com sublinhado_no_meio.

---

## 4. Sistema visual

### 4.1 Onde os tokens valem (importante para não quebrar os portais)

`globals.css` é compartilhado com o portal do parceiro, o portal do cliente, a agenda pública, o login e as páginas legais. Para o CRM mudar sem arrastar essas áreas, os valores novos entram num escopo:

```css
:root:has([data-app="crm"]) { /* tokens light do CRM */ }
.dark:has([data-app="crm"]) { /* tokens dark do CRM  */ }
```

e o `div` raiz de `src/app/(app)/layout.tsx` ganha `data-app="crm"`. O seletor fica no `<html>`, então **vale também para o que o Base UI renderiza fora da árvore** (diálogos, menus, popovers, toasts) — um escopo por classe no `div` não alcançaria esses elementos. Não há troca visível no carregamento porque é CSS puro. Quando os portais forem redesenhados (fase posterior), o escopo é removido e os valores viram o padrão.

### 4.2 Cores — superfícies, texto, bordas

Contrastes calculados (WCAG 2) entre parênteses.

| Papel | Token | Light | Dark | Uso |
|---|---|---|---|---|
| Página | `--surface-page` | `#FFFFFF` | `#0F1724` | Área de conteúdo. **[D2]** |
| Rebaixada | `--surface-sunken` | `#F8F6F0` (marfim da marca) | `#0B111B` | Sidebar, coluna do kanban, cabeçalho de tabela, compositor, poços. |
| Neutra | `--surface-muted` | `#F0EDE5` | `#1E2632` | Selo neutro, segmentado, `kbd`, skeleton. |
| Elevada | `--surface-raised` | `#FFFFFF` | `#161F30` | Cartão do kanban, popover, diálogo, toast. |
| Hover | `--surface-hover` | `rgb(20 30 48 / .04)` | `rgb(236 238 242 / .05)` | Linha, item de menu, botão fantasma. |
| Pressionado | `--surface-active` | `rgb(20 30 48 / .07)` | `rgb(236 238 242 / .08)` | Item de nav ativo, botão pressionado. |
| Selecionado | `--surface-selected` | `#EEF3FE` | `#24324E` | Linha marcada, opção escolhida. |
| Véu | `--surface-overlay` | `rgb(14 22 35 / .45)` | `rgb(4 8 14 / .60)` | Atrás de diálogo/sheet. Sem blur. |
| Texto principal | `--text-primary` | `#141E30` (16,7:1 no branco; 15,4 no marfim) | `#ECEEF2` (15,5:1) | Títulos, valores, nomes. |
| Texto secundário | `--text-secondary` | `#566073` (6,3:1; 5,9 no marfim; 5,4 no neutro) | `#A7AFBF` (8,2:1) | Rótulos, descrições, metadados lidos. |
| Texto terciário | `--text-tertiary` | `#656E82` (5,1:1; 4,7 no marfim) | `#8089A0` (5,1:1; 4,7 no elevado) | Cabeçalho de tabela, carimbo de tempo, dica. Não usar sobre `--surface-muted`. |
| Apagado | `--text-faint` | `#8A93A5` (3,1:1) | `#5A657C` (3,1:1) | Placeholder, desabilitado, ícone decorativo, separador "·". Nunca informação. |
| Fio | `--border-subtle` | `rgb(20 30 48 / .08)` ≈ `#ECEDEE` | `rgb(236 238 242 / .08)` ≈ `#212834` | Divisória entre linhas e seções. |
| Borda | `--border-default` | `rgb(20 30 48 / .12)` ≈ `#E3E4E6` | `rgb(236 238 242 / .12)` ≈ `#2A313D` | Cartão, tabela, popover. |
| Borda forte | `--border-strong` | `rgb(20 30 48 / .20)` ≈ `#D0D2D6` | `rgb(236 238 242 / .20)` ≈ `#3B424D` | Input, select, botão contornado. |
| Foco | `--border-focus` | `#4B7BE5` | `#6E94EE` | Anel de foco: 2 px + 2 px de afastamento. |

O texto secundário hoje (#353d55) fica a 9,96:1 — colado no principal. Passar para 6,3:1 é a mudança de token de maior efeito: 528 usos de `text-muted-foreground` passam a recuar de verdade.

### 4.3 Cores — marca e ação

| Papel | Token | Light | Dark | Uso |
|---|---|---|---|---|
| Azul da marca | `--brand` | `#4B7BE5` | `#6E94EE` | Logo, anel de foco, ícone de nav ativo, ícone de status em andamento, sublinhado da aba ativa, série 1 dos gráficos. Como forma/ícone: 3,99:1 no branco (≥ 3:1). |
| Ação primária | `--primary` | `#3863CC` (branco em cima: **5,5:1**) | `#6E94EE` (texto `#0B111B`: 6,4:1) | Botão cheio, link (`--text-link`: light `#3863CC`, dark `#91B0F6`). **[D7]** |
| — hover / pressionado | `--primary-hover` / `--primary-active` | `#2C4FA8` / `#213D80` | `#91B0F6` / `#BCCFFB` | |
| Ação tonal | `--primary-soft` / `-hover` / `-fg` | `#EEF3FE` / `#DCE6FD` / `#2C4FA8` (6,8:1) | `#24324E` / `#2D3D61` / `#91B0F6` (5,9:1) | Botão tonal, selo "info". |
| Dourado | `--gold` | `#D4A351` (texto `#141E30` em cima: 7,3:1) | `#D9B05F` (texto `#0B111B`: 9,3:1) | Só os três usos de 4.4. |
| Dourado suave | `--gold-soft` / `--gold-soft-fg` | `#F6EBD1` / `#735524` (5,8:1) | `#353638` / `#D9B05F` (6,0:1) | Selo A2, "operação concluída". |
| Dourado em texto | `--gold-text` | `#735524` (6,9:1; 6,4 no marfim) | `#D9B05F` | Etiqueta "CRM" ao lado do logo. |

### 4.4 Uso do dourado **[D4]**

O dourado deixa de ser cor de botão. Ele passa a significar **valor** e aparece em exatamente três lugares:

1. **Etiqueta de perfil**: "A1" em dourado cheio, "A2" em dourado suave.
2. **Operação concluída**: marca ao lado do status "Fechado" na ficha e no kanban.
3. **Etiqueta "CRM"** ao lado do logo.

Sai: variante `accent` do botão e do selo, `shadow-gold-glow`, dourado em alertas (alerta é âmbar, 4.5), dourado em rótulos "admin"/"sistema" (viram selo neutro), seleção de texto dourada (volta ao padrão do navegador com `--surface-selected`).

### 4.5 Cores semânticas

| Papel | Ícone/forma | Texto (`-fg`) | Fundo (`-bg`) | Borda (`-border`) | Sólido com texto branco |
|---|---|---|---|---|---|
| Sucesso (light) | `#12996B` | `#0F7A55` (5,3:1; 4,8 no fundo) | `#E7F5EE` | `#B8E0D3` | `#0F7A55` (5,3:1) |
| Sucesso (dark) | `#4CC38A` | `#4CC38A` (5,7 no fundo) | `#1E363D` | `#26504B` | `#4CC38A` com texto `#0B111B` |
| Atenção (light) | `#D97706` | `#9A5B0A` (5,4:1; 4,9 no fundo) | `#FDF2DC` | `#F2CFA8` | — (não há botão âmbar) |
| Atenção (dark) | `#E5A84B` | `#E5A84B` (6,1 no fundo) | `#333234` | `#544838` | — |
| Perigo (light) | `#D92D20` | `#B42318` (6,6:1; 5,8 no fundo) | `#FDECEA` | `#F4C4C1` | `#C8291F` (5,5:1), hover `#A8221A` |
| Perigo (dark) | `#F2857B` | `#F2857B` (5,3 no fundo) | `#352D3B` | `#583E47` | `#F2857B` com texto `#0B111B` |
| Info | = ação tonal (4.3) | | | | |
| Neutro | `#8A93A5` | `--text-secondary` | `--surface-muted` | `--border-default` | — |

Regras: (1) âmbar ≠ dourado — âmbar é mais alaranjado e sempre vem com ícone de relógio/alerta; (2) cor semântica vai no **ícone e no texto**, raramente no fundo, e nunca no cartão inteiro; (3) verde nunca é cor de botão de ação (hoje "Abrir WhatsApp" e "Realizada" são verdes) — verde é resultado.

### 4.6 Status do funil — sem carnaval **[D5]**

**Como é hoje:** cada status tem um matiz fixado em código por chave, em três lugares que não batem (1.3). A coluna `cor` do banco não é usada por nenhuma tela. Status criado pelo admin fica cinza.

**Como fica:** o status deixa de ter cor própria. Ele é mostrado por um **ícone de progresso de 14 px + o nome em texto neutro**. A aparência é derivada de dados que já existem em `status_lead_config` (`ordem`, `e_terminal`, `key`), então status novo criado pelo admin sai certo sem tocar em código.

| Fase | Regra | Ícone | Cor do ícone |
|---|---|---|---|
| Entrada | primeiro status ativo não terminal (hoje `novo`) | anel vazio tracejado | `--brand` |
| Em andamento | demais não terminais | anel com fatia preenchida; fatia = posição ÷ (nº de não terminais − 1), arredondada para 1/6, 2/6, 3/6, 4/6, 5/6 | `--brand` |
| Ganho | `key = fechado` | círculo cheio com ✓ | sucesso `#12996B` |
| Encerrado | demais terminais (`perdido`, `desqualificado`, outros) | círculo cheio com ✕ | neutro `#8A93A5` |
| Desconhecido/inativo | chave fora da lista | anel pontilhado | `#8A93A5` |

Fonte única: novo arquivo `src/lib/status/visual.ts` com `statusVisual(key, statuses) → { fase, fracao }`. Consomem dele: `StatusBadge`, cabeçalho de coluna do kanban, paleta de comandos e gráficos. **Saem**: `STATUS_CLASSNAMES` (`status-badge.tsx:7-27`), os 9 tokens `--color-status-*` (`globals.css:69-77`) e `STATUS_COLOR` (`charts/theme.ts:26-38`). A coluna `cor` continua sem uso (não remover do banco; não expor na tela).

Nos gráficos de funil e de pipeline por status: barras das etapas ativas em `--brand`, "Fechado" em sucesso, encerrados em cinza `#98A0B0`. A ordem já é dada pela posição da barra; não precisa de degradê.

O que isso tira da tela: 9 matizes na lista, cabeçalhos de coluna coloridos no kanban, gradiente por status na ficha. O que fica colorido numa linha de lead: o anel azul (pequeno), a etiqueta A1/A2 quando existe, e o prazo em vermelho quando estourou.

### 4.7 Tipografia **[D1]**

**Uma família no CRM: Inter** (`src/app/fonts/Inter-latin.woff2`, já no repositório, variável). Plus Jakarta Sans, Space Grotesk, Fraunces e Outfit saem do CRM interno. O logo é imagem (`credios-logo.tsx`), não depende de fonte.

Em `src/app/layout.tsx:29-34` a declaração do Inter muda de `weight: "400 500"` para `weight: "400 700"` e recebe `preload: true`; Jakarta e Space Grotesk passam a `preload: false` (continuam carregando só onde os portais usam).

Recursos OpenType: padrão do Inter no corpo (remover `"ss01"`, `"cv11"` de `body`, `globals.css:297`); `font-variant-numeric: tabular-nums` em todo número que se compara (tabela, estatística, kanban, timeline); **sem zero cortado** (remover `"zero"`/`slashed-zero`, `globals.css:315-316` — zero cortado é para código, não para dinheiro).

Pesos: 400 (texto), 500 (ênfase, rótulo de botão, nome em lista), 600 (títulos e números-chave). Não usar 700.

| Papel (classe) | Tamanho / linha | Peso | Tracking | Uso |
|---|---|---|---|---|
| `t-overline` | 11 / 16 | 500 | +0,05em, caixa alta | Cabeçalho de coluna de tabela; rótulo de grupo da sidebar; separador de dia na timeline. **Único uso de caixa alta.** |
| `text-2xs` | 11 / 16 | 500 | +0,01em | Selo, contador, `kbd`. |
| `text-xs` | 12 / 16 | 400 (500 em rótulo de campo) | 0 | Rótulo de campo e de estatística, metadado, dica, tempo relativo. |
| `text-sm` (**base**) | 13 / 20 | 400 (500 ênfase) | 0 | Tudo o mais: tabela, lista, valor de campo, botão, menu. **[D12]** |
| `t-section` | 14 / 20 | 600 | −0,005em | Título de seção, de cartão e de bloco. |
| `t-dialog` | 16 / 24 | 600 | −0,01em | Título de diálogo/sheet; nome no item da fila não usa (usa 13/600). |
| `t-page` | 20 / 28 | 600 | −0,015em | Título de página e nome do lead na ficha. |
| `t-num` | 24 / 32 | 600, tabular | −0,02em | Valor de estatística. |
| `t-num-lg` | 28 / 36 | 600, tabular | −0,02em | Só o número principal do Painel executivo (projeção do mês). |

Implementação: dentro do escopo do CRM, `--text-sm: 0.8125rem; --text-sm--line-height: calc(20 / 13);` e novo `--text-2xs: 0.6875rem; --text-2xs--line-height: calc(16 / 11);`. As classes `t-*` entram em `@layer components`. `text-base`, `text-lg`, `text-xl`… do Tailwind **não** são redefinidas (o `text-base` de 16 px nos inputs evita o zoom do iOS e precisa continuar); elas simplesmente deixam de ser usadas no CRM à medida que as telas migram para os componentes da seção 5.

**Valores em R$** — novo componente `<Money>` (5.21):

- Lista, kanban, estatística, fila, paleta: forma curta — `R$ 500 mil`, `R$ 1,2 mi`, `R$ 45 mi` (`formatBrlShort` já existe).
- Ficha, formulário, diálogo de fechamento, tabelas de comissão: forma inteira — `R$ 500.000`. **Sem centavos** quando são zero. **[D10]**
- Centavos só em comissão, parcela e PDF.
- "R$" em peso 400 e `--text-secondary`; algarismos em 500 (tabela) ou 600 (estatística, ficha). Sempre `tabular-nums` e `white-space: nowrap`.
- Em tabela, coluna alinhada à direita, cabeçalho também.

### 4.8 Espaçamento, grade e larguras

- Unidade 4 px. Passos permitidos: 2, 4, 6, 8, 12, 16, 20, 24, 32, 48. (Mesma escala curta do Stripe.)
- **Moldura**: sidebar 232 px fixa; cabeçalho do app 48 px; conteúdo com padding 20 px em cima, 24 px nas laterais (32 px a partir de 1536 px de largura), 32 px embaixo.
- **Ritmo vertical**: 16 px entre cabeçalho de página e barra de ferramentas; 12 px entre barra e conteúdo; 24 px entre seções; 12 px entre título de seção e seu conteúdo; 8 px entre controles irmãos.
- **Largura do conteúdo** — novo wrapper `PageShell` com `width`:
  - `full` (sem limite): Leads (lista e kanban), Leads novos, Em negociação, Parceiros, Auditoria, Atividades.
  - `wide` (máx. 1360): Minha mesa, ficha do lead, ficha do parceiro, Relatórios, Painel executivo, Meu desempenho, Consultores.
  - `form` (máx. 760): Novo lead, Novo parceiro, Perfil, subpáginas de Configurações com formulário.
  - Hoje tudo usa `max-w-7xl` (`(app)/layout.tsx:71`), o que limita a tabela em monitor grande e deixa formulário esticado em 1166 px (print 17).
- **Densidade** (preferência existente, 3 níveis — valores novos):

| | Compacta | Confortável (padrão) | Espaçosa |
|---|---|---|---|
| `--row-h` (linha de tabela) | 32 | 36 | 44 |
| `--control-h` (input, select, botão padrão) | 28 | 32 | 36 |
| Texto base | 13 | 13 | 14 |
| Cartão do kanban (padding) | 8 | 10 | 12 |

  A regra global `table tbody tr td { padding… }` (`globals.css:518-521`) sai; a altura passa a vir de `--row-h` no componente de tabela.

### 4.9 Raio, borda, sombra, vidro

- **Raio** (dentro do escopo do CRM): 4 px selo/checkbox/`kbd`; **6 px** botão, input, select, item de menu, aba, cartão do kanban; **8 px** cartão, tabela, popover, toast, coluna do kanban, callout; **12 px** diálogo, sheet, paleta de comandos. `rounded-full` só em avatar, ponto, switch e contador. Mapeamento para não tocar em 300 pontos de uso: `--radius-sm: 4px; --radius-md: 6px; --radius-lg: 6px; --radius-xl: 8px; --radius-2xl: 12px; --radius-3xl: 12px; --radius-4xl: 12px`. (Hoje: 6 / 8 / 10 / 14 / 18 / 22 / 26.)
- **Borda**: 1 px. Cartão tem **borda, não sombra** (hoje `<Card>` usa `ring` + `shadow-elev-sm`, `ui/card.tsx:15`).
- **Sombra** — três níveis, mais nada:
  - `--shadow-xs: 0 1px 2px rgb(20 30 48 / .06)` — botão contornado, cartão do kanban em repouso.
  - `--shadow-md: 0 4px 12px -2px rgb(20 30 48 / .10), 0 2px 4px -2px rgb(20 30 48 / .06)` — popover, menu, tooltip, toast, barra de ações em lote.
  - `--shadow-lg: 0 16px 40px -8px rgb(20 30 48 / .18), 0 4px 12px -4px rgb(20 30 48 / .10)` — diálogo, sheet, paleta, cartão sendo arrastado.
  - Dark: mesmas geometrias com `rgb(0 0 0 / .40)`, `.50`, `.60`.
  - Saem: `shadow-gold-glow`, sombra em cartão estático, `hover:shadow-*` em cartão que não é clicável (`kpi-card.tsx:36`).
- **Vidro / blur: nenhum.** **[D3]** Saem `.surface-frosted`, `.surface-vibrant`, `.surface-ethereal` e todo `backdrop-blur` (14 ocorrências em 8 arquivos). Cabeçalho, sidebar, diálogo, toast e tooltip ficam opacos. `.surface-solid` permanece como apelido de "fundo elevado + borda" até a limpeza final.
- **Gradiente: nenhum** em interface (9 `radial-gradient` em 5 arquivos saem). Gradiente só existe em preenchimento de área de gráfico, e mesmo ali vira cor chapada a 10%.

### 4.10 Movimento

Curva única: `cubic-bezier(0.2, 0, 0, 1)`. Sem ultrapassagem (saem `--ease-out-snappy` e `--ease-spring`).

| O que anima | Duração | Propriedades |
|---|---|---|
| Hover/pressão de botão, linha, item | 100 ms | cor de fundo, cor de borda |
| Popover, menu, tooltip, select | 150 ms entrada / 100 ms saída | opacidade + 4 px de deslocamento |
| Diálogo, sheet, paleta | 200 ms entrada / 150 ms saída | opacidade + escala 0,98→1 (diálogo) ou deslize (sheet) |
| Arrastar no kanban | soltar em 180 ms | sombra `lg` + escala 1,02; **sem rotação** (hoje gira −2°, `lead-kanban-card.tsx:62`) |
| Item novo na timeline (realtime) | 1200 ms | fundo `--surface-selected` → transparente (manter `animate-timeline-flash`) |
| Skeleton | pulso 1,2 s | opacidade 1→0,5 |
| Toast | padrão do sonner | — |

**Não anima:** entrada de página (`animate-fade-in` na ficha, `leads/[id]/page.tsx:285`), listas em cascata (`.stagger`, 19 usos), sino balançando (`animate-bell-bounce`), cartão de KPI no hover, troca de aba. Em ferramenta de uso contínuo, o que aparece atrasado parece lento. `prefers-reduced-motion` e a preferência do perfil continuam valendo.

### 4.11 Ícones

lucide-react, só. Traço **1,5** em todo o CRM (`:root:has([data-app="crm"]) .lucide { stroke-width: 1.5 }`; hoje mistura 2, 1,75 e 1,6). Tamanhos: 14 px dentro de linha densa, selo e botão `sm`; **16 px** padrão; 20 px só no estado vazio de página. Cor padrão `--text-tertiary`; `--text-secondary` em botão; cor semântica só quando o ícone é o indicador. **Título de página não tem ícone** (7 páginas têm hoje). Sem chip colorido atrás de ícone (`mini-placar.tsx:68`, `configuracoes/page.tsx`), exceto no estado vazio de página (círculo neutro de 40 px).

### 4.12 Gráficos — paleta validada

Rodei o validador de paleta (separação para daltonismo, piso de visão normal, faixa de luminosidade, contraste) sobre as candidatas; os conjuntos abaixo passaram em todos os critérios eliminatórios.

- **Categórica (identidade — canal, consultor, produto), ordem fixa, no máximo 6 séries + "Outros":**
  - Light, sobre `#FFFFFF`: `#4B7BE5` · `#EB6834` · `#1BAF7A` · `#EDA100` · `#E87BA4` · `#008300` · `#6250D6` · `#E34948`. Três tons (verde-água, amarelo, magenta) ficam abaixo de 3:1 contra o branco: exigem rótulo direto ou tooltip, que os gráficos já têm.
  - Dark, sobre `#161F30`: `#5C86EA` · `#D95926` · `#199E70` · `#C98500` · `#D55181` · `#0CA30C` · `#9085E9` · `#E66767`.
  - "Outros", "Direto", "Sem canal", "Manual": cinza `#98A0B0` (light) / `#5A657C` (dark) — não gastam matiz.
  - A cor segue a entidade, não a posição: mapa fixo canal → posição em `charts/theme.ts` (Paid Search 1, Paid Social 2, Organic Search 3, Indicação 4, Organic Social 5, Referral 6, AI Assistant 7, Paid Video 8; E-mail e Paid Display entram em "Outros"). Hoje são 13 cores.
- **Série única / funil**: `--brand`. Ganho: sucesso. Encerrado: cinza.
- **Variação** (▲▼): texto em `--success-fg` / `--danger-fg`, com seta; sem pílula colorida.
- A dourada das marcas **não** entra como série (ao lado do verde-água ela falha na separação para daltonismo: ΔE 5,5).
- No escuro, a série 1 é `#5C86EA`, não o `#6E94EE` da marca (que fica fora da faixa de luminosidade do validador).
- Limite do que foi validado: o validador confere **pares vizinhos na ordem dada**. Como a cor é fixa por canal, um gráfico filtrado pode pôr lado a lado duas posições que não são vizinhas na lista (ex.: 1 e 4), e esses pares não foram conferidos. Por isso todo gráfico com mais de uma série tem legenda, tooltip com o nome da série e 2 px de separação entre segmentos empilhados — a identidade nunca depende só da cor.

### 4.13 Diff de tokens em relação ao `globals.css` atual

**Muda de valor** (dentro do escopo do CRM):

```css
:root:has([data-app="crm"]) {
  /* superfícies e texto */
  --bg-base: #ffffff;            /* era #f8f6f0 */
  --bg-elevated: #ffffff;
  --bg-muted: #f0ede5;
  --bg-subtle: #f8f6f0;          /* era #e8e4d9 */
  --fg-base: #141e30;
  --fg-muted: #566073;           /* era #353d55 */
  --fg-subtle: #656e82;          /* era #6e7891 */
  --fg-faint: #8a93a5;           /* era #9ba3b4 */

  /* ponte shadcn */
  --background: #ffffff;  --foreground: #141e30;
  --card: #ffffff;        --popover: #ffffff;
  --primary: #3863cc;            /* era #4b7be5 */
  --secondary: #f0ede5;
  --muted: #f0ede5;       --muted-foreground: #566073;   /* era #353d55 */
  --accent: #f4f2ec;             /* hover neutro; era #e8e4d9 */
  --destructive: #c8291f;        /* era #dc2626 */
  --border: rgb(20 30 48 / 0.12);  /* era 10% */
  --input:  rgb(20 30 48 / 0.20);  /* era 14% */
  --ring: #4b7be5;
  --sidebar: #f8f6f0;            /* era rgba(...,0.92) */
  --sidebar-accent: rgb(20 30 48 / 0.06);
  --sidebar-border: rgb(20 30 48 / 0.08);

  /* dourado */
  --gold: #d4a351;  --gold-foreground: #141e30;
  --gold-soft: #f6ebd1;          /* era #fbf6eb */

  /* tipografia */
  --font-sans: var(--font-inter), system-ui, sans-serif;
  --font-display: var(--font-sans);   /* neutraliza 88 usos de font-display */
  --font-serif: var(--font-sans);     /* neutraliza 29 usos de font-serif */
  --font-mono: var(--font-sans);      /* neutraliza 189 usos de font-mono */
  --font-heading: var(--font-sans);
  --text-sm: 0.8125rem;  --text-sm--line-height: calc(20 / 13);

  /* raio */
  --radius-sm: 4px; --radius-md: 6px; --radius-lg: 6px; --radius-xl: 8px;
  --radius-2xl: 12px; --radius-3xl: 12px; --radius-4xl: 12px;

  /* gráficos */
  --chart-1: #4b7be5; --chart-2: #eb6834; --chart-3: #1baf7a; --chart-4: #eda100;
  --chart-5: #e87ba4;
}
```

Para o raio poder ser sobrescrito por escopo, o bloco de raios sai de `@theme inline` (`globals.css:150-156`) e vai para `@theme` comum com os valores literais de hoje (6, 8, 10, 14, 18, 22, 26 px) como padrão — assim os portais não mudam.

**Entra:**

```css
:root:has([data-app="crm"]) {
  --surface-page: #ffffff;  --surface-sunken: #f8f6f0;  --surface-muted: #f0ede5;
  --surface-raised: #ffffff;  --surface-selected: #eef3fe;
  --surface-hover: rgb(20 30 48 / 0.04);  --surface-active: rgb(20 30 48 / 0.07);
  --surface-overlay: rgb(14 22 35 / 0.45);
  --text-primary: #141e30;  --text-secondary: #566073;  --text-tertiary: #656e82;
  --text-faint: #8a93a5;  --text-link: #3863cc;
  --border-subtle: rgb(20 30 48 / 0.08);  --border-default: rgb(20 30 48 / 0.12);
  --border-strong: rgb(20 30 48 / 0.20);
  --brand: #4b7be5;
  --primary-hover: #2c4fa8;  --primary-active: #213d80;
  --primary-soft: #eef3fe;  --primary-soft-hover: #dce6fd;  --primary-soft-fg: #2c4fa8;
  --gold-soft-fg: #735524;  --gold-text: #735524;
  --success: #12996b;  --success-fg: #0f7a55;  --success-bg: #e7f5ee;  --success-border: #b8e0d3;
  --warning: #d97706;  --warning-fg: #9a5b0a;  --warning-bg: #fdf2dc;  --warning-border: #f2cfa8;
  --danger:  #d92d20;  --danger-fg:  #b42318;  --danger-bg:  #fdecea;  --danger-border:  #f4c4c1;
  --danger-solid: #c8291f;
  --shadow-xs: 0 1px 2px rgb(20 30 48 / 0.06);
  --shadow-md: 0 4px 12px -2px rgb(20 30 48 / 0.10), 0 2px 4px -2px rgb(20 30 48 / 0.06);
  --shadow-lg: 0 16px 40px -8px rgb(20 30 48 / 0.18), 0 4px 12px -4px rgb(20 30 48 / 0.10);
  --row-h: 36px;  --control-h: 32px;
  --text-2xs: 0.6875rem;  --text-2xs--line-height: calc(16 / 11);
  --chart-6: #008300;  --chart-7: #6250d6;  --chart-8: #e34948;  --chart-other: #98a0b0;
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
}
```

Cada token novo de cor é exposto como utilitário no `@theme inline` (`--color-sunken: var(--surface-sunken)`, `--color-fg-secondary: var(--text-secondary)`, `--color-fg-tertiary: var(--text-tertiary)`, `--color-line: var(--border-default)`, `--color-line-subtle`, `--color-line-strong`, `--color-brand`, `--color-success-fg`, `--color-success-bg`, … ) para existirem `bg-sunken`, `text-fg-secondary`, `border-line-subtle`, `text-danger-fg`, `bg-warning-bg` etc.

O bloco `.dark:has([data-app="crm"])` repete os mesmos nomes com os valores dark das tabelas 4.2–4.5 (`--primary: #6e94ee; --primary-foreground: #0b111b;` como hoje).

**Sai** (na fase de limpeza, depois que nada mais usa):

| Token/classe | Onde | Substituto |
|---|---|---|
| `--color-status-*` (9) | `globals.css:69-77` | `src/lib/status/visual.ts` |
| `--font-outfit`, `--font-display`, `--font-serif` como famílias distintas | `globals.css:80-87` | Inter (no CRM) |
| `.surface-frosted`, `.surface-vibrant`, `.surface-ethereal` + bloco `@supports` | `globals.css:330-367` | superfície opaca |
| `.shadow-elev-sm/md/lg/popover`, `.shadow-gold-glow` | `globals.css:370-394` | `shadow-xs/md/lg` |
| `--ease-out-snappy`, `--ease-spring`, `--ease-in-out-soft`, `--duration-slow`, `--duration-deliberate` | `globals.css:93-99` | `--ease-standard`, 100/150/200 ms |
| `credios-bell-bounce`, `.animate-scale-in`, `.animate-fade-up`, `.stagger` | `globals.css:401-486` | — |
| `font-feature-settings: "ss01","cv11"` no `body`; `"zero"`/`slashed-zero` | `globals.css:297, 315-316` | padrão + `tabular-nums` |
| `::selection` dourada | `globals.css:302-309` | `--surface-selected` |
| `table tbody tr td { padding }` | `globals.css:518-521` | `--row-h` em `ui/table.tsx` |
| `--density-row-h`, `--density-pad-y`, `--density-text` | `globals.css:493-515` | `--row-h`, `--control-h`, `--text-sm` |
| `--chart-1..5` antigos (azul, dourado, esmeralda, violeta, rosa) | `globals.css:209-213` | 8 posições validadas |

---

## 5. Componentes

Para cada um: anatomia, variantes, estados, e o que substitui. Arquivos novos vão em `src/components/ui/` (átomos) ou `src/components/shared/` (compostos de página).

### 5.1 Cabeçalho de página — `shared/page-header.tsx` (novo)

```
[Leads /]  Título da página  124                       [Secundária] [Secundária] [Primária]  [⋯]
(opcional) descrição em uma linha
(opcional) ─ Aba ── Aba ── Aba ───────────────────────────────────────────────────────────────
```

- Altura da linha do título: 32 px. Título `t-page` (20/28/600), **sem ícone**. Contador opcional ao lado, 13/400 `--text-tertiary`, tabular.
- `breadcrumb` opcional antes do título: link 13 `--text-secondary` + "/" `--text-faint`. Substitui o botão "← Voltar" (`shared/back-button.tsx`).
- `description`: **só** em Configurações e formulários; 13 `--text-secondary`, 1 linha, 4 px abaixo do título. Nas telas de trabalho (Minha mesa, Leads, Kanban, Leads novos, Em negociação, Parceiros, relatórios) **não há subtítulo** — "Acesso completo aos leads.", "Arraste cards entre colunas…", "Visão consolidada da operação" saem.
- `actions` à direita, na mesma linha: no máximo 1 primária + 2 contornadas + menu "⋯". Em telas < 768 px, as contornadas vão para o "⋯".
- `tabs` opcional (5.15, variante linha) colado embaixo, com fio inferior de largura total.
- Margem inferior 16 px.
- **Substitui** os 30 `<h1>` de `src/app/(app)/**/page.tsx` e os cabeçalhos de `lead-detail-header.tsx` e `parceiros/[id]/page.tsx:217`.

### 5.2 Sidebar e cabeçalho do app

**Sidebar** (`shared/sidebar.tsx`, `(app)/layout.tsx:48-61`):
- 232 px, `position: sticky; top: 0; height: 100dvh`, rolagem interna, fundo `--surface-sunken` opaco, fio à direita `--border-subtle`. (Corrige o defeito 1.4-1.)
- Topo de 48 px (mesma altura do cabeçalho): logo com 22 px de altura + etiqueta "CRM" **ao lado** (11/500, caixa alta, +0,08em, `--gold-text`), não embaixo.
- Rótulo de grupo: `t-overline`, `--text-tertiary`, 16 px acima, 4 px abaixo, recuo 12 px.
- Item: altura 30, raio 6, padding horizontal 8, ícone 16 `--text-tertiary` + 8 px + rótulo 13/400 `--text-secondary`. Hover: fundo `--surface-hover`, texto `--text-primary`. **Ativo**: fundo `--surface-active`, texto `--text-primary` 500, ícone `--brand`. Sem barra lateral de 3 px e sem fundo azul (`sidebar.tsx:60-70`).
- Foco: anel de 2 px `--border-focus`.

**Cabeçalho** (`shared/header.tsx`):
- 48 px, fundo `--surface-page` **opaco**, fio inferior `--border-subtle`, `sticky`, `z-30`. (Corrige 1.4-2.)
- Esquerda: gatilho da busca alinhado ao início do conteúdo (24 px), não centralizado: 320 × 32, fundo `--surface-sunken`, borda `--border-subtle`, raio 6, ícone 14, texto "Buscar leads, ações…" 13 `--text-tertiary`, `kbd` "⌘K" à direita.
- Direita: sino (botão-ícone 32) e avatar de 28 px que abre o menu do usuário. **Sem nome e cargo escritos** (hoje ocupam ~170 px com o que o usuário já sabe; nome, perfil e e-mail aparecem dentro do menu).
- Contador do sino: ponto de 8 px `--danger` (ou número em contador 16 px), sem animação.

### 5.3 Botão — `ui/button.tsx`

| Variante | Fundo | Borda | Texto | Hover | Uso |
|---|---|---|---|---|---|
| `primary` (padrão) | `--primary` | — | branco 500 | `--primary-hover` | A ação da tela. Uma por vez. |
| `tonal` (era `soft`) | `--primary-soft` | — | `--primary-soft-fg` 500 | `--primary-soft-hover` | Ação principal **dentro de linha repetida** (fila, triagem). |
| `outline` | `--surface-raised` | `--border-strong` | `--text-primary` 500 | `--surface-hover` | Secundária. Sombra `xs`. |
| `ghost` | transparente | — | `--text-secondary` 500 | fundo `--surface-hover`, texto `--text-primary` | Barra de ferramentas, ações de linha, "Editar". |
| `destructive` | `--surface-raised` | `--danger-border` | `--danger-fg` 500 | fundo `--danger-bg` | Ação destrutiva fora de confirmação. |
| `destructive-solid` (novo) | `--danger-solid` | — | branco | `#A8221A` | **Só** o botão final de confirmação em diálogo. |
| `link` | — | — | `--text-link` | sublinhado | Link em texto. |

Saem: `accent` (3 usos → o status vira controle na ficha; o de anotações vira `primary`) e `secondary` (nenhum botão usa).

| Tamanho | Altura | Padding h | Texto | Ícone | Uso |
|---|---|---|---|---|---|
| `sm` | 28 | 10 | 12/500 | 14 | Linha de tabela, fila, barra densa. |
| `md` (padrão) | `--control-h` (32) | 12 | 13/500 | 16 | Cabeçalho de página, diálogo, barra de ferramentas. |
| `lg` | 36 | 14 | 13/500 | 16 | Rodapé de formulário de página, login. |
| `icon-sm` / `icon` / `icon-lg` | 28 / 32 / 36 quadrado | — | — | 14 / 16 / 16 | Sempre com `aria-label` e tooltip. |

`xs` (24 px) sai (4 usos → `sm`). Raio 6. Espaço ícone–texto 6 px.

Estados: hover (100 ms); pressionado = cor `-active`, sem escala (remover `active:scale-[0.98]`, manter `translate-y-px`); foco = anel 2 px `--border-focus` afastado 2 px; desabilitado = opacidade 0,5; carregando = spinner no lugar do ícone inicial, largura estável, `aria-busy`.

Rótulo: verbo + objeto ("Novo lead", "Registrar contato", "Gerar proposta"). O "+" de "+ Novo lead" vira ícone `Plus`.

### 5.4 Selo, selo de status, etiqueta de perfil

**`ui/badge.tsx`** — altura 20, padding h 6, raio 4, texto 11/500 (caixa normal), sem borda salvo `outline`.

| Variante | Fundo / texto | Uso | Substitui |
|---|---|---|---|
| `neutral` | `--surface-muted` / `--text-secondary` | rótulo genérico, "admin", "sistema", fonte da consulta (QUOD) | `secondary`, os `font-mono uppercase text-gold-700` soltos |
| `outline` | transparente, borda `--border-default` / `--text-secondary` | produto ("Condomínio"), tipo | `default` azul cheio em `lead-list.tsx:127`, `lead-kanban-card.tsx:145` |
| `info` | `--primary-soft` / `--primary-soft-fg` | novo, informativo | `soft` |
| `success` / `warning` / `danger` | `-bg` / `-fg` | resultado, prazo, erro | `destructive`, classes cruas `emerald/amber/rose` |
| `gold` | `--gold-soft` / `--gold-soft-fg` | A2, "operação concluída" | `soft-gold` |
| `gold-solid` | `--gold` / `--gold-foreground` | A1 | `accent`, `perfil-badge.tsx:29` |
| `count` | `--surface-muted` / `--text-secondary`, raio total, 18 px, tabular | contadores | pílulas "10", "28 leads pendentes" |

Saem: `default`, `accent`, `soft`, `soft-gold`, `secondary`, `destructive`, `ghost`, `link` (os dois últimos não são selo).

Origem e UF **não são selo**: viram texto simples `--text-secondary` (hoje pílulas em `lead-kanban-card.tsx:149-158`).

**`leads/status-badge.tsx`** — `StatusIcon` (SVG 14 px, regras de 4.6) + nome.

| Variante | Aparência | Onde |
|---|---|---|
| `inline` (padrão) | ícone + nome 13/400 `--text-primary`, sem caixa | tabela, cabeçalho de coluna, paleta, fila |
| `pill` | altura 22, padding 6/8, raio 6, fundo `--surface-muted`, nome 12/500. Ganho: fundo `--success-bg`, texto `--success-fg`. Encerrado: texto `--text-secondary`. | cartões (triagem, negociação), ficha em modo leitura |
| `control` | `pill` + seta 12 px; hover com borda `--border-strong`; abre o menu de status que já existe | cabeçalho da ficha |

**`leads/perfil-badge.tsx`** — "A1" (`gold-solid`) e "A2" (`gold`), altura 18, texto 11/600, **sem estrela e sem a palavra "Perfil"**; critério no tooltip. A forma longa "Perfil A1" só no cabeçalho da ficha. Lead sem perfil não mostra nada (nem "—").

### 5.5 Cartão e seção

**`ui/card.tsx`**: fundo `--surface-raised`, borda 1 px `--border-default`, raio 8, **sem sombra e sem `ring`**, padding 16 (variante `sm`: 12). Título `t-section`. Rodapé sem faixa cinza (remover `bg-muted/50`, `card.tsx:87`).

Quando usar (princípio 1): cartão do kanban, item da fila, grupo de estatísticas, bloco de gráfico, cartão de triagem/negociação. Quando **não** usar: seções de formulário, listas de definição da ficha, tabela principal da página, filtros.

**`shared/section.tsx`** (novo) — a alternativa ao cartão: título `t-section` + ação à direita (botão `ghost sm`) + conteúdo, separada da seção anterior por 24 px e um fio `--border-subtle`. Aceita `collapsible`.

### 5.6 Estatística — `shared/stat.tsx` (novo)

```
┌──────────────────┬──────────────────┬──────────────────┬──────────────────┐
│ Leads novos      │ Pipeline ativo   │ Fechamentos      │ Conversão        │
│ 00               │ 000              │ 0                │ 0,0%             │
│ ▼ 0,0%  no período │ R$ 00,0 mi buscados │ R$ 0 liberado │ novos → fechados, 90 dias │
└──────────────────┴──────────────────┴──────────────────┴──────────────────┘
```

- `StatGroup`: **um** contêiner (borda `--border-default`, raio 8, fundo `--surface-raised`) com as estatísticas separadas por fio vertical. 4 colunas ≥ 1024 px; 2×2 abaixo.
- `Stat`: padding 16; rótulo 12/400 `--text-secondary` em caixa normal; valor `t-num` (24/32/600 tabular) 4 px abaixo; linha de apoio 12 `--text-tertiary` 2 px abaixo, com variação opcional (▲/▼ + percentual em `--success-fg`/`--danger-fg`, sem pílula). Altura total 92.
- `size="sm"` (faixa da Minha mesa e resumo da Em negociação): padding 10/16, rótulo 12, valor 16/24/600. Altura 56.
- `tone="danger" | "warning"`: **só um ponto de 6 px** antes do rótulo e o valor em `-fg`. O contêiner não muda de cor.
- `href`: a estatística inteira vira link (hover `--surface-hover`, seta `→` 12 px no canto).
- Sem ícone, sem gradiente, sem rótulo em caixa alta, sem sombra no hover.
- **Substitui** as 8 implementações de 1.3: `mini-placar.tsx`, `kpi-card.tsx`, `saude-cards.tsx`, `kpi-executive.tsx`, `projecao-mes.tsx` (usa `t-num-lg`), `disciplina-followup.tsx`, `atividades-kpi-cards.tsx`, `ResumoChip` em `negociacoes-board.tsx:107`, e os cartões de `parceiros/page.tsx:141-150`.

### 5.7 Tabela — `ui/table.tsx` (novo, sobre TanStack)

- Contêiner: borda `--border-default`, raio 8, `overflow: hidden`, fundo `--surface-raised`. Rolagem horizontal interna.
- Cabeçalho: altura 32, fundo `--surface-sunken`, fio inferior `--border-default`, texto `t-overline` `--text-tertiary`, padding h 12. Coluna ordenável: seta 12 px ao passar o mouse e quando ativa. Fixo no topo durante a rolagem da página (`sticky top-12`, logo abaixo do cabeçalho do app).
- Linha: altura `--row-h` (36), fio inferior `--border-subtle`, padding h 12, texto 13. Hover `--surface-hover`. Selecionada `--surface-selected`. **Sem** a barra azul de 2 px no hover (`lead-list.tsx:326`).
- Célula: **uma linha, sempre** (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`), com `title` quando trunca. Número e R$ à direita, tabular. Vazio = célula em branco (não "—", não "nunca").
- Primeira coluna (nome) 500 `--text-primary`; a linha inteira é clicável; o nome é o link para leitor de tela.
- Checkbox: coluna de 36 px. Ações de linha: coluna final de 64 px, botões-ícone `ghost` 28 px visíveis no hover e no foco.
- Rodapé: altura 44, "1–50 de 124" à esquerda (12 `--text-tertiary`), paginação à direita (botões-ícone ‹ ›).
- Seleção em lote: barra flutuante embaixo, centralizada — fundo `#141E30`, texto branco, raio 8, sombra `lg`, altura 44: "3 selecionados · Reatribuir · Mudar status · Exportar · ✕". Substitui a faixa acima da tabela (`lead-bulk-actions.tsx`); a lógica não muda.
- Vazio: 5.16 `inline`, dentro do corpo, 120 px de altura.
- **Substitui** as tabelas feitas à mão em `lead-list.tsx:280-338`, `parceiros/page.tsx:186-240`, auditoria, usuários, Google Ads, comissões.

### 5.8 Barra de ferramentas e filtros — `shared/toolbar.tsx`, `shared/filter-chip.tsx` (novos)

```
[≣ Lista | ▦ Kanban]  [🔍 Buscar por nome, CPF, telefone…]  [Status ▾] [Consultor ▾] [Produto ▾] [＋ Filtro]      [Visões ▾] [Ordenar ▾] [Colunas ▾]
Status: Novo, Conversa inicial ✕   Valor: R$ 500 mil+ ✕   Limpar tudo
```

- Linha única de 32 px, sem moldura, direto na página. Esquerda: alternador de visão (5.15 segmentado), busca (240 px; 320 no foco), até 3 filtros fixos, "＋ Filtro". Direita: visões salvas, ordenação, colunas (todos `ghost md` com seta).
- `FilterChip` vazio: botão `outline md` com o nome do filtro + seta. Com valor: fundo `--surface-selected`, borda `--primary-soft-hover`, texto `--primary-soft-fg`: "Status: 2". Abre menu de seleção única ou múltipla (os `DropdownMenu` que já existem).
- "＋ Filtro" abre popover (novo `ui/popover.tsx`, sobre `@base-ui/react`) com os filtros menos usados: Canal, Fonte, UF, Dispositivo, Valor (mín./máx. com prefixo R$), Período de criação, e os dois interruptores "Incluir perdidos e desqualificados" / "Incluir fechados". Ao aplicar, cada um vira chip.
- Segunda linha (24 px) **só quando há filtro ativo**: chips removíveis + "Limpar tudo".
- Filtros de relatório (Período, Produto, Consultor, Origem, UF, Valor, Comparar com) usam o mesmo `FilterChip`, em uma linha, **sem cartão em volta**.
- **Substitui**: `lead-filters.tsx` (grade de 9 campos com rótulo em cima, ~250 px), `report-filters.tsx`, `exec-filters.tsx`, `desempenho-filters.tsx`, `atividades-filters.tsx`, as pílulas de `parceiros/page.tsx:164-185`, `filtro-produto.tsx`, `consultor-filter.tsx`.

### 5.9 Kanban — coluna e cartão

**Coluna** (`lead-kanban.tsx:600-711`): largura 272, fundo `--surface-sunken`, raio 8, **sem borda colorida e sem vidro**. Cabeçalho de 36 px: `StatusIcon` + nome 13/600 + contador (`count`) à esquerda; soma à direita (12 tabular `--text-secondary`, forma curta). Coluna bloqueada: cadeado 12 px e soma substituída por "restrito". Corpo: padding 6, espaço 6 entre cartões, rolagem interna. Alvo de soltar: borda tracejada 1 px `--brand` + fundo `--surface-selected`.

**Cartão** (`lead-kanban-card.tsx`): fundo `--surface-raised`, borda `--border-default`, raio 6, padding 10, sombra `xs` só no hover. Três linhas, 84 px:

```
Nome do lead (13/500, 1 linha)                         [A1]
R$ 500 mil  ·  UF  ·  Origem                (valor 13/600; resto 12 terciário)
há 3 dias                                         (avatar 18)
```

- Produto diferente de CGI: selo `outline` "Condomínio" no início da linha 2.
- Imóvel financiado: a linha 2 mostra o total da operação e o tooltip explica (hoje é uma quarta linha em 10 px).
- **Um só sinal de atraso**: linha 3 em `--danger-fg` com ponto ("● 12 dias sem contato" ou "● SLA estourado"). Saem a borda vermelha de 3 px, o `ring` vermelho e os até três triângulos (`lead-kanban-card.tsx:66-113`). Valores suspeitos: ícone 14 `--warning` com tooltip.
- Sem consultor: círculo tracejado de 18 px com tooltip "Sem consultor" (sai o texto "pool").
- Arrastando: sombra `lg`, escala 1,02, sem rotação; origem a 40% de opacidade.

### 5.10 Item da fila "Fazer agora" — `minha-mesa/card-fazer-agora.tsx`

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ Nome do lead  [A1]   R$ 500 mil · Cidade, UF · Origem               ◔ Novo         ↗  │
│ ● SLA estourado — sem primeiro contato há N dias                                      │
│ [Abrir WhatsApp com a mensagem]  [Abrir sem mensagem]  [Liguei]             [Adiar ▾] │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

- Cartão: borda `--border-default`, raio 8, padding 12/16, 8 px entre itens. **Sem barra lateral colorida** (7 cores hoje). Altura ≈ 92.
- Linha 1: nome 13/600 (link), etiqueta de perfil, depois valor (13/500 tabular) e local/origem (12 `--text-tertiary`); à direita `StatusBadge inline` e botão-ícone "abrir ficha".
- Linha 2 — motivo: 12/500. Atrasado (SLA, reunião sem desfecho): ponto + texto `--danger-fg`. Atenção (negociação parada): `--warning-fg`. Demais: `--text-secondary`. A instrução da cadência ("Faça o 1º contato agora…") segue na mesma linha, 12/400 `--text-secondary`, **sem itálico e sem serifa**.
- Linha 3 — ações: a primeira é `tonal sm`; as outras `ghost sm`; "Adiar"/"Pular" à direita. Nenhum botão verde.
- Modo supervisão: linha 3 vira selo `neutral` "Somente leitura".
- A prioridade é dada pela **ordem** da fila, não pela cor.

### 5.11 Lista de definições — `shared/definition-list.tsx` (novo)

```
Contato                                                    [✎]
WhatsApp      (00) 00000-0000   ⧉ ↗
E-mail        nome@dominio.com  ⧉
Cidade        Cidade, UF
+ 2 campos vazios
```

- Grade `132px 1fr`, 12 px entre colunas, linha mínima 28. Rótulo 12/400 `--text-secondary`; valor 13/400 `--text-primary`; número e R$ tabulares, 500.
- **Campo vazio não aparece.** No fim da seção: link "+ N campos vazios" (12 `--text-link`) que expande os vazios com o valor "Não informado" em `--text-faint`. Seção inteira vazia = uma linha: "Nenhum dado. Preencher". **[D9]**
- Copiar (`⧉`) e abrir (`↗`) aparecem no hover/foco da linha para telefone, e-mail, CPF/CNPJ, GCLID.
- Título da seção 13/600 + botão-ícone `ghost` "Editar" à direita (visível no hover da seção; sempre visível em toque). O modo de edição por seção de `lead-editable-card.tsx` continua igual.
- **Substitui** o `<dl>` copiado 5 vezes (`lead-editable-card.tsx:114`, `lead-detail-sections.tsx:663, 781, 953`, `lead-condominio-cards.tsx`).

### 5.12 Timeline — `leads/lead-timeline.tsx`

- Sem cartão em volta. **Compositor** no topo: caixa com borda `--border-strong`, raio 8, fundo `--surface-raised`; seletor de tipo (select `sm`, 120 px) + área de texto que cresce (mín. 2 linhas, sem borda própria); rodapé com "Cliente atendeu" (quando ligação) à esquerda e "Registrar" (`primary sm`) à direita; atalho ⌘↵.
- Trilho vertical de 1 px `--border-subtle` a 12 px da borda.
- **Dois níveis de evento:**
  - *Pessoa* (contato, mensagem, ligação, reunião, anotação): marcador de 24 px (fundo `--surface-muted`, ícone 14 `--text-secondary`); título 13/500 ("Ligação · atendida"); "Nome · há 3 dias" 12 `--text-tertiary` na mesma linha; corpo 13/20 `--text-primary`, texto corrido, sem balão.
  - *Sistema* (status, atribuição, evento): uma linha de 12 `--text-secondary` com ponto de 6 px no trilho: "Status: Novo → Aguardando resposta · Nome · há 3 dias". Três ou mais seguidos recolhem em "3 eventos do sistema ▸".
- Mudança de status é montada a partir de `metadata.de` / `metadata.para` (que a rota já grava, `api/leads/[id]/status/route.ts:132`) com os **nomes** dos status, não as chaves; atribuição mostra o nome do consultor.
- Separador de dia: `t-overline` `--text-tertiary` ("Hoje", "Ontem", "27 nov").
- Todos os marcadores são neutros (saem os níveis azul e âmbar, `lead-timeline.tsx:443-447`). Só falha de entrega fica em `--danger-fg`.
- Abas "Contatos e acontecimentos / Anotações": variante linha (5.15).

### 5.13 Formulário e campos

- **Campo**: rótulo 12/500 `--text-primary` em cima (6 px), controle, dica 12 `--text-tertiary` embaixo (4 px). Erro: 12 `--danger-fg` com ícone, borda `--danger`. Obrigatório: "*" em `--danger-fg`. Opcional: "(opcional)" em `--text-tertiary` — não "OPCIONAL" em caixa alta com dica repetindo (print 17).
- **Controle** (`ui/input.tsx`, `ui/select.tsx`, `ui/textarea.tsx`): altura `--control-h` (32); em formulário de página, `size="lg"` (36). Raio 6, borda `--border-strong`, fundo `--surface-raised`, padding h 10, texto 13 (16 px abaixo de 768 px, como hoje). Placeholder `--text-faint`. Foco: borda `--border-focus` + anel 2 px a 30%. Desabilitado: fundo `--surface-muted`.
- **Select em formulário ocupa a largura da coluna** (`w-full`); `w-fit` só em barra de ferramentas.
- **Dinheiro**: input de texto com prefixo "R$" (`ui/input-group.tsx` já existe) e separador de milhar; não `type="number"`.
- **Data**: `type="date"` nativo, mesma altura e borda (sem dependência nova).
- **Layout de formulário de página**: largura `form` (760), grade de 2 colunas com 16 px, seções separadas por `Section` (título + fio), **não por cartões**. Rodapé fixo embaixo com "Cancelar" (`outline lg`) e a primária (`primary lg`).
- **Interruptor**: 28 × 16, ligado em `--primary`.

### 5.14 Diálogo e sheet — `ui/dialog.tsx`, `ui/sheet.tsx`

- Fundo `--surface-raised` **opaco**, borda `--border-default`, raio 12, sombra `lg`, padding 20. Véu `--surface-overlay`, sem blur.
- Larguras: `sm` 400 (confirmação), `md` 520 (padrão), `lg` 720 (simulação, fechamento). Hoje o padrão é `sm:max-w-sm` (`dialog.tsx:56`), estreito para os formulários de fechamento.
- Cabeçalho: título `t-dialog` + descrição 13 `--text-secondary`; fechar = botão-ícone `ghost` no canto.
- Rodapé: botões à direita, primária por último, 20 px acima; sem faixa cinza (`dialog.tsx:105`).
- Confirmação destrutiva: título com o verbo ("Excluir lead"), consequência em uma frase, botão `destructive-solid`.
- Sheet (direita): 480 (`md`) ou 640 (`lg`), mesma superfície; abaixo de 768 px os diálogos `md`/`lg` viram sheet de baixo.

### 5.15 Abas — `ui/tabs.tsx`

- **Linha** (padrão para página e ficha): altura 36, texto 13/500, inativa `--text-secondary`, hover `--text-primary`; ativa `--text-primary` + sublinhado de 2 px `--brand`; contador opcional 11 `--text-tertiary` após o rótulo; fio `--border-subtle` sob o conjunto.
- **Segmentado** (alternar visão ou escopo — Lista/Kanban, Todos/CGI/Condomínio): contêiner 32 de altura, fundo `--surface-muted`, raio 6, padding 2; item 28 de altura, raio 4, 13/500; ativo = fundo `--surface-raised` + sombra `xs` + `--text-primary`; inativo `--text-secondary`.
- Hoje o mesmo controle tem dois desenhos: ativo claro em `view-toggle.tsx` e ativo grafite em `filtro-produto.tsx` (prints 02 × 01).

### 5.16 Estado vazio — `shared/empty-state.tsx`

| Tamanho | Aparência | Onde |
|---|---|---|
| `page` | centralizado, máx. 360 px: ícone 20 em círculo neutro de 40; título 14/600; descrição 13 `--text-secondary` (até 2 linhas, texto normal); uma ação | tela inteira sem dados (Em negociação, Consultores) |
| `section` | uma linha à esquerda, 13 `--text-secondary`, com link de ação no fim | bloco dentro de página ("Nenhum documento recebido. Copiar link do portal") |
| `inline` | 12 `--text-tertiary`, centralizado | corpo de tabela, coluna do kanban ("Nenhum lead") |

Sem borda tracejada, sem ilustração, sem serifa, sem itálico. **[D6]** Uma tela mostra **um** estado vazio; estatística zerada mostra "0". `shared/illustrations.tsx` deixa de ser usado.

### 5.17 Skeleton — `ui/skeleton.tsx`, `shared/skeletons.tsx`

Blocos com fundo `--surface-muted`, raio 4, pulso de 1,2 s. Cada skeleton reproduz a geometria final (linhas de 36 px na tabela; cartões de 84 px no kanban; grupo de 92 px nas estatísticas) para não haver salto.

### 5.18 Toast — `ui/sonner.tsx`, `app/layout.tsx`

Fundo `--surface-raised` opaco, borda `--border-default`, raio 8, sombra `md`, 13/20, ícone 16 na cor semântica. Sem barra lateral colorida, sem blur, sem `richColors`. Posição **inferior direita** (hoje `top-right`). 4 s; erro 6 s.

### 5.19 Aviso (callout) — `ui/alert.tsx`

Uma faixa: fundo `-bg` semântico, raio 8, padding 10/12, ícone 16 `-fg`, texto 13 `--text-primary`, ação à direita (`ghost sm` ou link). Sem barra lateral de 4 px (15 usos de `border-l-4`/`[3px]`). Variantes: `info`, `warning`, `danger`, `neutral`. Erro de seção: `danger` em **uma linha** — "Não foi possível carregar os KPIs. Tentar de novo" (hoje 75 px, print 11). Substitui o aviso de duplicidade (`minha-mesa/page.tsx:131`), `valores-suspeitos-banner.tsx`, `reuniao-desfecho-banner.tsx`, `qualidade-dados.tsx`, o bloco dourado em `lead-detail-sections.tsx:938`.

### 5.20 Gráficos — `relatorios/charts/theme.ts`, `chart-frame.tsx`

- Moldura: `Card` com título `t-section`, descrição 12 `--text-secondary`, legenda à direita do título (quadrado de 8 px raio 2 + nome 12).
- Grade: só horizontal, `--border-subtle`, contínua. Eixos sem linha e sem marca; rótulos 11 `--text-tertiary` tabulares; eixo Y com 56 px e valor em **uma linha** ("R$ 1,4 mi").
- Barra: canto superior com raio 3, largura máx. 28, **cor chapada** (sai o degradê verde, print 11). Linha: 2 px, **reta entre os pontos** (`type="linear"`; a suavização `monotone` inventa valores entre meses), ponto de 4 px só no hover. Área: mesma cor a 10%, chapada.
- **Um eixo Y por gráfico.** "Receita realizada" (liberado + comissão em dois eixos) vira **dois gráficos empilhados** com o mesmo eixo de meses, 160 px cada. **[D11]**
- Tooltip: `--surface-raised` opaco, borda `--border-default`, raio 6, sombra `md`, 12 px; título 12/600; cada série com quadrado de cor + nome `--text-secondary` + valor 500 tabular à direita. Sem blur (`theme.ts:51`).
- Cores: 4.12. Texto nunca usa a cor da série.

### 5.21 Dinheiro, avatar, tooltip, popover

- **`shared/money.tsx`** (novo): `<Money cents variant="short" | "full" />` com as regras de 4.7.
- **Avatar** (`ui/avatar.tsx`): 18 (cartão), 20 (tabela), 24 (timeline), 28 (cabeçalho). Fundo `--surface-muted`, iniciais 500 `--text-secondary`; sem `ring`.
- **`ui/tooltip.tsx`** (novo, sobre `@base-ui/react`): fundo `#141E30`, texto branco 12, raio 4, padding 4/8, atraso 400 ms. Substitui os `title=` espalhados onde a informação importa (critério do perfil, total da operação, motivo do bloqueio).
- **`ui/popover.tsx`** (novo): `--surface-raised`, borda, raio 8, sombra `md`, padding 12.

### 5.22 Paleta de comandos — `shared/command-palette.tsx`, `ui/command.tsx`

Largura 640, raio 12, opaca, sombra `lg`, a 20% do topo. Campo: altura 44, texto 14, ícone 16. Grupo: `t-overline`. Item: altura 36, raio 6, ícone 16 `--text-tertiary`, texto 13; selecionado `--surface-hover`. Resultado de lead: `StatusIcon` + nome 13/500 + e-mail ou telefone embaixo (12 `--text-tertiary`, como hoje) + nome do status à direita (12, caixa normal). Rodapé de 32 px com as dicas "↑↓ navegar · ↵ abrir · esc fechar" em `kbd`. Hoje o resultado usa um ponto colorido por status lendo `--color-status-*` (`command-palette.tsx:122-127`) e o nome do status em 10 px caixa alta (`:135`).

---

## 6. Telas

Medidas para janela de 1440×900. Com a sidebar de 232 e o padding de 24, o conteúdo tem 1160 de largura. Entre parênteses, o que cabe na janela dos prints (1470×754).

### 6.0 Moldura (vale para todas)

**Errado hoje:** sidebar que rola e some; cabeçalho translúcido de 56 px com o conteúdo vazando; busca centralizada sem relação com o conteúdo; nome e cargo do usuário ocupando o canto; conteúdo limitado a 1280 em todas as telas; fundo marfim que obriga tudo a virar cartão branco.

```
┌────────────┬──────────────────────────────────────────────────────────────────────┐
│ ▣ CREDIOS  │ [🔍 Buscar leads, ações…        ⌘K]                         🔔  (GM) │ 48
│     CRM    ├──────────────────────────────────────────────────────────────────────┤
│ TRABALHO   │  ← 24 →  Título da página  124                     [Ação] [Primária] │ y 68
│ ▸ Item     │                                                                      │
│ ▸ Item     │          barra de ferramentas (32)                                   │ y 112
│ ANÁLISE    │          conteúdo                                                    │ y 156
│ ▸ Item     │                                                                      │
│   232 px   │                              1160 px                                 │
└────────────┴──────────────────────────────────────────────────────────────────────┘
  marfim opaco, fixo                 branco
```

**Arquivos:** `src/app/(app)/layout.tsx` (grade, `data-app="crm"`, sidebar fixa, troca do `max-w-7xl` por `PageShell`), `shared/sidebar.tsx`, `shared/header.tsx`, `shared/user-menu.tsx`, `shared/command-palette-trigger.tsx`, `shared/notifications-bell.tsx`, novo `shared/page-shell.tsx`, novo `shared/page-header.tsx`.

### 6.1 Leads — lista (`/leads`)

**Errado hoje (print 02):** título em estilo diferente das outras telas + subtítulo sem função ("Acesso completo aos leads."); busca de largura total; 9 filtros com rótulo em cima em duas fileiras + dois interruptores (≈ 250 px); barra de visão/ordenar abaixo dos filtros; cabeçalho da tabela começa em y ≈ 446; linhas de 68 px por quebra de telefone e consultor; 4 linhas na dobra; 6 matizes de status + selo âmbar + pílula azul; valor com centavos.

```
y 68   Leads  000                                                    [+ Novo lead]
y 112  [≣ Lista|▦ Kanban] [🔍 Buscar nome, CPF, telefone… ] [Status ▾] [Consultor ▾] [Produto ▾] [＋ Filtro]   [Visões ▾] [Ordenar ▾]
y 156  ┌──┬────────────────────────┬──────┬────────────────────┬───────────┬────────────────┬─────────────┬───────────┬─────────────┬────────┐
       │☐ │ NOME                   │PERFIL│ STATUS             │     VALOR │ WHATSAPP       │ CONSULTOR   │ ORIGEM    │ ÚLT. CONTATO│ CRIADO │ 32
y 188  │☐ │ Nome do lead           │ A1   │ ◔ Aguardando resp. │ R$ 500 mil│ (00) 00000-0000│ (AB) Nome   │ Origem    │ há 3 dias   │ há 3 d │ 36
       │☐ │ Nome  [Condomínio]     │      │ ◑ Conversa inicial │ R$ 1,2 mi │ (00) 00000-0000│ (CD) Nome   │ Origem    │ ● há 12 dias│ há 6 d │
       │  …                                                                                                                                   │
y 856  └ 1–50 de 124                                                                                                              ‹  1 / 3  › ┘ 44
```

- Larguras (total 1160): seleção 36 · Nome flexível (mín. 220) · Perfil 56 · Status 176 · Valor 112 (direita) · WhatsApp 136 · Consultor 140 · Origem 112 · Último contato 124 · Criado 72 · ações 64 (aparecem no hover: abrir WhatsApp, abrir ficha).
- **Hierarquia da linha:** nome (500, grafite) → valor (500, tabular) → status → o resto em `--text-secondary`. Telefone em formato nacional numa linha só. **[D13]** Consultor = avatar 20 + primeiro nome e sobrenome numa linha; sem consultor = "Sem consultor" em `--text-faint`.
- **Atraso** (SLA estourado ou esfriando): só a célula "Último contato" muda — ponto vermelho + texto `--danger-fg`. Saem o triângulo antes do nome, o nome em vermelho e o segundo triângulo (`lead-list.tsx:99-123, 199-211`). Valores suspeitos: ícone 14 `--warning` depois do nome, com tooltip.
- **Primeira dobra:** 18 linhas (14 na janela dos prints; hoje 4).
- **Arquivos:** `leads/page.tsx`, `leads/lead-list.tsx`, `leads/lead-filters.tsx` (reescrita visual sobre `Toolbar`/`FilterChip`; a lógica de parâmetros de URL fica), `leads/view-toggle.tsx`, `leads/saved-views-menu.tsx`, `leads/sort-picker.tsx`, `leads/lead-bulk-actions.tsx` (barra flutuante), `leads/mobile-lead-cards.tsx`, `lib/formatters/phone.ts` (formato nacional), novo `ui/table.tsx`.

### 6.2 Leads — kanban (`/leads/kanban`)

**Errado hoje (print 03):** mesmo bloco de filtros; título "Pipeline (Kanban)" + instrução de uso como subtítulo; colunas começam em y ≈ 446; cabeçalho de coluna com fundo colorido por status e borda lateral colorida; coluna de vidro; cartão com 4–5 linhas, pílulas de origem e UF, etiqueta âmbar; cartão atrasado com borda vermelha + anel + triângulo; duas rolagens verticais; 2 cartões por coluna na dobra.

```
y 68   Leads  000 · R$ 00,0 mi                                           [+ Novo lead]
y 112  [≣ Lista|▦ Kanban] [🔍 …] [Status ▾] [Consultor ▾] [Produto ▾] [＋ Filtro]          [Visões ▾] [Ordenar ▾]
y 156  ┌ ○ Novo  00      R$ 0,0 mi ┐ ┌ ◔ Aguardando resp. 00  R$ 00,0 mi ┐ ┌ ◑ Conversa inicial 00 … ┐ ┌ ◕ Reunião … ┐  36
y 200  │ ┌───────────────────────┐ │ │ ┌───────────────────────────────┐ │
       │ │ Nome do lead      [A1]│ │ │ │ Nome do lead                  │ │       cartão 84 + 6
       │ │ R$ 500 mil · UF · Orig│ │ │ │ R$ 300 mil · UF · Origem      │ │
       │ │ há 3 dias        (AB) │ │ │ │ ● 12 dias sem contato    (AB) │ │
       │ └───────────────────────┘ │ │ └───────────────────────────────┘ │
y 888  └────── 272 ────────────────┘ └── 12 de espaço entre colunas ────┘
```

- O quadro ocupa `calc(100dvh − 156px − 12px)`: **a página não rola**, só as colunas (vertical) e o quadro (horizontal). Remover `min-h-[60vh]` e `max-h-[calc(100vh-12rem)]` (`lead-kanban.tsx:415, 675`).
- Mesmo cabeçalho e mesma barra da lista; só o alternador muda. O título é "Leads" nas duas visões.
- A instrução "Arraste cards…" sai; "Mostrando 500 leads (limite)" vira `Callout neutral` de uma linha acima do quadro, só quando ocorre.
- **Primeira dobra:** 4 colunas inteiras + início da 5ª, 7 cartões por coluna (6 na janela dos prints; hoje 2).
- **Arquivos:** `leads/kanban/page.tsx`, `leads/lead-kanban.tsx`, `leads/lead-kanban-card.tsx`, `leads/status-badge.tsx`, novo `lib/status/visual.ts`.

### 6.3 Ficha do lead (`/leads/[id]`) **[D8]**

**Errado hoje (prints 06–09):** botão "Voltar" solto; cartão-herói de 160 px com gradiente, nome em 30 px e valor em 24 px; 6 botões de mesmo peso, com "Excluir" no primeiro nível e "Mudar status" dourado; "Atribuído a…" numa linha solta; cartão só para explicar o que é Perfil A1; depois, 14 a 17 cartões empilhados em 60% da largura, cada um com rótulo/valor e a maioria das linhas em "—"; timeline num cartão à direita que termina cedo e deixa a coluna vazia por quatro telas de rolagem; texto técnico na timeline; conversa do WhatsApp, bancos, documentos, origem e proposta enterrados lá embaixo.

**Proposto:** cabeçalho fixo de duas faixas + painel de dados à esquerda + abas à direita (padrão Attio/HubSpot).

```
y 48   ┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
       │ Leads /  Nome do lead  [Perfil A1]  (◔ Aguardando resposta ▾)        [WhatsApp] [Marcar contato] [⋯]│ 52  fixo
y 100  │ Valor buscado   Valor do imóvel   LTV     Consultor        Último contato    Origem                │ 56
       │ R$ 500.000      R$ 1.200.000      42%     (AB) Nome ▾      há 3 dias         Direct                │
y 156  ├───────────────────────────────┬──────────────────────────────────────────────────────────────────┤
y 172  │ Contato                    ✎  │  Atividade 6   Conversa 1   Crédito   Documentos   Mensagens      │ 36
       │ WhatsApp   (00) 00000-0000 ⧉↗ │ ─────────────────────────────────────────────────────────────── │
       │ E-mail     nome@dominio    ⧉  │  ┌──────────────────────────────────────────────────────────┐   │
       │ Cidade     Cidade, UF         │  │ [WhatsApp ▾]  O que aconteceu?                            │   │ compositor 96
       │ ───────────────────────────── │  │                                          [Registrar ⌘↵]  │   │
       │ Imóvel e crédito           ✎  │  └──────────────────────────────────────────────────────────┘   │
       │ Tipo       Apartamento │  [Contatos e acontecimentos | Anotações]                        │
       │ Valor      R$ 1.200.000       │  HOJE                                                           │
       │ Buscado    R$ 500.000         │  ◉ Ligação · atendida          Nome · há 2 h                    │
       │ + 6 campos vazios             │    Texto do registro…                                           │
       │ ───────────────────────────── │  · Status: Novo → Aguardando resposta · Nome · há 3 dias        │
       │ Dados pessoais             ✎  │  ◉ WhatsApp                    Heloísa · há 3 dias              │
       │ Nome       Nome do lead       │    Texto da mensagem…                                           │
       │ + 4 campos vazios             │  ▸ 3 eventos do sistema                                         │
       │ ───────────────────────────── │                                                                 │
       │ Endereço do imóvel         ✎  │                                                                 │
       │ Nenhum dado. Preencher        │                                                                 │
       └────────── 344 ────────────────┴────────────────────────── 792 ───────────────────────────────────┘
                                   24 de espaço
```

**Cabeçalho da ficha** (fixo logo abaixo do cabeçalho do app; fundo `--surface-page`; fio inferior):
- Faixa 1 (52): migalha "Leads /" · nome `t-page` · etiqueta de perfil (forma longa) · `StatusBadge control` (abre o menu de status atual; lead fechado e usuário não admin: controle desabilitado com tooltip "Só o admin reabre") · selo `gold` "Operação concluída" quando fechado. À direita: **"WhatsApp"** (`primary`, ícone `MessageCircle`), **"Marcar contato"** (`outline`, ícone `Check` — é o atual "Último contato", um clique), **"⋯ Mais"** (`outline icon`): Copiar e-mail · Simulação do fundo · Reatribuir · — · Excluir lead (item em `--danger-fg`, só admin).
- Faixa 2 (56) — até 6 destaques, rótulo 12 `--text-secondary` em cima, valor 13/500 embaixo (o primeiro em 16/600):
  - CGI: Valor buscado · Valor do imóvel · LTV (buscado ÷ imóvel, quando os dois existem) · Consultor (avatar + nome; clicável para quem pode reatribuir) · Último contato (vermelho com ponto quando atrasado) · Origem.
  - Condomínio: Valor buscado · Unidades · Inadimplência · Consultor · Último contato · Origem.
- Sem gradiente, sem cartão, sem sombra.

**Avisos** (entre o cabeçalho e o corpo, `Callout`, um por linha): valores suspeitos (`warning`); reunião sem desfecho (`warning`, com os dois botões); lead Perfil A com a Heloísa ainda conduzindo (`info`: "A Heloísa está conduzindo a conversa." + "Primeiro contato em até 15 minutos de horário comercial." quando o status é Novo + botão **"Assumi o atendimento"** `tonal sm`). Este último substitui o `LeadPerfilCard` — **o botão não pode se perder**; o critério do perfil vai para o tooltip da etiqueta.

**Painel de dados** (esquerda, 344 px, `DefinitionList` por seção, separadas por fio, sem cartão; rola com a página):
- CGI, nesta ordem: Contato · Imóvel e crédito · Dados pessoais · Cônjuge · Endereço do imóvel · Parceiro (indicação + parceria) · Origem (Canal, Fonte, Página de entrada; "Ver jornada" expande os toques).
- Condomínio: Condomínio · Síndico · Contato · Operação · Financeiro · Parceiro · Origem.
- Campos vazios recolhidos (5.11). "Origem (somente leitura)" vira "Origem", sem botão de editar.

**Abas** (direita, 792 px, variante linha, com contagem):
1. **Atividade** (padrão) — compositor + timeline (5.12) com o segmentado "Contatos e acontecimentos | Anotações".
2. **Conversa** — resumo da qualificação da Heloísa (lista de definições + selo do estado) e, abaixo, a conversa do WhatsApp em balões (balão recebido `--surface-muted`, enviado `--primary-soft`, 13/20, máx. 72% da largura; rodapé 11 `--text-tertiary`; "não entregue" em `--danger-fg`).
3. **Crédito** — Score e Cadastro PF lado a lado (2 colunas); Pré-análise; Bancos e propostas (tabela 5.7 + "Adicionar banco" abrindo o formulário, em vez do formulário sempre aberto); Gerar proposta; botão Simulação do fundo.
4. **Documentos** — lista de documentos por tipo; ações "Copiar link do portal" e "Enviar por e-mail" no cabeçalho da aba.
5. **Mensagens** — mensagens sugeridas do playbook para o status atual.

Visibilidade: **as mesmas condições de hoje** em `leads/[id]/page.tsx:332-481` (perfil marketing não vê timeline, conversa, bancos, pré-análise, documentos, proposta; comissão só admin). Aba sem nenhum bloco visível não aparece; para marketing a aba padrão é **Crédito**.

Largura < 1100 px: o painel de dados vira a primeira aba ("Dados") e o corpo fica em uma coluna.

**Primeira dobra:** nome, perfil, status, três valores, consultor, último contato, origem, contato completo, imóvel e crédito, compositor e ~8 eventos. Hoje: nome, valor, seis botões, explicação do perfil e uma linha preenchida.

**Arquivos:** `leads/[id]/page.tsx` (recomposição; os blocos `Suspense` continuam os mesmos, só mudam de lugar), `leads/lead-detail-header.tsx`, `leads/lead-detail-sections.tsx`, `leads/lead-editable-card.tsx` (passa a renderizar `DefinitionList` dentro de `Section`), `leads/lead-condominio-cards.tsx`, `leads/lead-perfil-card.tsx` (vira `Callout`), `leads/lead-timeline.tsx`, `leads/lead-timeline-tabs.tsx`, `leads/lead-anotacoes.tsx`, `leads/lead-whatsapp-conversa.tsx`, `leads/lead-score-card.tsx`, `leads/lead-cadastro-card.tsx`, `leads/lead-pre-analise-card.tsx`, `leads/lead-bancos-card.tsx`, `leads/lead-documentos-card.tsx`, `leads/lead-proposta-card.tsx`, `leads/mensagens-sugeridas.tsx`, `leads/lead-parceiro-editar.tsx`, `leads/valores-suspeitos-banner.tsx`, `leads/reuniao-desfecho-banner.tsx`, `shared/back-button.tsx` (sai da ficha).

Atenção: `leads/[id]/page.tsx`, `lead-detail-sections.tsx` e `lead-pre-analise-card.tsx` têm alterações não commitadas no repositório (git status). Fazer esta fase depois que esse trabalho for commitado.

### 6.4 Minha mesa (`/minha-mesa`)

**Errado hoje (print 01):** título com ícone + saudação (≈ 70 px); quatro cartões de número com ícone em chip (65 px); aviso de duplicidade com barra amarela; blocos empilhados (score, reuniões, faxina) **antes** da fila; cada item da fila com ~170 px, barra lateral numa de 7 cores, etiqueta âmbar, selo de status colorido, selo de motivo, frase em serifa itálica e botão verde; 2 itens e meio na dobra.

```
y 68   Minha mesa                                      [Todos|CGI|Condomínio]  [Ver de: Nome ▾]
y 112  ┌ Novos 24h │ Contatados hoje │ SLA pendente │ Pipeline ativo ┐
       │ 0         │ 0               │ ● 0          │ R$ 00,0 mi     │  56
y 184  ├──────────────────────────────────────────────────────────┬───────────────────────────┤
       │ Fazer agora  00                                           │ Hoje                      │
y 212  │ ┌──────────────────────────────────────────────────────┐ │ Próximas reuniões      3  │
       │ │ Nome [A1]  R$ 500 mil · Cidade, UF · Origem   ○ Novo ↗│ │ 14:00 Nome do lead        │
       │ │ ● SLA estourado — sem primeiro contato há N dias     │ │ 16:30 Nome do lead        │
       │ │ [Abrir WhatsApp com a mensagem] [Sem mensagem] [Liguei]│ │ ───────────────────────── │
       │ └──────────────────────────────────────────────────────┘ │ Novos para mim         2  │
       │ ┌──────────────────────────────────────────────────────┐ │ Nome · R$ 300 mil · há 2 h│
       │ │ Nome [A1]  R$ 1,2 mi · Cidade, UF · Origem  ◕ Reunião… ↗│ │ ───────────────────────── │
       │ │ ● Reunião de dd/mm, hh:mm sem desfecho                │ │ Carteira em risco      5  │
       │ │ [Realizada] [Não aconteceu]                           │ │ Nome · 12 dias sem contato│
       │ └──────────────────────────────────────────────────────┘ │ ───────────────────────── │
       │  …                                                        │ Pendências do admin       │
       │                                                           │ 1 duplicidade de CPF  →   │
       │                                                           │ 2 pedidos de score    →   │
       └────────────────────── 816 ───────────────────────────────┴────────── 320 ────────────┘
```

- **Cabeçalho:** só "Minha mesa". Em modo supervisão, um `Callout neutral` de uma linha: "Você está vendo a mesa de Nome — somente leitura." A saudação sai.
- **Faixa de números:** `StatGroup size="sm"` (56 px). "SLA pendente" com ponto vermelho quando > 0.
- **Coluna principal (816):** a fila "Fazer agora" (5.10) vem **primeiro**. O bloco de faxina, quando houver, entra como grupo recolhível no topo da própria fila, com o mesmo item.
- **Trilho direito (320)**, seções com fio e sem cartão, linhas de 32 px: Próximas reuniões · Novos para mim · Carteira em risco · Pendências do admin (duplicidades e pedidos de score, cada uma em uma linha com link). Abaixo de 1100 px, o trilho desce para depois da fila.
- **Hierarquia:** fila → motivo de cada item → ação tonal. Os números e o trilho são contexto.
- **Primeira dobra:** números + 6 itens da fila + trilho inteiro (5 itens na janela dos prints; hoje 2,5).
- **Arquivos:** `minha-mesa/page.tsx`, `minha-mesa/mini-placar.tsx` (→ `StatGroup`), `fila-fazer-agora.tsx`, `card-fazer-agora.tsx`, `cadencia-actions.tsx` (variantes de botão; arquivo com alteração não commitada), `quick-actions-toolbar.tsx`, `bloco-proximas-reunioes.tsx`, `bloco-novos-para-mim.tsx`, `bloco-carteira-em-risco.tsx`, `bloco-faxina.tsx`, `bloco-solicitacoes-score.tsx`, `filtro-produto.tsx`, `relatorios/consultor-picker.tsx`.

### 6.5 Leads novos — triagem (`/admin/leads-novos`)

**Errado hoje (print 05):** grade de cartões de 285 px de altura (6 por tela); nome em Space Grotesk, rótulos em mono caixa alta com ícone, valor buscado em azul de link; dois botões de largura total por cartão.

**Proposto:** tabela de triagem (5.7), porque a decisão é comparar leads lado a lado.

```
y 68   Leads novos  00
y 112  [🔍 Buscar…] [Origem ▾] [Produto ▾]                                              [Ordenar ▾]
y 156  NOME               CHEGOU    BUSCADO   IMÓVEL      LTV   RENDA      TIPO DE IMÓVEL   LOCAL         ORIGEM     
y 188  Nome do lead       há 3 d  R$ 200 mil  R$ 500 mil  40%   R$ 15 mil  Apartamento      Cidade, UF    Origem     [Qualificar] [✕]
       …
```

- Larguras: Nome flexível (mín. 200) · Chegou 80 · Buscado 104 · Imóvel 104 · LTV 56 · Renda 96 · Tipo 132 · Local 140 · Origem 104 · ações 148. Valores à direita.
- Ações por linha, sempre visíveis: **"Qualificar"** (`tonal sm`) e **✕ "Desqualificar"** (botão-ícone `ghost sm` com tooltip). WhatsApp entra como ícone no hover.
- LTV acima de 60% em `--danger-fg` (é a trava da política); renda ausente fica em branco.
- **Primeira dobra:** 18 leads (hoje 6).
- **Arquivos:** `admin/leads-novos/page.tsx`, `leads-novos/leads-novos-board.tsx`, `leads-novos/atribuir-dialog.tsx`.

### 6.6 Em negociação (`/negociacoes`)

**Errado hoje (print 04 e código):** título com ícone + subtítulo de duas frases; segmentado grafite + select solto; estado vazio em caixa tracejada com serifa itálica; com dados, grade de cartões com barra lateral colorida pelo "semáforo" e selos de banco em várias cores (`negociacoes-board.tsx:150, 226-238`).

**Proposto:**
- Cabeçalho "Em negociação" + contador; barra com `[Todos|CGI|Condomínio]` (segmentado) e `[Consultor ▾]` (chip).
- `StatGroup size="sm"`: Em negociação · Em jogo (R$) · Para falar hoje (ponto vermelho se > 0).
- Lista de itens no formato do item da fila (5.10), uma coluna de até 960 px: linha 1 nome + valor + "em negociação há N dias" + local; linha 2 o semáforo como **texto com ponto** ("● Falar hoje · falou há 3 dias") em vermelho/âmbar/secundário; linha 3 bancos como texto ("Banco A — em análise · Banco B — aprovado", com ✓ verde só no aprovado e ✕ cinza no recusado); linha 4 ações.
- Vazio: `EmptyState page` — "Nenhuma negociação aberta" + uma frase.
- **Arquivos:** `negociacoes/page.tsx`, `negociacoes/negociacoes-board.tsx`, `negociacoes/consultor-filter.tsx`.
- Não vi esta tela com dados (o print está vazio): validar o desenho com 3–5 negociações reais antes de fechar.

### 6.7 Relatórios, Painel executivo, Meu desempenho

**Errado hoje (prints 10, 11, 14):** título de 30 px; subtítulo com o período em mono caixa alta; selo "Acesso completo"/"Admin" dourado no canto; filtros dentro de um cartão, com rótulos desalinhados e quebrando em duas fileiras; quatro cartões de KPI com gradiente e rótulo mono; em Meu desempenho, três cartões **inteiros** em vermelho/verde logo abaixo; "Disciplina de follow-up" com 7 caixinhas centralizadas e nota em serifa itálica; gráfico com dois eixos, degradê e curva suavizada; bloco de erro de 75 px.

```
y 68   Relatórios                                              Dados de dd/mm, hh:mm  [Atualizar]
y 112  [Últimos 30 dias ▾] [Produto ▾] [Consultor ▾] [Origem ▾] [UF ▾] [Valor ▾]
y 156  (aviso de qualidade de dados, 1 linha, só se houver)
y 200  ┌ Leads novos │ Pipeline ativo │ Fechamentos │ Conversão ┐
       │ 00          │ 000            │ 0           │ 0,0%      │  92
       │ ▼ 0,0%      │ R$ 00,0 mi     │ R$ 0        │ 90 dias   │
y 316  ┌ Funil de conversão ──────────────────────┐ ┌ Volume por dia ──────────────────────┐
       │ barras horizontais azuis, rótulo à esq.,  │ │ área empilhada, até 6 canais + Outros │   320
       │ número à direita                          │ │                                       │
       └────────────── 568 ────────────────────────┘ └──────────────── 568 ──────────────────┘
```

- Cabeçalho: título + (à direita) carimbo "Dados de…" em 12 `--text-tertiary` + "Atualizar" (`outline`). Painel executivo: "Exportar PDF" (`outline`). Os selos "Acesso completo", "Visão de marketing", "Admin" saem do cabeçalho (o acesso já define o que aparece).
- Filtros: uma linha de `FilterChip`, sem cartão. O período ativo aparece no próprio chip.
- KPIs: um `StatGroup`. Em Meu desempenho, um segundo `StatGroup` para Esfriando · SLA atrasado · Aguardando minha ação, com **ponto** vermelho/âmbar e link "Ver lista" — nada de cartão colorido.
- Disciplina de follow-up: `StatGroup size="sm"` de 7 colunas; a explicação de "auto-perdido" vira tooltip no rótulo.
- Gráficos em grade de **2 colunas** (568 cada, 24 de espaço) quando a leitura permite (funil + volume; pipeline + origem); largura total só para tabelas. Tema 5.20.
- Painel executivo: o número da projeção do mês é o único `t-num-lg`. "Receita realizada" em dois gráficos empilhados (liberado; comissão — este só admin, como hoje).
- Erro de seção: `Callout danger` de uma linha.
- **Primeira dobra:** filtros + KPIs + dois gráficos inteiros (hoje: filtros + KPIs + o título do funil).
- **Arquivos:** `relatorios/page.tsx`, `admin/painel-executivo/page.tsx`, `meu-desempenho/page.tsx`, `relatorios/report-filters.tsx`, `exec-filters.tsx`, `desempenho-filters.tsx`, `kpi-card.tsx`, `kpi-executive.tsx`, `saude-cards.tsx`, `disciplina-followup.tsx`, `projecao-mes.tsx`, `distribuicao-cards.tsx`, `qualidade-dados.tsx`, `render-section.tsx` (erro de seção), `atualizar-relatorios.tsx`, `comparativo-periodos.tsx`, `historico-fechamentos.tsx`, `mql-sql-funil.tsx`, `percentis-tempo.tsx`, `pipeline-em-reais.tsx`, `top-origens.tsx`, `sparkline.tsx`, e todos de `relatorios/charts/` (`theme.ts`, `chart-frame.tsx`, `conversion-funnel.tsx`, `pipeline-status.tsx`, `volume-por-dia.tsx`, `receita-mensal-exec.tsx`, `tempo-medio.tsx`, `origem-roi.tsx`, `performance-consultores.tsx`, `performance-uf.tsx`, `loss-reasons.tsx`), `relatorios/google-ads-client.tsx`.

### 6.8 Atividades e Consultores

- **Atividades (print 15):** dois estados vazios empilhados. Proposto: cabeçalho "Atividades" + contador; filtros em chips (Período, Consultor, Tipo) + "Recarregar" (`ghost`); `StatGroup size="sm"` com os totais por tipo **mostrando zero** quando não há nada; abaixo, a timeline (5.12, só leitura) ou **um** `EmptyState inline`. Arquivos: `atividades/page.tsx`, `atividades/*`.
- **Consultores (print 16):** tela inteira vazia pedindo uma escolha. Visual: mesmo cabeçalho; seletor de consultor como `FilterChip` na barra; `EmptyState page` até escolher. (Abrir já com um consultor selecionado é decisão de UX — seção 9.) Arquivos: `admin/consultores/page.tsx`, `consultores/consultor-select.tsx`.

### 6.9 Parceiros (`/parceiros`, `/parceiros/[id]`)

**Errado hoje (print 12):** título com ícone + subtítulo; quatro cartões de número grandes (115 px) sem rótulo em cima; bloco "Candidatos — triagem" dentro de um cartão com barra amarela e, dentro dele, cada candidato em outra caixa; depois pílulas de filtro; depois a tabela — três listas diferentes na mesma página.

```
y 68   Parceiros                                               [Comissões] [+ Novo parceiro]
y 112  ┌ Aguardando triagem │ Em andamento │ Ativos │ Perdidos (90 dias) ┐   56 (cada um é link-filtro)
y 184  [Todos | Triagem 00 | Em andamento | Ativos | Perdidos]      [🔍 Buscar…] [Segmento ▾] [Responsável ▾]
y 228  NOME            SEGMENTO              CIDADE/UF     STATUS        RESPONSÁVEL    ÚLT. CONTATO   CRIADO
       Nome            Assessor de invest.   Cidade/UF     Novo          Triagem        —              há 2 d   [Chamar] [Fazer triagem]
```

- Uma tabela só. Os candidatos em triagem são a aba "Triagem" (com contador) — as ações "Chamar" (`ghost sm`) e "Fazer triagem" (`tonal sm`) aparecem na linha. O bloco amarelo sai.
- Status do parceiro: selo `neutral`/`info`/`success`/`danger` conforme o estado (um matiz por significado, não por estado).
- Ficha do parceiro: mesma anatomia da ficha do lead (cabeçalho de duas faixas + dados à esquerda + abas Gestão comercial · Indicações · Comissões · Contratos · Histórico).
- **Arquivos:** `parceiros/page.tsx`, `parceiros/[id]/page.tsx`, `parceiros/comissoes/page.tsx`, `parceiros/novo/page.tsx`, `components/parceiros/*` (`bloco-parceiros.tsx`, `parceiro-status-badge.tsx`, `parceiro-gestao.tsx`, `parceiro-form.tsx`, `parceiro-acoes.tsx`, `parceiro-contratos.tsx`, `comissao-acoes.tsx`, `convidar-em-lote.tsx`…).

### 6.10 Configurações (`/configuracoes` e subpáginas)

**Errado hoje (print 13):** 10 cartões de 150 px em grade, cada um com ícone em chip, seta, título e 2–3 linhas de descrição; o décimo fica abaixo da dobra; subpáginas com três estilos de título.

**Proposto:** layout de configurações em duas colunas, igual em todas as subpáginas.

```
y 68   Configurações
y 112  ┌ Pessoas ────────┐   Usuários                                        [Convidar usuário]
       │ Usuários        │   Convide consultores, mude perfis e desative contas.
       │ Funil           │   ┌ tabela / formulário da subpágina ─────────────────────────────┐
       │ Status do funil │   │                                                                │
       │ Roteamento      │   └────────────────────────────────────────────────────────────────┘
       │ Cadências       │
       │ Mensagens       │
       │ Simulação       │
       │ Proposta (CGI)  │
       │ Condomínios     │
       │ Integrações     │
       │ Tracking        │
       │ Google Ads      │
       │ WhatsApp        │
       └──── 200 ────────┘   ───────────────────────── até 760 (formulário) ou flexível (tabela)
```

- Navegação interna de 200 px (mesmo estilo dos itens da sidebar, grupos com `t-overline`); `/configuracoes` abre direto em Usuários. Sai a página-índice de cartões.
- Cada subpágina: `PageHeader` com descrição de uma linha (aqui o subtítulo é permitido) e a primária à direita.
- Nomes sem jargão na navegação: "Tracking de origem" → "Origens"; "Conversões Google Ads" → "Google Ads"; "Saúde do WhatsApp" → "WhatsApp". (Renomear é com o agente de UX; o desenho comporta qualquer rótulo.)
- **Arquivos:** novo `configuracoes/layout.tsx` (navegação interna), `configuracoes/page.tsx` (redireciona), as 10 subpáginas (`usuarios`, `roteamento`, `mensagens`, `cadencias`, `simulacao`, `simulacao-condominio`, `status`, `tracking`, `google-ads`, `whatsapp`), `components/configuracoes/*`.

### 6.11 Novo lead (`/leads/novo`)

**Errado hoje (print 17):** subtítulo falando de webhook e mostrando a rota da API; segmentado de produto em estilo próprio; seções em cartões de largura total (1166 px) com campos esticados; selects estreitos ao lado de inputs largos; "OPCIONAL" em caixa alta + dica repetindo; renda com "0" de placeholder.

```
y 68   Leads /  Novo lead
y 112  [Crédito com garantia de imóvel | Crédito para condomínio]
y 160  Dados pessoais
       Nome *                               CPF ou CNPJ (opcional)
       [                              ]     [                              ]
       Estado civil                         Ocupação
       [Selecione                    ▾]     [Selecione                    ▾]
       Renda mensal
       [R$                            ]
       ───────────────────────────────────────────────────────────────────── (fio, 24 acima e abaixo)
       Contato
       WhatsApp *                           E-mail
       …
       ──────────────────────────── 760 ────────────────────────────────────
       [rodapé fixo]                                          [Cancelar] [Criar lead]
```

- Largura `form` (760), duas colunas, controles de 36 px, seções por `Section`. Sem subtítulo.
- **Arquivos:** `leads/novo/page.tsx`, `leads/lead-create-form.tsx`, `leads/lead-condominio-create-form.tsx`. O mesmo padrão vale para `parceiros/novo` e `parceiro-form.tsx`.

### 6.12 Demais telas internas

Auditoria, Duplicidades, Perfil, Comissões, Google Ads (relatório): aplicar `PageHeader` + `Toolbar` + `Table`/`Section` sem desenho próprio. Perfil → largura `form`, seções Aparência · Segurança · Dados. Duplicidades → tabela com as duas fichas lado a lado no diálogo de resolução (`leads/duplicidade-card.tsx`).

### 6.13 Celular

Não é o foco. O que precisa continuar funcionando: sidebar em sheet, navegação inferior, cartões de lead no lugar da tabela (`mobile-lead-cards.tsx`, redesenhados com a mesma anatomia do cartão do kanban), ficha em uma coluna com "Dados" como primeira aba, diálogos `md`/`lg` como sheet de baixo, inputs em 16 px. Validar as quatro telas principais em 390 px ao final de cada fase.

---

## 7. Sequência de implementação (lado visual)

Princípio da ordem: as três primeiras fases mudam **todas** as telas de uma vez, quase sem tocar em arquivos de tela (tokens, moldura, átomos). As fases seguintes recompõem tela a tela, começando por onde o usuário passa o dia.

| Fase | Entrega | Arquivos principais | Esforço | Depende de |
|---|---|---|---|---|
| **F0 — Preparação e trava** | `data-app="crm"` no layout; capturas de referência das 17 telas (claro e escuro); script de verificação que conta os padrões proibidos | `(app)/layout.tsx`, novo `scripts/check-design.mjs` | 3–4 h | trabalho pendente commitado |
| **F1 — Tokens e fonte** | Bloco de tokens do CRM (4.13); Inter como família única; texto base 13; raios; sombras; vidro e gradiente neutralizados por CSS | `app/globals.css`, `app/layout.tsx` | 6–8 h | F0 |
| **F2 — Moldura** | Sidebar fixa e opaca; cabeçalho de 48 opaco; busca alinhada; avatar; `PageShell` com larguras | `(app)/layout.tsx`, `shared/sidebar.tsx`, `header.tsx`, `user-menu.tsx`, `command-palette-trigger.tsx`, `notifications-bell.tsx`, `mobile-nav.tsx`, `bottom-nav.tsx`, novo `page-shell.tsx` | 4–6 h | F1 |
| **F3 — Primitivos** | Átomos refeitos (botão, selo, cartão, campos, abas, diálogo, sheet, toast, skeleton, aviso, avatar, menu, paleta); novos: tabela, tooltip, popover, cabeçalho de página, seção, estatística, barra de ferramentas, chip de filtro, lista de definições, estado vazio, dinheiro; `StatusBadge`/`StatusIcon`/`PerfilBadge`; `lib/status/visual.ts` | `components/ui/*` (15 alterados + 3 novos), `components/shared/*` (8 novos + `empty-state`, `skeletons`, `command-palette`), `leads/status-badge.tsx`, `leads/perfil-badge.tsx` | 14–18 h | F1 |
| **F4 — Leads: lista e kanban** | 6.1 e 6.2 | ver 6.1, 6.2 | 10–14 h | F2, F3 |
| **F5 — Ficha do lead** | 6.3 | ver 6.3 | 16–20 h | F3; arquivos da ficha sem alterações pendentes |
| **F6 — Minha mesa, Leads novos, Em negociação** | 6.4, 6.5, 6.6 | ver 6.4–6.6 | 10–12 h | F3 |
| **F7 — Análise e gráficos** | 6.7, 6.8; tema dos gráficos (5.20, 4.12) | ver 6.7, 6.8 | 12–14 h | F3 |
| **F8 — Parceiros, Configurações, formulários, demais** | 6.9–6.12 | ver 6.9–6.12 | 10–12 h | F3, F4 (tabela) |
| **F9 — Limpeza e trava** | Troca em massa das classes antigas; remoção de apelidos, tokens e utilitários mortos (tabela "Sai" de 4.13); script de verificação passa a falhar o build; revisão de modo escuro, densidade, foco e celular | todo `src/app/(app)` e `src/components` do CRM; `globals.css`; `shared/illustrations.tsx` (remover) | 6–8 h | F4–F8 |
| **Total CRM interno** | | | **91–116 h** | |
| F10 — Portais externos (posterior) | Portal do parceiro, portal do cliente, agenda pública, login: mesma linguagem, com decisão própria sobre fonte e fundo | `app/portal-parceiro/**`, `app/portal/**`, `app/agendar/**`, `app/(auth)/**`, `components/portal*` | não estimado aqui | F9 |

F4 a F8 podem andar em paralelo depois de F3. Se for preciso cortar, a ordem de valor é F1 → F3 → F4 → F5 → F6; F7 e F8 podem esperar.

### 7.1 Detalhe por fase

**F0.** O script `check-design.mjs` procura, em `src/app/(app)` e nas pastas de componentes do CRM (não nos portais, não em `(print)`, não em `proposta-faixa-pdf.tsx`): `text-[`, `tracking-[`, `font-serif`, `font-display`, `font-outfit`, `font-mono`, cores cruas (`(bg|text|border|ring|from|to)-(red|rose|orange|amber|yellow|green|emerald|teal|cyan|sky|indigo|violet|purple|slate|gray|zinc)-\d`), `backdrop-blur`, `surface-(frosted|vibrant|ethereal)`, `shadow-gold-glow`, `radial-gradient`, `border-l-4`, `border-l-[3px]`, `italic`. Em F0 ele só imprime a contagem.
*Validar:* a contagem inicial bate com 1.3 (212 tamanhos arbitrários; 355 cores cruas, contadas em todo `src`).

**F1.** Escrever os blocos `:root:has([data-app="crm"])` e `.dark:has([data-app="crm"])`. Mover os raios para `@theme` comum. No mesmo escopo, neutralizar o que ainda não foi migrado: `.surface-frosted, .surface-vibrant, .surface-ethereal { background: var(--surface-raised); backdrop-filter: none; box-shadow: none }`, `.font-serif { font-style: normal }`, `.lucide { stroke-width: 1.5 }`. Em `layout.tsx`: Inter com `weight: "400 700"` e `preload: true`; Jakarta e Space Grotesk com `preload: false`; toasts em `bottom-right` sem `richColors`.
*Validar:* (1) em qualquer tela do CRM, o inspetor mostra uma única família; (2) abrir um diálogo, um menu e um toast — os três usam os tokens novos (prova de que o escopo alcança o que é renderizado fora da árvore); (3) rolar a ficha — nada aparece por trás do cabeçalho; (4) login, `/portal-parceiro` e `/portal/[token]` idênticos às capturas de referência; (5) texto secundário visivelmente mais claro que o principal na lista de leads.
*Riscos:* o seletor `:has()` e a sobrescrita de `--text-sm`/`--font-*`/`--radius-*` por escopo dependem de como o Tailwind 4 emite as classes — testar primeiro com um token só (ver seção 10). Se o arquivo do Inter não cobrir o peso 600, baixar o Inter variável oficial (licença OFL) para `src/app/fonts/`.

**F2.** Sidebar com `sticky top-0 h-dvh overflow-y-auto`; grade do layout com `h-dvh` na coluna de conteúdo para o kanban poder ocupar a altura exata.
*Validar:* rolar a ficha até o fim com a sidebar parada; em 1920 px a lista usa a largura toda; em 390 px a navegação inferior e o menu em sheet continuam funcionando.

**F3.** Manter por enquanto os nomes antigos como apelidos (`variant="soft"` → `tonal`; `accent` → `primary`; `secondary` → `outline`; variantes antigas do selo mapeadas para as novas) para as telas compilarem sem alteração; os apelidos saem em F9.
*Validar:* lista de leads (selo de status neutro com ícone; etiqueta A1 dourada pequena); diálogo de fechamento (largura `md`, opaco, sem faixa cinza); um toast de sucesso e um de erro; `/configuracoes/status` (reordenar ainda funciona; um status criado na hora aparece com ícone de progresso na lista de leads, não cinza).

**F4.** *Validar:* contar linhas visíveis na lista em 1440×900 (meta 18) e cartões por coluna no kanban (meta 7); nenhum texto de célula em duas linhas; arrastar um cartão para "Fechado" abre o diálogo como antes; filtros aplicados aparecem como chips e sobrevivem a recarregar (URL); seleção em lote abre a barra flutuante; perfis consultor e marketing veem as mesmas colunas de hoje.

**F5.** *Validar:* com um lead CGI completo, um lead CGI recém-criado (quase tudo vazio) e um lead de condomínio; nos perfis admin, consultor e marketing (marketing não vê Atividade, Conversa, Documentos, bancos, proposta — igual a hoje); "Assumi o atendimento" continua disponível para lead Perfil A com a Heloísa ativa; excluir só no menu "Mais", só admin; edição por seção salva como antes; timeline sem nenhuma chave com sublinhado.
*Risco:* é a fase de maior superfície (≈ 20 arquivos, 3.500 linhas). Fazer em dois passos entregáveis: (a) cabeçalho + painel de dados + aba Atividade, com os demais blocos empilhados provisoriamente numa aba "Mais"; (b) distribuição nas abas Conversa, Crédito, Documentos, Mensagens.

**F6.** *Validar:* 6 itens da fila na dobra; nenhum botão verde; nenhuma barra lateral colorida; modo supervisão sem botões de ação; "Qualificar" e "Desqualificar" na triagem com os mesmos diálogos.

**F7.** *Validar:* nenhum gráfico com dois eixos; eixos em uma linha; a mesma cor para o mesmo canal em todos os gráficos, com e sem filtro; relatório no perfil marketing sem comissão e sem desempenho por consultor (igual a hoje); modo escuro legível.

**F8.** *Validar:* navegação interna de Configurações em todas as 10 subpáginas; formulário de novo lead em 760 px com selects de largura total; tabela única em Parceiros.

**F9.** *Validar:* `check-design.mjs` com zero ocorrências e ligado ao `lint`; passar pelas 17 telas em claro/escuro × compacta/confortável/espaçosa; navegação só por teclado na lista, no kanban e na ficha com anel de foco visível; contraste dos pares da seção 4 conferido no navegador.

### 7.2 Riscos gerais

| Risco | Mitigação |
|---|---|
| Mudança de token vazar para os portais | Escopo `:has([data-app="crm"])`; capturas de referência dos portais em F0 e comparação em F1. |
| Conflito com trabalho em andamento (29 arquivos modificados no git status, 4 deles de tela) | Commitar antes; F5 e `cadencia-actions.tsx` só depois. |
| Regressão de permissão ao mover blocos da ficha | Mover os blocos **com** suas condições (`!isMarketing`, `canEdit`, `isAdmin`, `cgi`); testar nos três perfis; `tests/permissions.test.ts` e `tests/mascaramento.test.ts` continuam passando. |
| Texto de 13 px ser pequeno para alguém | Preferência "Espaçosa" (14 px) já existe; decisão D12. |
| Timeline antiga com texto técnico gravado no banco | Renderizar a partir de `metadata` quando existir; para registros antigos sem `metadata`, trocar chaves conhecidas por nomes na exibição (função pura, com teste). |
| Modo escuro revisado só no fim | Tokens escuros entram juntos em F1; cada fase valida as telas tocadas também no escuro. |
| Fase grande demais para revisar | Um PR por fase; F5 em dois PRs. |

### 7.3 O que NÃO fazer

- Não instalar biblioteca de animação, de datas, de gráficos nem de ícones.
- Não criar ilustrações, nem manter as 6 de `illustrations.tsx`.
- Não dar um seletor de cor por status ao admin.
- Não pôr sparkline em toda estatística, nem animar números.
- Não fazer transição de rota, cascata de entrada, nem efeito de hover em cartão que não é clicável.
- Não refazer o celular além de mantê-lo funcionando.
- Não implementar sidebar recolhível, edição campo a campo ou colunas redimensionáveis nesta rodada (ganho pequeno, custo alto).
- Não mexer nos PDFs (proposta, simulação, contrato) nem na rota `(print)`.
- Não buscar paridade perfeita de modo escuro em telas que ninguém usa no escuro antes de terminar o claro.
- Não polir Auditoria, Duplicidades e Google Ads além de aplicar os componentes padrão.
- Não abrir exceção de cor "só desta vez": se uma tela pede um matiz novo, o desenho da tela está errado.

---

## 8. Decisões do owner

Cada item traz o que muda, a recomendação, o motivo e o que acontece se a resposta for não. D1 a D6 revertem pontos aprovados em maio/2026.

| # | Decisão | Recomendação | Motivo | Se disser não |
|---|---|---|---|---|
| **D1** | **Uma família de fonte no CRM (Inter)** em vez de cinco. Jakarta, Space Grotesk, Fraunces e Outfit saem do CRM interno; continuam no site e, por ora, nos portais. | Sim. | Três ou quatro famílias por tela é a causa mais visível de "cru". Inter já está no repositório, tem algarismos tabulares e foi desenhada para interface densa. A marca continua no logo, no azul e no dourado. | Plano B: Plus Jakarta Sans em tudo, Inter só nos números (duas famílias). Jakarta é mais larga (não medi quanto), então cabem menos caracteres por coluna, e os números ficam com desenho diferente do texto. Space Grotesk, Fraunces e Outfit saem de qualquer forma. |
| **D2** | **Fundo de trabalho branco**; o marfim da marca vai para a moldura (sidebar, colunas do kanban, cabeçalho de tabela). | Sim. | Em fundo marfim, todo conteúdo precisa de um cartão branco para ter contraste — é isso que gera a pilha de cartões. No branco, tabela e formulário ficam direto na página; selos e gráficos ganham nitidez. | Mantém-se o marfim como fundo e o conteúdo fica direto sobre ele, com fios (sem cartões brancos). Funciona, mas as tintas de selo e de seleção precisam ser recalibradas e a tela fica mais "papel pardo". |
| **D3** | **Sem vidro/blur**: saem os 4 materiais translúcidos. | Sim. | Causa um defeito visível (conteúdo vazando pelo cabeçalho), custa desempenho e não informa nada. As referências atuais (Linear 2026, Geist) usam superfície opaca. | Manter vidro só no véu do diálogo (blur de 4 px atrás do diálogo opaco). Cabeçalho e sidebar ficam opacos de qualquer forma, pelo defeito. |
| **D4** | **Dourado deixa de ser cor de botão**; passa a marcar valor: Perfil A1/A2, operação concluída, etiqueta "CRM". | Sim. | Duas cores de ação (azul e dourado, mais o verde) deixam a tela sem um "próximo passo" claro. Reservado, o dourado volta a significar algo. | Mantém-se **um** botão dourado: "Fechar operação" no diálogo de fechamento. Em nenhum outro lugar. |
| **D5** | **Status do funil sem cor própria**: ícone de progresso azul + nome; verde só "Fechado"; cinza para encerrados. Cabeçalhos de coluna do kanban neutros. | Sim. | 11 status em 9 matizes fazem da cor de status a cor dominante de todas as telas; e status criado pelo admin já fica cinza hoje. O ícone de progresso mostra a posição no funil, que a cor não mostrava. | Meio-termo: 4 matizes por fase (entrada azul, contato azul-claro, documentação violeta, negociação índigo) aplicados **só ao ícone**. Texto e fundo continuam neutros. |
| **D6** | **Estado vazio sem ilustração e sem serifa itálica**: ícone pequeno, título, uma frase, uma ação. | Sim. | São o traço mais "modelo pronto" da interface e hoje aparecem duplicados. | Manter ilustração apenas no estado vazio de página inteira (2 telas). Serifa itálica sai de qualquer forma. |
| **D7** | **Botão primário no azul-600 (#3863CC)** em vez do azul da marca (#4B7BE5). | Sim. | Texto branco sobre #4B7BE5 dá 3,99:1 (abaixo do mínimo de 4,5:1 para texto de 13 px); sobre #3863CC dá 5,5:1. É a mesma escala; o azul da marca segue no logo, no foco, nos ícones e nos gráficos. | Botão em #4B7BE5 com rótulo em peso 600 e 14 px (passa como "texto grande" só no limite). Não recomendo. |
| **D8** | **Ficha do lead em cabeçalho fixo + painel de dados + abas** (Atividade, Conversa, Crédito, Documentos, Mensagens). | Sim. | A ficha é a tela mais usada e hoje exige quatro telas de rolagem. Abas já tinham sido aprovadas em maio e não foram feitas. O agrupamento proposto é ponto de partida para o agente de UX. | Fica o empilhamento atual com os componentes novos (seções em vez de cartões, campos vazios recolhidos, cabeçalho novo). Melhora a aparência, não a rolagem. |
| **D9** | **Campos vazios recolhidos** na ficha ("+ 6 campos vazios"). | Sim. | Hoje a maioria das linhas é "—"; some o que está preenchido. | Mostrar todos os campos, com os vazios em cinza claro "Não informado". Mais longo, mesma limpeza visual. |
| **D10** | **R$ sem centavos e em forma curta** nas listas, kanban e estatísticas ("R$ 500 mil"); valor inteiro na ficha ("R$ 500.000"); centavos só em comissão e parcela. | Sim. | Os valores do negócio são sempre redondos; ",00" só ocupa coluna. | Valor inteiro sem centavos em toda parte ("R$ 500.000"), inclusive listas. Colunas 20 px mais largas. |
| **D11** | **Gráfico "Receita realizada" sem dois eixos**: vira dois gráficos empilhados (liberado; comissão). | Sim. | Dois eixos Y no mesmo gráfico sugerem uma relação que depende só de como as escalas foram alinhadas. | Manter um gráfico, com a comissão como linha de rótulos acima das barras (número, não traço). |
| **D12** | **Texto base de 13 px** (hoje 14). | Sim, com a preferência "Espaçosa" em 14 px. | É o que permite 18 linhas na dobra sem apertar; é o padrão das ferramentas de referência. | Base em 14 px e linha de 40 px: 16 linhas na dobra em vez de 18; todo o resto do plano vale. |
| **D13** | **Telefone em formato nacional** na lista ("(00) 00000-0000" em vez de "+55 00 00000-0000"). | Sim. | Cabe em uma linha; o link do WhatsApp continua usando o número completo. | Manter "+55…", com coluna de 160 px. |

---

## 9. Para o agente de UX

Coisas que vi e que não são de composição visual. Não decidi nenhuma.

**Navegação**
1. "Leads" e "Kanban" são itens separados no menu, mas a tela já tem o alternador Lista/Kanban. No desenho, as duas visões compartilham título e barra.
2. Cinco destinos de análise (Meu desempenho, Relatórios, Atividades, Painel executivo, Consultores). O desenho de 6.7/6.8 funciona igual se virarem abas de uma página.
3. "Leads novos" e "Em negociação" são, na prática, recortes da lista de leads com ações próprias. Poderiam ser visões salvas ou abas de "Leads".
4. Configurações com 10 subpáginas: propus navegação interna em 3 grupos (6.10); os grupos e os nomes são seus.
5. Menu do usuário: tirei nome e cargo do cabeçalho. Levar o usuário para o rodapé da sidebar (padrão Linear) é uma alternativa.
6. Contadores na sidebar (Leads novos, Minha mesa) ajudariam, mas dependem de consulta nova.

**Ficha do lead**
7. Agrupamento das abas (6.3) e a aba padrão por perfil.
8. "Excluir" no primeiro nível do cabeçalho; "Último contato" com ícone de menu; "Mudar status" como botão separado do status. Propus status clicável + "Marcar contato" + menu "Mais".
9. Recolher eventos de sistema na timeline e agrupar por dia (o Attio faz o primeiro por padrão).
10. O formulário de "Bancos e propostas" fica sempre aberto dentro do cartão (print 08); propus abrir sob demanda.
11. "Parceiro que indicou" tem um botão "Salvar" próprio, diferente do padrão "Editar" das outras seções (print 07).
12. Texto técnico gravado na timeline: `api/leads/[id]/status/route.ts:131`, `api/leads/[id]/atribuicao/route.ts:95`, `lib/status/cascade.ts:114`, `lib/whatsapp/responder.ts:790, 834, 1303`, `api/public/agenda/[token]/route.ts:245`, `api/cron/cadencia-gc/route.ts:76`, `api/reunioes/[id]/desfecho/route.ts:107`, `api/internal/desqualificar-lead/route.ts:117`, e "Lead criado via webhook (pool_default)". O desenho resolve na exibição; corrigir na origem é melhor.
13. Mensagens internas sobre a Heloísa na timeline ("Bot cedeu a vez…") falam em "bot".

**Minha mesa**
14. São 7 blocos; propus fila à esquerda e trilho à direita. Ordem e quais blocos existem são seus.
15. A fila mistura atrasados, cadência e novos numa lista só; agrupar por motivo ("Atrasados", "Hoje") é possível no desenho.
16. Navegação por teclado na fila (↑↓, Enter para a ação principal, atalho para adiar), no espírito de Close/Superhuman — é comportamento novo.
17. A saudação ("Boa tarde, Nome…") e a frase de "energia" da cadência: mantive só a instrução, em texto normal.

**Listas e triagem**
18. Colunas configuráveis pelo usuário estão no §6.5.2 do CLAUDE.md e nunca foram feitas; o desenho reserva o botão "Colunas".
19. Triagem de leads novos mostrava leads com meses de idade (print 05): fila acumulada ou falta de filtro por data.
20. Quais 3 filtros ficam fixos na barra (propus Status, Consultor, Produto) e quais vão para "＋ Filtro".
21. Dois interruptores "Mostrar perdidos/desqualificados" e "Mostrar fechados": poderiam ser opções do próprio filtro de Status.
22. "Visualizações" (botão) × "visões salvas" (documentação): unificar o nome.

**Análise**
23. Consultores abre vazia pedindo uma escolha (print 16); Atividades abre em "hoje", normalmente vazia (print 15).
24. Painel executivo mostrava erro numa seção e pedia para recarregar a página (print 11); um "Tentar de novo" na própria seção resolveria.
25. Selos "Acesso completo" / "Visão de marketing" / "Admin" nos cabeçalhos de relatório: informam algo que o usuário não pode mudar.
26. Jargão: "rolling 90d", "MQL/SQL", "pool", "auto-perdido", "SLA", "esfriando" (este último é bom; os outros pedem revisão).

**Formulários e textos**
27. Novo lead: subtítulo sobre webhook; "CPF / CNPJ OPCIONAL" + dica repetida; renda com "0".
28. Parceiros: lista de candidatos em triagem acima da tabela geral (duas listas do mesmo objeto).
29. Datas com `type="date"` nativo: aceitável; um seletor de período próprio exigiria dependência nova.

**Preferências**
30. Três densidades: vale conferir se alguém usa "Compacta" e "Espaçosa"; duas talvez bastem.
31. Existe uma preferência "números compactos" em `aparencia-card.tsx`; com a regra de R$ de 4.7 (curto em listas, inteiro na ficha) ela pode sobrar.

---

## 10. O que foi verificado × suposto

### Verificado

- **Prints:** abri os 17 arquivos de `scratchpad/telas/`.
- **Código lido** (inteiro ou nos trechos citados): `docs/REDESIGN_PLAN.md` (inteiro), `src/app/globals.css` (inteiro), `src/app/layout.tsx`, `src/app/(app)/layout.tsx`, `ui/button.tsx`, `ui/badge.tsx`, `ui/card.tsx`, `ui/input.tsx`, `ui/tabs.tsx`, `ui/sonner.tsx`, trechos de `ui/dialog.tsx`, `ui/select.tsx`, `ui/command.tsx`; `shared/sidebar.tsx`, `shared/header.tsx`, `shared/empty-state.tsx`, `shared/credios-logo.tsx`, trechos de `shared/command-palette.tsx` e `command-palette-trigger.tsx`; `leads/status-badge.tsx`, `perfil-badge.tsx`, `lead-kanban-card.tsx`, `lead-list.tsx`, `lead-editable-card.tsx`, `lead-perfil-card.tsx`, trechos de `lead-kanban.tsx`, `lead-filters.tsx`, `lead-detail-header.tsx`, `lead-detail-sections.tsx`, `lead-timeline.tsx`; `leads/[id]/page.tsx` (estrutura do JSX); `minha-mesa/page.tsx`, `card-fazer-agora.tsx`, `mini-placar.tsx`, `filtro-produto.tsx`; `relatorios/kpi-card.tsx`, `saude-cards.tsx`, `charts/theme.ts`, trechos de `relatorios/page.tsx`; `negociacoes/negociacoes-board.tsx`; `parceiros/page.tsx` (trechos); `configuracoes/status-config-list.tsx` (inteiro); `lib/validators/status.ts`; `db/schema.ts:570-600`; `package.json`; `components.json`.
- **Contagens:** feitas com busca em `src` (todas as extensões): tamanhos arbitrários, famílias de fonte, tracking, cores cruas, superfícies, raios, variantes e tamanhos de botão, estados vazios, caixa alta, títulos `h1`.
- **Contrastes:** calculados por script (fórmula WCAG 2) para todos os pares das tabelas 4.2–4.5 e para os pares atuais citados em 1.2.
- **Paleta de gráficos:** rodei o validador (`validate_palette.js`) nas candidatas; as paletas categóricas clara (sobre `#FFFFFF`) e escura (sobre `#161F30` e `#0F1724`) de 4.12 passaram nos critérios eliminatórios (faixa de luminosidade, piso de croma, separação para daltonismo ≥ 8, piso de visão normal ≥ 15, contraste ≥ 3:1 na escura), **para pares vizinhos na ordem listada**. Na clara, três tons ficam abaixo de 3:1 e exigem rótulo ou tooltip — está dito em 4.12. Pares não vizinhos não foram conferidos.
- **Fontes:** os seis `.woff2` são variáveis (tabela `fvar` presente no diretório de tabelas de cada arquivo).
- **Dependências:** não há `motion`/`framer-motion`; não existem `ui/table.tsx`, `ui/tooltip.tsx`, `ui/popover.tsx`.
- **Referências web abertas com sucesso:** as 16 da seção 2 (URLs lá).

### Suposto ou não verificado

- **Faixa de peso do Inter local.** Sei que é variável; não consegui ler os limites do eixo (o arquivo é comprimido e não havia ferramenta de fonte na máquina). O tamanho (48 KB) é compatível com o Inter variável 100–900 do Google Fonts. Conferir em F1; se faltar o 600, trocar o arquivo.
- **Sobrescrita por escopo no Tailwind 4.** Assumo que `text-sm`, `font-display`, `rounded-xl` etc. leem `var(--text-sm)`, `var(--font-display)`, `var(--radius-xl)` em tempo de execução, de modo que redefinir a variável em `:root:has([data-app="crm"])` basta. É o comportamento documentado do `@theme` sem `inline`; para os raios (hoje em `@theme inline`) é preciso mover o bloco, como descrito. Não rodei build para confirmar.
- **`@base-ui/react` tem Popover e Tooltip.** Não abri o pacote (`node_modules` no iCloud); o projeto já usa Dialog, Menu, Select e Tabs do mesmo pacote.
- **Modo escuro atual.** Não há prints no escuro; os tokens escuros foram definidos por cálculo de contraste, não por inspeção visual.
- **Celular.** Não há prints; li só o que o layout declara.
- **Telas com dados que os prints não mostram:** Em negociação, Atividades e Consultores (vazias nos prints), KPIs do Painel executivo (com erro no print), ficha de parceiro, ficha de lead de condomínio, subpáginas de Configurações, Auditoria, Duplicidades. Os desenhos dessas partes vêm do código e do padrão das demais; validar com dados reais.
- **Os componentes de `relatorios/charts/*`** (exceto `theme.ts`): não li um a um; o que digo sobre curva suavizada, degradê e dois eixos vem do print 11.
- **Contagem de arquivos de tela afetados por fase:** listas montadas a partir da árvore de `src/components`; pode faltar algum arquivo pequeno.
- **Estimativas de hora:** ordem de grandeza para um engenheiro que conhece o repositório; F5 é a mais incerta.
- **Referências que não consegui abrir ou confirmar** (e por isso não usei como fonte):
  - Linear — documentação de status (`linear.app/docs/configuring-workflows` devolveu 404). A ideia do ícone de progresso por categoria é do produto, mas o texto oficial sobre os ícones eu não li; apoiei a decisão no padrão de status do Carbon e no Path do Salesforce, que abri.
  - Twenty — valores de fonte e de cinza do tema (só confirmei os nomes dos arquivos e as constantes de `ThemeCommon.ts`).
  - Stripe Apps — os valores das tabelas de cor e tipografia não vieram no conteúdo; confirmei a estrutura (tokens restritos, escala de espaçamento, lista de padrões). As 6 variantes do selo vieram do resumo de busca da página `docs.stripe.com/stripe-apps/components/badge`, não de uma leitura direta dela.
  - Mercury e Ramp — não achei texto primário do time de design; não entraram.
  - shadcn — o bloco `dashboard-01`: só a estrutura do arquivo de página; usei a documentação da tabela de dados.
  - Salesforce Path — onde ele fica na página de registro não está na página que abri.
  - Pipedrive, Front, Radix Themes, Notion: Pipedrive só o artigo citado; os demais não foram abertos.
- **Leitura do Linear 2026** (sidebar apagada, abas compactas, ícones menores): vem do texto do próprio Linear, mas resumido por ferramenta; os dois princípios citados entre aspas foram retornados literalmente.

