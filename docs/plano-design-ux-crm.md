# Plano de design e experiência do CRM

> **Situação (30/11/2026):** **implementado na branch `redesign/crm-visual`** (todas as fases E0–E11; as recomendações de todas as decisões foram aplicadas). Falta mergear, conferir com sessão real nos três perfis e olhar os portais. Notas de merge, o que foi verificado e o que não foi: [`plano-design-ux/NOTAS-DE-MERGE.md`](plano-design-ux/NOTAS-DE-MERGE.md). O texto abaixo é o plano original.
> **Como ler:** este documento traz o diagnóstico, as decisões que dependem de você e a ordem de implementação. O detalhe para quem for implementar (tokens, componentes, desenho de cada tela, lista de arquivos) está nos anexos em [`docs/plano-design-ux/`](plano-design-ux/). Se houver divergência, vale nesta ordem: este documento → [anexo 1](plano-design-ux/01-especificacao-final.md) → anexos [2](plano-design-ux/02-sistema-visual.md) e [3](plano-design-ux/03-auditoria-ux.md).
> **Quando aprovado, substitui** o `docs/REDESIGN_PLAN.md` de maio/2026.

## 1. Resumo

**O CRM não parece cru por falta de design. Parece cru porque tem camadas demais e composição de menos.** O redesign de maio definiu tokens, cinco fontes, vidro e uma cor por status, mas não desenhou nenhuma tela. Cada tela nova (Minha mesa, triagem, parceiros, os blocos da ficha) foi montada do zero, com o seu próprio jeito de fazer título, filtro, cartão de número e estado vazio.

**As funções certas existem; a ordem está errada.** O que o consultor faz dezenas de vezes por dia (falar com o lead, registrar o contato, mudar o status) está espalhado, e o que quase ninguém usa ocupa o primeiro nível do menu.

O plano tem três frentes:

1. **Linguagem visual nova, mais contida** ("extrato, não vitrine"): uma fonte, fundo branco com o marfim na moldura, cor só onde informa, seis componentes de página reutilizados em todas as telas.
2. **Estrutura nova:** menu de 14 para 6 itens (admin), ficha do lead com "Próximo passo" e abas, fila da Minha mesa em grupos, triagem em lote, filtros em uma linha. Quase nada perde capacidade; as telas se fundem.
3. **Correção de defeitos** que independem de gosto: a busca da lista esconde leads encerrados, links que não filtram, conversa que atribui à Heloísa o que o consultor registrou.

| | Hoje | Proposto |
|---|---|---|
| Leads visíveis na lista sem rolar (1440×900) | 4 | 17 |
| Cartões por coluna no kanban | 2 | 7 |
| Itens da fila na Minha mesa | 2 e meio | 10 |
| Itens de menu (admin / consultor / marketing) | 14 / 7 / 5 | 6 / 4 / 2 |
| Cliques do aviso até o primeiro contato, pela ficha | 6, com 2 rolagens | 3 |
| Cliques para limpar os 25 leads parados sem dono | 100 | 5 |
| Famílias de fonte | 5 | 1 |
| Cores próprias de status do funil | 9 | nenhuma (verde só em "Fechado") |

**Tamanho:** 12 fases, 185 a 241 horas de engenharia. As fases E0 a E5 (73 a 97 h) já mudam todas as telas, corrigem os defeitos e entregam lista e kanban densos. A ficha vem em seguida (37 a 48 h), depois a Minha mesa. O plano inteiro não pede migration nem dependência nova.

**Para começar preciso de:** (a) o trabalho em andamento commitado — há 29 arquivos modificados, entre eles a ficha do lead; (b) seis decisões suas, listadas em [8.1](#81-travam-o-começo). As correções de defeitos (fase E1) não dependem de nenhuma decisão.

---

## 2. Como este plano foi feito

1. **Telas reais.** Abri 17 telas em produção com o seu usuário e guardei as capturas (não versionadas: mostram dados de clientes). Isso gerou 3 registros de `relatorio_acessado` no audit log em 30/11; nenhum dado foi alterado.
2. **Uso real.** Levantei no banco, só com `SELECT`, o que cada função registrou em 30 e 90 dias ([anexo 4](plano-design-ux/04-numeros-de-uso.md)).
3. **Agente de design.** Auditou código e capturas, abriu 16 referências (Linear, Attio, HubSpot, Stripe, Vercel Geist, Radix, IBM Carbon, Salesforce, Close, Pipedrive, shadcn, Tremor, Twenty, Superhuman, Inter) e escreveu o sistema visual ([anexo 2](plano-design-ux/02-sistema-visual.md)).
4. **Agente de UX/UI.** Primeiro auditou fluxos, navegação e funções ([anexo 3](plano-design-ux/03-auditoria-ux.md)); depois trabalhou em cima do plano visual, resolveu 22 conflitos entre os dois e fechou a especificação de cada tela ([anexo 1](plano-design-ux/01-especificacao-final.md)).
5. **Conferência.** Verifiquei no código e no banco as afirmações de maior peso. O que confirmei e o que ficou sem confirmar está na [seção 13](#13-o-que-foi-verificado-e-o-que-não-foi).

---

## 3. Diagnóstico

### 3.1 Por que parece cru

| Sintoma | Medida no código | Efeito na tela |
|---|---|---|
| Não existe componente de página | 4 jeitos de fazer título em 30 páginas; 8 desenhos de cartão de número; 4 de barra de filtros; 3 de estado vazio | Cada tela parece de um produto diferente |
| Fontes demais | 5 famílias carregadas; 3 ou 4 aparecem na mesma tela | Nome em Space Grotesk, rótulo em Inter caixa alta, valor em Jakarta, dica em serifa itálica |
| Cor sem regra | 355 classes de cor fora dos tokens em 57 arquivos; 9 matizes de status; botões azul, dourado e verde | A cor de status vira a cor dominante de todas as telas; não há um "próximo passo" visível |
| Tamanhos soltos | 211 tamanhos de fonte arbitrários (`text-[10px]`, `text-[11px]`…) em 85 arquivos | Hierarquia tipográfica inexistente |
| Texto secundário não recua | Contraste de 9,96:1, contra 15,4:1 do texto principal | Tudo tem o mesmo peso |
| Densidade no lugar errado | Filtros da lista ocupam ~250 px sempre abertos; linha de tabela com 68 px | 4 leads na primeira dobra |
| Vidro | 14 usos de `backdrop-blur`; cabeçalho a 72% de opacidade | O conteúdo aparece por trás da busca ao rolar |
| Fundo marfim | — | Todo conteúdo precisa de um cartão branco para ter contraste: daí a pilha de cartões |

**Por que o redesign de maio não resolveu.** Ele acertou as referências e errou o alvo: gastou o esforço em tokens e materiais, e a parte certa (ficha em abas, título de página único, "nunca cor crua") não foi executada. Também havia contas erradas: o botão azul com texto branco tem contraste de 3,99:1, abaixo do mínimo de 4,5:1. E tudo que nasceu depois de maio foi construído sem sistema. Um plano novo que só trocasse tokens falharia igual; por isso este **remove** camadas e concentra o esforço em componentes de página e na recomposição de quatro telas.

Detalhe e evidências: [anexo 2, seção 1](plano-design-ux/02-sistema-visual.md).

### 3.2 Onde a experiência trava

| Problema | Evidência |
|---|---|
| A ficha é uma pilha de 13 a 18 cartões de mesmo peso | A mensagem pronta para o primeiro contato é o último cartão. Sino, e-mail e aviso por WhatsApp levam para a ficha — onde o primeiro contato custa 6 cliques; na Minha mesa custa 1 |
| O menu do admin tem 14 itens para 6 destinos | 4 itens são recortes da mesma lista de leads; 5 são análises que se sobrepõem |
| A fila "Fazer agora" é uma lista plana cortada em 30, sem aviso | Um "faça o 1º contato AGORA" de 72 dias e uma reunião de setembro ficam no topo |
| A triagem não tem lote | 26 leads sem dono em "novo", 25 há mais de 30 dias; atribuir ou encerrar custa 4 cliques por lead |
| Mudar status tem 6 implementações | Cada uma pede dados diferentes; o diálogo rápido da mesa usa uma lista fixa de status |
| Texto técnico chega à tela | `aguardando_resposta`, UUID de usuário e `pool_default` na timeline; rota de API no formulário de novo lead |
| A mesma coisa tem vários nomes | "pool", "Pool não-atribuído", "Leads novos" e "Sem consultor"; "Último contato", "Registrar" e "Marcar contato" |

Detalhe, com um código por problema (F-a1 … F-k3): [anexo 3, seção 2](plano-design-ux/03-auditoria-ux.md).

### 3.3 Defeitos que independem de gosto

Todos conferidos no código; os números vêm do banco.

| Defeito | Onde | Tamanho |
|---|---|---|
| A busca da **lista** (`/leads?q=`) herda o filtro que esconde perdidos, desqualificados e fechados | `lib/leads/list-leads.ts:126-138` | Procurar pelo nome de um lead encerrado (693 dos 817) devolve "nenhum lead". **Correção de 30/11:** a primeira versão deste plano dizia que o ⌘K também falhava; não falha, porque `/api/leads` tem consulta própria que não esconde encerrados |
| A busca compara texto cru | `lib/leads/list-leads.ts:165-181` | Telefone é gravado como `+55…` (814 leads): digitar com parênteses ou sem o 55 não encontra. CPF está só com dígitos em 614 leads e com pontuação em 49 |
| O botão de busca aparece para o marketing e não abre nada | `header.tsx:38-40` × `(app)/layout.tsx:74-79` | — |
| "Ver lista" dos cartões Esfriando / SLA atrasado / Aguardando minha ação não filtra | `relatorios/saude-cards.tsx:39-67`; os parâmetros não existem em `lib/validators/lead.ts` | O cartão diz 73; a lista abre com todos |
| "Conversa no WhatsApp" mostra registro manual do consultor como fala da Heloísa ou do cliente | `lead-whatsapp-conversa.tsx:52`; a consulta não separa por autor | 513 registros (425 + 88). A separação é simples: mensagem do robô tem autor vazio |
| A fila da mesa é cortada em 30 sem dizer "30 de N" | `lib/minha-mesa/queries.ts:226` | — |
| "Esfriando" tem três definições | 3 dias no texto, 5 na lista e nos relatórios, 7 na mesa | — |
| Renomear um status em Configurações não muda metade da interface | Nomes vêm ora da configuração, ora da lista fixa `STATUS_LEAD_LABEL` (13 arquivos) | — |
| A barra lateral rola junto com a página e some | `(app)/layout.tsx:47-48` | Faixa vazia de 240 px na ficha |
| O conteúdo vaza por trás do cabeçalho | `header.tsx:25` | — |

Fora do escopo deste plano, mas visto no caminho: o Painel executivo mostrou "KPIs executivos indisponível" em produção em 30/11. O plano dá à seção um botão "Tentar de novo"; a causa do erro precisa ser investigada à parte.

### 3.4 Uso real (30 e 90 dias)

| O quê | 30 d | 90 d | Leitura |
|---|---|---|---|
| Ações do consultor | 165 | 282 | 79% do uso humano: é para ele que a tela precisa ser rápida |
| Ações do admin | 42 | 116 | Atende a própria carteira e administra |
| Ações do marketing | 0 | 0 | Sem uso desde 31/08 |
| Mudar status | 114 | 188 | A ação mais frequente |
| Registrar contato | 49 | 88 | 896 na história |
| Editar dados do lead | 4 | 6 | Não justifica edição campo a campo |
| Acessos a Relatórios (reais) | 0 | 11 | |
| Acessos ao Painel executivo (reais) | 0 | 0 | Último em 13/07 |
| Visões salvas criadas | 0 | 0 | 1 desde junho |
| Tipos de interação `ligacao`, `email`, `anotacao` | 0 | 0 | Últimos usos em julho/agosto |
| Leads com parceiro que indicou | — | — | 20 de 817; hoje é um cartão em todo lead |

Setembro a novembro tiveram ~40 leads por mês, contra 120 a 180 de junho a agosto. Pouco uso recente, sozinho, prova pouco; pesaram mais as funções que nunca pegaram.

---

## 4. Direção: "extrato, não vitrine"

O CRM deve parecer um extrato bem composto sobre uma mesa de operação: papel branco, tinta grafite, uma fonte, números alinhados e cor só onde ela informa. Quem opera crédito de ticket alto decide olhando **quanto**, **em que pé** e **há quanto tempo**. Uma tela que deixa esses três dados alinhados e legíveis de relance passa a mesma confiança de um bom extrato bancário. Vidro, gradiente, itálico e cinco fontes leem como site; ordem lê como instrumento.

A marca Credios continua no logo, no azul (clicável, selecionado, foco) e no dourado, que deixa de ser cor de botão e passa a significar valor.

**Sete princípios** — cada um permite dizer "isto está errado" olhando uma tela:

1. **Página é papel; cartão é objeto.** Cartão só para o que se move, se repete ou flutua (item do kanban, item da fila, grupo de números, diálogo).
2. **Um botão principal por tela.** Ação destrutiva nunca no primeiro nível.
3. **Cor é informação.** Azul = clicável; verde = ganho; âmbar = atenção com prazo; vermelho = atrasado ou erro; dourado = Perfil A e operação concluída. Status do funil é neutro.
4. **Uma família, seis tamanhos.** Inter em 11, 12, 13, 14, 16 e 20.
5. **Número em primeiro lugar.** Algarismos alinhados, valor mais forte que o rótulo, R$ sem centavos onde eles são sempre zero.
6. **Densidade onde se trabalha.** Linha de 36 px, filtros em uma linha, nenhum controle permanente com mais de 48 px acima do conteúdo.
7. **Nada cru chega à tela.** Sem chave interna, UUID, rota de API ou jargão; um estado vazio por tela.

De onde veio cada ideia: [anexo 2, seção 2](plano-design-ux/02-sistema-visual.md).

---

## 5. Sistema visual (resumo)

Especificação completa, com modo escuro e a diferença em relação ao `globals.css` atual: [anexo 2, seções 4 e 5](plano-design-ux/02-sistema-visual.md).

**Como entra sem quebrar os portais.** O `globals.css` é compartilhado com o portal do parceiro, o portal do cliente, a agenda pública e o login. Os valores novos ficam num escopo — `:root:has([data-app="crm"])` — e o layout do CRM recebe `data-app="crm"`. Os portais continuam como estão até a fase própria.

| Tema | Hoje | Proposto |
|---|---|---|
| Fonte | Plus Jakarta, Space Grotesk, Inter, Fraunces, Outfit | Inter (já está no repositório) |
| Fundo de trabalho | Marfim `#F8F6F0`, conteúdo em cartões brancos | Branco; marfim na sidebar, nas colunas do kanban e no cabeçalho de tabela |
| Texto secundário | `#353D55` (9,96:1) | `#566073` (6,3:1) — passa a recuar de fato |
| Botão principal | `#4B7BE5`, texto branco a 3,99:1 | `#3863CC`, texto branco a 5,5:1; o azul da marca segue no logo, no foco e nos ícones |
| Dourado | Segundo botão ("Mudar status"), alertas, rótulos | Só Perfil A1/A2, "operação concluída" e a etiqueta "CRM" |
| Status do funil | 9 matizes em 3 lugares que não batem; status criado pelo admin fica cinza | Ícone de progresso + nome, derivado da ordem do status; verde só em "Fechado"; cinza nos encerrados |
| Texto base | 14 px | 13 px no desktop, 14 no celular e na densidade "Espaçosa" |
| Linha de tabela / controle | 68 px na prática / 32–40 px | 36 px / 32 px |
| Raio | 10 a 26 px | 4, 6, 8 e 12 px |
| Sombra | Em todo cartão | Só em menu, diálogo e cartão sendo arrastado |
| Vidro e gradiente | 4 materiais translúcidos; gradiente em KPI e na ficha | Nenhum |
| Movimento | Cascata de entrada, sino balançando, escala no hover | Só resposta a ação: 100 a 200 ms, sem cascata |
| R$ | `R$ 500.000,00` | `R$ 500 mil` em listas; `R$ 500.000` na ficha; centavos só em comissão e parcela |
| Estado vazio | Ilustração, caixa tracejada, serifa itálica; às vezes dois na mesma tela | Ícone pequeno, título, uma frase, uma ação |

**Seis componentes de página** substituem o que hoje cada tela improvisa: cabeçalho de página (com abas de seção), barra de ferramentas com filtros em chips, grupo de números, tabela, lista de rótulo e valor (com campos vazios recolhidos) e seção. Além deles: botão, selo, selo de status, cartão, campos, diálogo, abas, aviso, toast, tooltip, popover, valor em dinheiro e tema de gráficos.

**Doze componentes de comportamento** que o plano visual não cobria e a etapa de UX especificou ([anexo 1, seção 2.4](plano-design-ux/01-especificacao-final.md)): Próximo passo, grupo e linha da fila, atividade em três pesos, menu do WhatsApp com mensagens prontas, mudar status em um componente só, alvos de encerramento no kanban, "Desfazer", migalha que lembra de onde você veio, barra de ações e filtros no celular, lista de atalhos.

**Trava contra regressão.** Um script (`scripts/check-design.mjs`) conta os padrões proibidos — cor crua, tamanho arbitrário, serifa, desfoque. No começo só conta; na última fase passa a falhar o `lint`.

---

## 6. Estrutura nova

### 6.1 Menu por perfil

| Item | Admin | Gerente | Consultor | Marketing |
|---|---|---|---|---|
| Minha mesa | sim | sim | sim | — |
| Leads (com contador de "sem dono" para o admin) | sim | sim | sim | sim |
| Parceiros | sim | sim | sim | — |
| Meu desempenho | sim | sim | sim | — |
| Relatórios | sim | sim | — | sim |
| Configurações | sim | — | — | — |
| **Itens: hoje → proposto** | **14 → 6** | **9 → 5** | **7 → 4** | **5 → 2** |

### 6.2 O que cada item passa a conter

| Área | Seções (abas no topo da página) | Endereços |
|---|---|---|
| Leads | Pipeline (lista ou kanban) · Sem dono · Em negociação · Duplicidades (só quando há) | `/leads`, `/leads/kanban`, `/admin/leads-novos`, `/negociacoes`, `/duplicidades` |
| Relatórios | Operação · Executivo · Atividades · Google Ads | `/relatorios`, `/admin/painel-executivo`, `/atividades`, `/relatorios/google-ads` |
| Configurações | Equipe (Usuários, Auditoria) · Funil (Status, Roteamento, Cadências, Mensagens) · Simulações (Proposta CGI, Condomínio) · Integrações (Origens, Google Ads, WhatsApp) | `/configuracoes/*`, `/audit` |
| Parceiros | Lista; "Comissões" como botão (admin) | `/parceiros`, `/parceiros/comissoes` |

**Nenhum endereço muda.** Links salvos, e-mails já enviados e o botão do aviso por WhatsApp continuam funcionando. Muda o menu e aparece a barra de seções. A tela de Leads lembra a última visão de cada pessoa (lista ou kanban). "Meu perfil" fica no menu do avatar, onde já está.

### 6.3 O que sai, funde ou muda de lugar

Nada aqui remove capacidade, salvo onde indicado.

| Item | O que acontece | Evidência |
|---|---|---|
| Kanban (item de menu) | Sai do menu; o alternador Lista/Kanban já existe na tela | Mesmos dados e filtros |
| Leads novos | Vira a seção "Sem dono" de Leads, com tabela e lote | 25 de 26 parados há mais de 30 dias; 4 cliques por lead |
| Em negociação | Vira seção de Leads; admin abre em "todos" | 5 leads; 3 movimentos em bancos em 30 dias |
| Duplicidades | Seção de Leads quando há pendência, mais aviso na ficha | 1 aberta; hoje só se chega por uma faixa na mesa |
| Painel executivo, Atividades | Viram abas de Relatórios; Atividades abre em 7 dias | Executivo: 0 acessos reais em 90 dias; Atividades abre em "hoje", quase sempre vazia |
| Auditoria Google Ads | Ganha entrada (aba de Relatórios) | Hoje não tem nenhum link na interface |
| Consultores | Funde em Meu desempenho ("ver de"); o endereço redireciona | Abre vazia; repete os mesmos números e aponta para lá |
| Auditoria | Entra em Configurações | Só admin |
| Meu desempenho, para o marketing | Sai do menu dela | 1 acesso na história; ela não tem carteira |
| Blocos "Novos pra mim" e "Carteira em risco" da mesa | Fundem na fila e num link para a lista | O primeiro repete a fila; o segundo é uma lista sem ação |
| Visões salvas | Saem da barra; os filtros fixos e os atalhos do filtro Status cobrem. **Remove capacidade** (a tabela fica guardada 30 dias) | 1 registro desde junho |
| Tipos de interação | De 9 para 4 no seletor (WhatsApp, Ligação, Reunião, Outro); o histórico fica | 4 nunca usados; 2 parados desde julho/agosto |
| Cartões da ficha (playbook, perfil, parceiro, proposta, dados) | Fundem em cabeçalho, "Próximo passo", painel e menu "Mais" | Ver 7.1 |
| Botão "Exportar PDF" do Painel executivo | Removido | Está desativado, com "Em breve" |
| Ilustrações de estado vazio | Removidas | — |

Inventário completo, com tamanho de código por tela: [anexo 3, seção 4](plano-design-ux/03-auditoria-ux.md).

### 6.4 Um nome por coisa

| Coisa | Hoje | Passa a ser |
|---|---|---|
| Lead sem consultor | "pool", "Pool não-atribuído", "Sem consultor", "Leads novos" | **Sem dono** |
| Dar dono a um lead | "Qualificar", "Atribuir", "Reatribuir" | **Atribuir** (sem dono) · **Trocar consultor** (com dono) |
| Registrar que falou com o cliente | "Último contato", "Registrar", "Marcar contato" | **Registrar contato** |
| Mensagens-modelo | "Templates", "Playbook de mensagens" | **Mensagens prontas** |
| Lead parado | "esfriando" (3, 5 e 7 dias), "Carteira em risco" | **Sem contato há N dias**, com um N só |
| Valor pedido | "Valor buscado", "Valor crédito", "Crédito (R$)" | **Valor buscado** |

A timeline passa a mostrar "Status: Novo → Aguardando resposta" e "Atribuído a Rodrigo (estava sem dono)". A correção é na exibição: os textos gravados no banco não mudam, porque há regra que os compara (`lib/leads/contato-consultor.ts:23`). Lista completa de textos: [anexo 3, seção 6](plano-design-ux/03-auditoria-ux.md).

---

## 7. Telas

Desenho final de cada tela, com medidas, variação por perfil e arquivos: [anexo 1, seção 3](plano-design-ux/01-especificacao-final.md). Abaixo, as quatro onde se passa o dia e o resumo das demais.

### 7.1 Ficha do lead

**Hoje:** cartão de topo com 6 botões de mesmo peso ("Excluir" entre eles); 13 a 18 cartões empilhados em 60% da largura, a maioria das linhas com "—"; a timeline à direita acaba cedo e deixa a coluna vazia por quatro telas de rolagem.

**Proposto:**

```
┌ fixo ────────────────────────────────────────────────────────────────────────────────────────────┐
│ Minha mesa /  Nome do lead  [Perfil A1]  [◔ Aguardando resposta ▾]  [WhatsApp ▾] [Registrar contato] [⋯] │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ Valor buscado   Valor do imóvel   LTV    Renda mensal   Consultor       Último contato           │
│ R$ 000.000      R$ 0.000.000      00%    R$ 00.000      (AB) Nome ▾     há 3 dias                │
├ Próximo passo ───────────────────────────────────────────────────────────────────────────────────┤
│ ● Primeiro contato · vence em 12 min   Heloísa conduzindo   [Abrir WhatsApp e registrar] [Assumi] │
├──────────── 344 ────────────┬─────────────────────────── 792 ────────────────────────────────────┤
│ Situação                    │ Atividade 6   Conversa 4   Crédito   Documentos 2/6                 │
│ Atendimento   Heloísa       │ ┌ O que aconteceu? (opcional) ─────────────────────────────────┐   │
│ Score         000 · Bom  →  │ │ [WhatsApp ▾]         [Salvar anotação] [Registrar contato]    │   │
│ Documentos    2 de 6     →  │ └───────────────────────────────────────────────────────────────┘   │
│ ─────────────────────────── │ HOJE                                                                │
│ Contato                  ✎  │ ◉ Ligação · atendida                 Nome · há 2 h                  │
│ WhatsApp  (00) 00000-0000   │ · Status: Novo → Aguardando resposta · Nome · há 3 dias             │
│ ─────────────────────────── │ ◉ Conversa com a Heloísa · 4 mensagens · ver                        │
│ Imóvel e crédito         ✎  │ ▸ 3 atualizações do sistema                                         │
│ + saldo devedor, tipo…      │                                                                     │
```

- **Cabeçalho fixo** com nome, perfil, status clicável (é assim que se muda o status) e três ações: WhatsApp (abre o menu de mensagens prontas), Registrar contato (um clique) e "Mais" (proposta, simulação do fundo, link do portal, trocar consultor, excluir).
- **Próximo passo:** um bloco só, a mesma lógica do cartão da Minha mesa aplicada a um lead: reunião sem desfecho → primeiro contato → passo de cadência do dia → documentos novos → reunião marcada → encerrado. Diz também quem está atendendo (Heloísa ou consultor). É o único botão azul cheio da tela.
- **Painel de dados à esquerda**, sempre à vista: "Situação" (score, documentos, bancos, reunião — cada linha leva à aba) e as seções de dados, com campos vazios recolhidos pelo nome ("+ CPF, estado civil"). Edição por seção, como hoje.
- **Abas à direita:** Atividade (padrão) · Conversa · Crédito (score, cadastro PF, pré-análise, bancos) · Documentos. A conversa mostra só a Heloísa e o cliente; registro manual vai para a Atividade com o nome do consultor.
- **Por perfil:** as mesmas condições de hoje; cada bloco muda de lugar junto com a sua regra. Marketing vê só a aba Crédito (score e cadastro PF) e o painel em leitura.
- **Condomínio:** destaques próprios (unidades, arrecadação, inadimplência); sem Conversa e sem Documentos.

### 7.2 Minha mesa

**Hoje:** saudação, quatro cartões de número, três blocos antes da fila; cada item com ~170 px, barra lateral em uma de sete cores, frase em serifa itálica e botão verde.

**Proposto:**

```
Minha mesa                                              [Todos|CGI|Condomínio] [Ver de: Nome ▾]
┌ Agora ● 3   │ Hoje 7     │ Decidir 12   │ Contatos hoje 8 ┐
├──────────────────────── 816 ────────────────────────────┬──────────── 320 ───────────┤
│ Agora  3                                                 │ Reuniões                  2 │
│ ┌──────────────────────────────────────────────────────┐ │ hoje 14:00  Nome   [Meet]   │
│ │ Nome [A1]  R$ 000 mil · Cidade, UF          ○ Novo    │ │ qui 16:30   Nome            │
│ │ ● 1º contato atrasado há 40 min  [Abrir WhatsApp…] ▾  │ │ ─────────────────────────── │
│ ├──────────────────────────────────────────────────────┤ │ Pendências                  │
│ │ Nome       R$ 0 mi · Cidade, UF   ◕ Reunião agendada  │ │ Sem dono              26 →  │
│ │ ● Reunião de ontem sem desfecho [Realizada] [Não…] ▾  │ │ Duplicidades           1 →  │
│ └──────────────────────────────────────────────────────┘ │ ─────────────────────────── │
│ Hoje  5 de 7                                 [ver todos] │ Sem contato há 7+ dias   →  │
│ Decidir  5 de 12                             [ver todos] │                             │
```

- **Três grupos:** *Agora* (lead novo sem primeiro contato, reunião de hoje ou sem desfecho, documentos novos), *Hoje* (passo de cadência, negociação parada), *Decidir* (fim de cadência, faxina e o que envelheceu).
- **Envelhecimento:** primeiro contato atrasado há mais de 2 dias úteis e reunião sem desfecho há mais de 7 dias saem de "Agora" e vão para "Decidir". Depois de dois meses, "faça agora" virou "ainda vale?".
- **Linha de 60 px** com uma ação principal; clicar abre o contexto, a prévia da mensagem e as ações secundárias. O título do grupo mostra a contagem real ("5 de 12").
- **Trilho à direita** com reuniões e, para o admin, as pendências em uma linha cada.

### 7.3 Lista e kanban

```
Leads  000                                                                    [+ Novo lead]
Pipeline ── Sem dono 26 ── Em negociação 5 ── Duplicidades 1
[Lista|Kanban] [Buscar nome, CPF, telefone…] [Status: Ativos ▾] [Consultor ▾] [Produto ▾] [＋ Filtro]
☐  NOME              PERFIL  STATUS                    VALOR  WHATSAPP         CONSULTOR  ORIGEM  ÚLT. CONTATO  CRIADO
☐  Nome do lead      A1      ◔ Aguardando resposta  R$ 000 mil (00) 00000-0000  (AB) Nome  Origem  há 3 dias     há 3 d
☐  Nome [Condomínio]         ◑ Conversa inicial      R$ 0,0 mi (00) 00000-0000  Sem dono   Origem  ● há 12 dias  há 6 d
```

- **Filtros em uma linha:** três fixos por perfil e "＋ Filtro" para o resto. Os interruptores "mostrar perdidos / fechados" entram no filtro Status. Filtro ativo vira etiqueta removível.
- **Tabela:** linha de 36 px, uma linha por célula, linha inteira clicável, ordenar pelo cabeçalho, total no topo. Atraso muda só a célula "Último contato" (ponto vermelho) — saem os três triângulos.
- **Buscar** procura em todos os status e avisa disso.
- **Kanban:** mesmo cabeçalho e mesma barra. Só etapas em andamento viram coluna; Fechar, Perder e Desqualificar aparecem como alvos enquanto se arrasta; coluna vazia encolhe. A página deixa de rolar: só as colunas rolam. Cabeçalho de coluna neutro; cartão de três linhas com um único sinal de atraso.

### 7.4 Demais telas

| Tela | O que muda |
|---|---|
| **Sem dono** (triagem) | Tabela no lugar dos cartões, com Perfil, LTV, renda e o estado da conversa da Heloísa. "Atribuir ▾" lista os consultores (um clique). Seleção e lote. Recorte "Recentes / Parados há 30+ dias" |
| **Novo lead** | Formulário de 760 px. Essencial primeiro (nome, WhatsApp, valor buscado, valor do imóvel); o resto recolhido em "Mais dados". "Quem atende" com "Eu" como padrão, como pede o §6.3 do `CLAUDE.md`. Sem a frase do webhook |
| **Parceiros** | Uma tabela só; os candidatos em triagem viram um filtro com contador, no lugar do bloco amarelo. Busca por nome. Ficha do parceiro com a mesma anatomia da ficha do lead |
| **Relatórios** | Quatro abas. Filtros em uma linha, sem cartão. Um grupo de números. Gráficos em duas colunas, com um eixo cada, linha reta entre os pontos e cor fixa por canal. Erro de seção em uma linha com "Tentar de novo" |
| **Meu desempenho** | "Ver lista" passa a filtrar. Cartões vermelhos e verdes inteiros viram números com um ponto de cor |
| **Configurações** | Navegação interna à esquerda em 4 grupos, igual em todas as subpáginas; sem página-índice. Textos sem jargão |
| **Moldura** | Sidebar fixa e opaca; cabeçalho de 48 px opaco; busca à esquerda; avatar no lugar de nome e cargo; toasts embaixo à direita |
| **Busca rápida** | Mostra o status ao lado do lead; aceita telefone e CPF com ou sem máscara; aberta e vazia mostra "Ir para" e "Ações"; funciona para o marketing (hoje o botão aparece e não abre) |
| **Celular** | Ficha com barra fixa de ações (WhatsApp · Ligar · Contato · Status) e Atividade como primeira aba; lista em cartões com filtros numa folha; navegação inferior Mesa · Leads · Buscar · Parceiros · Menu. Kanban, lote, relatórios e configurações ficam para o desktop |

---

## 8. Decisões que dependem de você

São 41, numeradas como no [anexo 1, seção 5](plano-design-ux/01-especificacao-final.md), onde cada uma tem a alternativa conservadora. Estão agrupadas pelo tipo de decisão. Em todas a recomendação é "sim", salvo indicação.

### 8.1 Travam o começo

| # | Decisão | Se disser não |
|---|---|---|
| 1 | Uma fonte no CRM (Inter). As outras continuam no site e, por ora, nos portais | Jakarta no texto e Inter nos números |
| 2 | Fundo de trabalho branco; marfim na moldura | Marfim de fundo, conteúdo direto sobre ele, sem cartões brancos |
| 3 | Sem vidro nem desfoque | Desfoque só atrás dos diálogos; cabeçalho e sidebar ficam opacos de qualquer forma |
| 4 | Botão principal em `#3863CC` | Azul da marca com texto maior e mais pesado (não recomendo: contraste no limite) |
| 5 | Texto base de 13 px no desktop, 14 no celular. Reavaliar com o Rodrigo depois de uma semana | Base de 14 px: 15 linhas na dobra em vez de 17 |
| 13 | Menu de 6 itens (admin), 5 (gerente), 4 (consultor), 2 (marketing) | Só tirar Kanban e Meu perfil do menu |

As decisões 1 a 5 são difíceis de tomar lendo. Por isso proponho um **protótipo antes da fase E2**: uma página com Lista, Ficha e Minha mesa na linguagem nova e dados fictícios, para você decidir olhando (3 a 5 horas; ver [9.2](#92-fases)).

### 8.2 Revertem decisões suas anteriores

| # | Decisão | Decisão anterior |
|---|---|---|
| 1, 2, 3 | Fonte única, fundo branco, sem vidro | Redesign de maio: 5 fontes, fundo marfim, 4 materiais de vidro |
| 6 | Dourado só como valor (Perfil A, operação concluída, "CRM") | Maio: dourado como botão de destaque |
| 7 | Status do funil sem cor própria. Reavaliar em duas semanas; plano B: 4 matizes só no ícone | Maio: uma cor por status |
| 8 | Estado vazio sem ilustração nem itálico | Maio: 6 ilustrações e serifa itálica |
| 9 | Etiqueta de perfil curta nas listas e no kanban ("A1" em dourado, sem estrela); forma longa na ficha | 29/11: você pediu a etiqueta mais clara. A aposta é que, sem outras cores na linha, o dourado destaca mais do que hoje. Se preferir, fica "Perfil A1" com estrela em todo lugar |
| 14 | Página Consultores funde em Meu desempenho | 28/10: "fica como está" |
| 15 | Painel executivo e Atividades viram abas de Relatórios (nenhum é removido) | 28/10: "ficam como estão" |
| 21 | Seletor de tipo de contato com 4 opções em vez de 9 | 28/10: "ficam como estão" |
| 23 | **Não** fazer edição campo a campo na ficha; manter edição por seção | Maio: edição no próprio campo aprovada. Foram 6 edições em 90 dias |
| 28 | Visões salvas saem da barra | 28/10: "ficam como estão" |

### 8.3 Mudam comportamento ou regra de negócio

| # | Decisão | Por que é sua |
|---|---|---|
| 16 | "Leads novos" vira "Sem dono", com lote — e o destino dos 25 leads parados há mais de 30 dias | Sugestão: conferir e encerrar em lote como "Perdido — sem resposta" |
| 20 | Na ficha, a mensagem pronta abre o WhatsApp **e registra o contato**, como a mesa já faz | Contato registrado tira a Heloísa do atendimento (§16). O botão diz "Abrir WhatsApp e registrar contato"; "Só copiar" fica ao lado |
| 22 | "Assumi o atendimento" para todo lead CGI em que a Heloísa conduz, não só Perfil A | A rota já aceita; hoje o botão só existe no cartão do Perfil A |
| 26 | Envelhecimento da fila (7.2) | Muda o que aparece como urgente |
| 31 | "Desfazer" por 5 segundos nas ações de um toque que encerram lead ou registram contato | Função nova. Um toque encerra o lead e ele some de todas as telas |
| 34 | Registrar de onde veio cada ação (mesa, ficha, kanban, lote) e o acesso às páginas de análise — nunca a visualização de lead | Função nova. Sem isso a próxima rodada de cortes volta a ser palpite |
| 36 | Condomínio: não mostrar "Bancos e propostas" nem exigir banco ao mover para "Em negociação"; "Financiador" sem sugerir nomes de banco | Condomínio é crédito próprio (§14); hoje a tela sugere "Itaú, Santander" |
| 37 | Juntar os motivos de perda "Sem retorno após várias tentativas" e "Sem resposta" | Muda a leitura dos relatórios de perda |
| 38 | "Esfriando" = 5 dias sem contato em todo lugar (hoje 3, 5 e 7) | O §6.8 do `CLAUDE.md` diz 3 |
| 39 | Gerente tria leads sem dono, quando houver gerente | O §5 dá a ele a atribuição; a tela hoje é só do admin |

### 8.4 Forma e organização — aprovo em bloco, salvo objeção sua

| # | Decisão |
|---|---|
| 10 | R$ curto nas listas, inteiro na ficha, centavos só em comissão e parcela |
| 11 | Telefone em formato nacional na lista; copiar e abrir usam o número completo |
| 12 | "Receita realizada" em dois gráficos, em vez de dois eixos no mesmo |
| 17 | Configurações sem página-índice, abrindo em Usuários |
| 18 | Estrutura da ficha (7.1) |
| 19 | Campos vazios recolhidos, com o nome dos campos |
| 24, 25, 27 | Fila em grupos; sem os blocos "Novos pra mim" e "Carteira em risco"; faxina dentro de "Decidir" |
| 29 | Interruptores de encerrados dentro do filtro Status |
| 30 | **Não** construir colunas configuráveis por usuário agora (§6.5.2) |
| 32, 33 | "Recentes" na busca rápida (guardados só no navegador); busca de parceiros |
| 35 | Remover a preferência "números compactos" do perfil, que sobra com a decisão 10 |
| 40 | Remover o botão desativado "Exportar PDF" |
| 41 | Aviso de possível duplicidade de CPF na ficha dos leads envolvidos |

---

## 9. Plano de implementação

### 9.1 Antes de começar

1. **Commitar o trabalho pendente.** Há 29 arquivos modificados no `git status`, entre eles `leads/[id]/page.tsx`, `lead-detail-sections.tsx`, `lead-pre-analise-card.tsx` e `cadencia-actions.tsx` — os mesmos que as fases E1, E6 e E7 vão mexer.
2. **Duas provas rápidas, antes da fase E2:**
   - Se o Tailwind 4 aceita redefinir `--text-sm`, `--font-*` e `--radius-*` pelo escopo `:root:has([data-app="crm"])`. Testar com um token; os raios precisam sair de `@theme inline`. Se não funcionar, a alternativa é um layout raiz por grupo de rotas.
   - Se o arquivo `Inter-latin.woff2` do repositório cobre o peso 600 (hoje é declarado como 400–500). Se não cobrir, trocar pelo Inter variável oficial, de licença aberta.
3. **Regras de trabalho:** um PR por fase (a ficha em dois); cada fase validada nos perfis admin, consultor e marketing, no claro e no escuro; `tests/permissions.test.ts`, `tests/mascaramento.test.ts` e `tests/cadencia.test.ts` passando; avisar o Rodrigo antes das fases que mudam o dia dele (E3, E6, E7).

### 9.2 Fases

As horas são estimativa de engenharia e servem para comparar o tamanho das fases; a mais incerta é a E6.

| Fase | Entrega | Horas | Depende de |
|---|---|---|---|
| **E0** | Preparação: `data-app="crm"`, capturas de referência (CRM e portais), script de verificação só contando | 3–4 | commit do pendente |
| **E1** | Correções de comportamento (seção 3.3) | 10–13 | nenhuma decisão |
| **P** | Protótipo para aprovar a direção visual (opcional, recomendado) | 3–5 | — |
| **E2** | Tokens e fonte: todas as telas mudam de uma vez | 6–8 | decisões 1 a 5 |
| **E3** | Moldura e navegação: sidebar fixa, cabeçalho, menu novo, barra de seções | 12–16 | decisões 13 e 15 |
| **E4** | Componentes: os de página, os átomos refeitos e os de comportamento | 26–34 | decisões 6 a 10 e 37 |
| **E5** | Lista e kanban | 16–22 | decisões 11, 28, 29, 30 |
| **E6** | Ficha do lead (dois PRs) | 37–48 | decisões 18 a 23, 36, 41 |
| **E7** | Minha mesa, Sem dono, Em negociação | 25–31 | decisões 16, 24 a 27, 31 |
| **E8** | Análises e gráficos | 16–20 | decisões 12, 14, 38, 40 |
| **E9** | Parceiros, Configurações, Novo lead e telas menores | 19–25 | decisões 17, 33 |
| **E10** | Celular e atalhos | 9–12 | decisão 32 |
| **E11** | Limpeza: troca em massa das classes antigas, remoção do que saiu, script passa a falhar o `lint` | 6–8 | E5 a E10 |
| | **Total (sem o protótipo)** | **185–241** | |

Depois de E4, as fases E5 a E9 podem andar em qualquer ordem. Lista de arquivos de cada fase: [anexo 1, seção 4](plano-design-ux/01-especificacao-final.md).

### 9.3 O que entra em cada fase e como saber que ficou pronta

**E0 — Preparação.** Marca o layout do CRM, guarda capturas de referência das telas e dos portais e cria `scripts/check-design.mjs`.
*Pronta quando:* a contagem do script bate com a da seção 3.1.

**E1 — Correções de comportamento.** (1) Busca da lista em todos os status quando há texto; busca rápida com telefone e CPF comparados sem pontuação e funcionando para o marketing. (2) Filtros que os links "Ver lista" usam. (3) Conversa do WhatsApp só com a Heloísa e o cliente (autor vazio). (4) Função que traduz os eventos da timeline na exibição, com teste. (5) Trocar consultor sem "sem dono" pré-selecionado; rótulo de "quem atende" no novo lead; campo "Financiador" sem nomes de banco. (6) Atividades abrindo em 7 dias. (7) Nomes da seção 6.4 num arquivo de constantes.
*Arquivos:* `shared/command-palette.tsx`, `(app)/layout.tsx`, `lib/leads/list-leads.ts`, `lib/validators/lead.ts`, `api/leads/route.ts`, `relatorios/saude-cards.tsx`, `leads/[id]/page.tsx`, `lead-whatsapp-conversa.tsx`, `lead-timeline.tsx`, novo `lib/leads/timeline-texto.ts`, `lead-detail-header.tsx`, `lead-create-form.tsx`, `lead-status-dialogs.tsx`, `lib/atividades/filters.ts`, `tests/atividades.test.ts`.
*Pronta quando:* um lead perdido é encontrado pelo nome e pelo telefone com máscara; o total de "Ver lista" é o do cartão; um registro manual de WhatsApp não aparece como fala da Heloísa; nenhuma linha da timeline tem sublinhado ou identificador.
*Cuidado:* não alterar os textos gravados no banco.

**P — Protótipo.** Página estática, fora do app, com Lista, Ficha e Minha mesa na linguagem nova e dados fictícios, no claro e no escuro. Serve para decidir as questões 1 a 9 olhando, antes de tocar no `globals.css`.

**E2 — Tokens e fonte.** Bloco de tokens do CRM no escopo; Inter como família única; texto de 13 px; raios e sombras; vidro e gradiente neutralizados por CSS; toasts embaixo à direita.
*Pronta quando:* qualquer tela do CRM mostra uma família só; diálogo, menu e toast usam os tokens novos; nada aparece por trás do cabeçalho; login e portais estão idênticos às capturas de referência; o texto secundário está visivelmente mais claro que o principal.

**E3 — Moldura e navegação.** Sidebar fixa e opaca, cabeçalho de 48 px, larguras por tipo de página (lista ocupa tudo; ficha até 1360; formulário 760), menu por perfil, barra de seções em Leads, Relatórios e Configurações, contadores numa consulta só, navegação inferior do celular, última visão de Leads lembrada.
*Pronta quando:* o menu de cada perfil bate com 6.1; todos os endereços antigos abrem; a sidebar fica parada ao rolar a ficha.
*Risco:* hábito do Rodrigo (Kanban e Em negociação saem do menu). Avisar antes.

**E4 — Componentes.** Os seis de página; botão, selo, cartão, campos, abas, diálogo, toast, aviso, tooltip, popover e tabela; selo de status por ícone de progresso (`lib/status/visual.ts`); etiqueta de perfil; valor em dinheiro; e os de comportamento usados em mais de uma tela (mudar status, grupo e linha da fila, Próximo passo, menu do WhatsApp, migalha, Desfazer). Os nomes antigos de variante ficam como apelidos até a E11, para as telas compilarem sem alteração.
*Pronta quando:* mudar status pela ficha, pelo kanban, pela mesa e em lote pede os mesmos dados; renomear um status em Configurações muda o nome em todas as telas; um status criado na hora aparece com ícone de progresso, não cinza.

**E5 — Lista e kanban.** Seção 7.3.
*Pronta quando:* 17 linhas na lista e 7 cartões por coluna em 1440×900; nenhuma célula em duas linhas e nenhum nome de status truncado ("Aguardando documentação" é o mais longo); filtros viram etiquetas e sobrevivem a recarregar; arrastar para "Fechar" abre o diálogo; o consultor não vê a coluna Consultor.

**E6 — Ficha do lead.** Seção 7.1, em dois PRs: (a) cabeçalho, Próximo passo, painel com "Situação" e aba Atividade, com os demais blocos provisoriamente numa aba "Mais"; (b) abas Conversa, Crédito e Documentos, menu do WhatsApp, proposta em diálogo, condomínio e marketing.
*Pronta quando:* testada com um lead CGI completo, um recém-criado e um de condomínio, nos três perfis; o primeiro contato a partir do sino sai em 3 cliques; excluir só no menu "Mais", só para o admin; marketing não vê Atividade, Conversa, Documentos, bancos nem proposta.
*Risco:* maior superfície do projeto (cerca de 25 arquivos). Mover cada bloco **com** a sua condição de perfil. Fazer atrás de uma chave e trocar de uma vez.

**E7 — Minha mesa, Sem dono, Em negociação.** Seções 7.2 e 7.4.
*Pronta quando:* a contagem de cada grupo bate com as linhas; o item de 72 dias aparece em "Decidir"; o modo supervisão não tem botões; os leads parados se limpam em 5 cliques.
*Risco:* é a home do consultor. Entregar pelo menos uma semana depois da ficha nova, para não mudar tudo no mesmo dia. Em negociação precisa ser validada com 3 a 5 negociações reais: a captura que temos está vazia.

**E8 — Análises.** Abas, filtros em linha, grupo de números, tema dos gráficos, fusão de Consultores, definição única de "sem contato há N dias".
*Pronta quando:* nenhum gráfico tem dois eixos; o mesmo canal tem a mesma cor em todos; o perfil marketing continua sem comissão e sem desempenho por consultor.

**E9 — Parceiros, Configurações, Novo lead, telas menores.**
*Pronta quando:* um lead é criado só com os 4 campos essenciais; a navegação interna aparece nas 10 subpáginas e na Auditoria; Parceiros tem uma tabela só.

**E10 — Celular e atalhos.** Barra fixa da ficha, filtros em folha, navegação inferior; atalhos (`/`, `n`, `c`, `s`, `w`, `?`) e busca rápida com "Ir para" e "Ações".
*Pronta quando:* em 390 px registra-se contato na ficha sem rolar; nenhum atalho dispara dentro de campo de texto.

**E11 — Limpeza.** Troca em massa das classes antigas; remoção dos componentes, tokens e apelidos que saíram; o script passa a falhar o `lint`.
*Pronta quando:* o script dá zero; as telas foram vistas em claro e escuro, nas três densidades; lista, kanban e ficha são navegáveis só por teclado.

### 9.4 Entregas

| Entrega | Fases | Horas | O que você vê |
|---|---|---|---|
| **Já** | E1 | 10–13 | A busca acha qualquer lead; "Ver lista" filtra; a conversa mostra quem falou; a timeline sem texto técnico |
| **1ª** | E0, E2 a E5 | 63–84 | Todas as telas com a linguagem nova, menu de 6 itens, lista e kanban densos |
| **2ª** | E6 | 37–48 | A ficha nova — o maior ganho para o consultor |
| **3ª** | E7 | 25–31 | Minha mesa em grupos e triagem em lote |
| **Depois** | E8 a E11 | 50–65 | Análises, parceiros, configurações, celular, atalhos e limpeza |
| **Fase posterior, sem estimativa** | — | — | Portal do parceiro, portal do cliente, agenda pública e login na mesma linguagem, com decisão própria de fonte e fundo |

---

## 10. Como saber se melhorou

Nada aqui depende de registrar visualização de lead.

| Medida | Hoje | Meta | De onde sai |
|---|---|---|---|
| Leads sem dono há mais de 7 dias | 25 com mais de 30 dias | 0 | `leads` |
| Item mais antigo no grupo "Agora" | 72 dias | menos de 2 dias úteis | consulta da mesa |
| Reuniões passadas sem desfecho há mais de 24 h | ao menos 1, de setembro | 0 | `reunioes` |
| Contatos registrados por mês | 49 | subir com o mesmo volume de leads | `interacoes` |
| Cliques do aviso até o primeiro contato | 6 e duas rolagens | 3 | contagem manual |
| Busca da lista achando lead encerrado pelo nome | não acha | acha | teste manual |
| De onde vem cada mudança de status e cada contato | não medido | saber | decisão 34 |

E uma medida que nenhum número substitui: 20 minutos ao lado do Rodrigo, antes e depois, com cinco tarefas cronometradas — primeiro contato, passo de cadência, registrar contato, achar um lead antigo, atualizar um banco.

---

## 11. O que não fazer

- Não instalar biblioteca de animação, de datas, de gráficos nem de ícones.
- Não criar ilustrações nem dar ao admin um seletor de cor por status.
- Não pôr minigráfico em todo número, nem animar números.
- Não fazer transição de rota, cascata de entrada nem efeito de hover em cartão que não é clicável.
- Não fazer sidebar recolhível, edição campo a campo, colunas configuráveis nem redimensionáveis nesta rodada.
- Não mexer nos PDFs (proposta, simulação, contrato) nem na rota de impressão.
- Não polir Auditoria, Duplicidades e Google Ads além de aplicar os componentes padrão.
- Não buscar paridade perfeita de modo escuro antes de terminar o claro.
- Não abrir exceção de cor "só desta vez": se uma tela pede um matiz novo, o desenho da tela está errado.

---

## 12. Riscos

| Risco | Como se reduz |
|---|---|
| Mudança de token vazar para os portais | Escopo por `data-app`; capturas de referência dos portais em E0, comparadas em E2 |
| Conflito com o trabalho em andamento | Commitar antes; E6 e `cadencia-actions.tsx` só depois |
| Regressão de permissão ao mover blocos da ficha | Mover cada bloco com a sua condição; testar nos três perfis; testes de permissão e mascaramento passando |
| Status sem cor dificultar o reconhecimento na lista | Coluna de 200 px para o nome nunca truncar; reavaliar em duas semanas; plano B com 4 matizes só no ícone |
| Texto de 13 px ser pequeno para alguém | Preferência "Espaçosa" em 14 px; reavaliar com o Rodrigo na primeira semana |
| Mudar a home e a ficha do consultor ao mesmo tempo | Ficha primeiro, mesa pelo menos uma semana depois; avisar antes; manter os rótulos dos botões |
| "Botão verde = WhatsApp" é hábito | Ícone do WhatsApp e rótulo sempre presentes; avisar na entrega |
| Fase grande demais para revisar | Um PR por fase; a ficha em dois |

---

## 13. O que foi verificado e o que não foi

**Conferido por mim, no código ou no banco:**
- Os defeitos da seção 3.3, um a um, com os números do banco (693 de 817 leads encerrados, fora da busca da lista; 513 registros manuais na conversa; formatos de telefone e CPF gravados).
- **Errata (30/11, ao começar a implementar):** a primeira versão desta seção dizia ter conferido que o ⌘K não encontra leads encerrados. Era falso: li o filtro em `list-leads.ts`, mas o ⌘K chama `/api/leads`, que tem consulta própria sem esse filtro. O defeito é da busca da **lista**. Os anexos 1 e 3 repetem o erro original em F-d1 e na fase E1; vale esta correção.
- A separação entre mensagens da Heloísa e registros manuais: as do robô têm autor vazio (3.888 mensagens); as manuais têm autor (513). A correção é um filtro.
- Os contrastes citados (3,99:1; 5,49:1; 9,96:1; 15,44:1; 6,33:1), recalculados.
- As contagens: 355 classes de cor crua, 211 tamanhos de fonte arbitrários, 14 usos de desfoque, 28 de serifa.
- O `@base-ui/react` instalado já tem Popover e Tooltip; `status_lead_config` tem `ordem`, `e_terminal` e uma coluna `cor` que nenhuma tela usa.
- Os nomes de status em produção: o mais longo é "Aguardando documentação" (23 letras); são 7 etapas em andamento ativas.
- Nenhum dado de cliente foi copiado para estes documentos.

**Não verificado:**
- **Nada foi executado.** As medidas de primeira dobra são contas sobre as medidas do desenho, não telas renderizadas.
- As duas provas de 9.1 (escopo no Tailwind 4; peso 600 do Inter).
- Modo escuro e celular: não há capturas; os tokens escuros vêm de cálculo de contraste.
- Telas sem dados nas capturas: Em negociação, Atividades, Consultores, os KPIs do Painel executivo, ficha de parceiro, ficha de condomínio e as subpáginas de Configurações.
- Uso real de Kanban × Lista, dos filtros e das ações secundárias da fila: nada disso é medido hoje.
- Perfil gerente: não existe usuário; o menu e as permissões dele saíram do código.
- Algumas referências não abriram ou vieram incompletas (documentação de status do Linear, valores de tema do Twenty, tabelas do Stripe Apps); estão listadas no fim do [anexo 2](plano-design-ux/02-sistema-visual.md) e não foram usadas como fonte.

---

## 14. Depois da sua decisão

1. Registrar as decisões no `CLAUDE.md`: o princípio 1 do §2 (trocar "padrão shadcn/ui sem customização" pela direção e pelos sete princípios), o §6.5 (menu e visões), o §15 (o que foi revisto de 28/10) e uma seção nova com as regras de design e o script de verificação.
2. Marcar `docs/REDESIGN_PLAN.md` como substituído.
3. Começar pela E1, que não espera nada, e pelo protótipo.
