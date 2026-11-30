> **Anexo 1 do [plano de design e experiência do CRM](../plano-design-ux-crm.md).** Especificação final: reconciliação entre o plano visual e o plano de UX, entregue pelo agente de UX/UI e reproduzida sem edição. Quando diverge dos anexos 2 e 3, vale este; o plano principal vale sobre os três. No texto, `plano-ux.md` e "UX §n" são o [anexo 3](03-auditoria-ux.md); `plano-design.md` e "DS §n" são o [anexo 2](02-sistema-visual.md). "Print NN" são capturas de produção de 30/11/2026 (perfil admin); não foram versionadas porque mostram dados de clientes.

> **Errata de 30/11/2026.** F-d1 e o item (1) da fase E1 afirmam que o ⌘K não encontra leads perdidos, desqualificados e fechados. Não procede: o ⌘K chama `/api/leads`, que tem consulta própria e não esconde encerrados. O filtro que esconde encerrados está na busca da **lista** (`src/lib/leads/list-leads.ts:126-138`), e é lá que a correção vale ("693 de 817" é o número de leads encerrados, não de leads fora do ⌘K). Continuam valendo F-d3 (o botão aparece para o marketing e não abre) e F-d4 (telefone e CPF comparados com texto cru).

# Plano final de UX/UI — CRM Credios (etapa B)

> 30/11/2026 · reconciliação do plano de UX (`plano-ux.md`) com o plano de design (`plano-design.md`). Nada foi alterado no repositório.
> Como citar: **UX §n** = seção do meu plano da etapa A; **DS §n** = seção do plano de design; **F-xx** = defeito catalogado em UX §2; **Dn** = decisão do plano de design; `arquivo:linha` = código.
> Medidas em px. Janela de referência: 1440×900 (conteúdo com 1160 de largura); entre parênteses, a janela dos prints (1470×754).
> Quando este documento diverge de um dos dois planos, vale este.

## Resumo

O plano de design acerta a linguagem (uma família, papel branco, cor só como informação, seis primitivos, linha de 36 px) e eu adoto quase tudo. A estrutura dele para a ficha — painel de dados à esquerda e abas à direita — é melhor que a minha, e fica. O que eu acrescento é o que ele não tinha como decidir sem os números de uso: um bloco "Próximo passo" na ficha, a fila da mesa em grupos, o menu de 6 itens, a triagem em lote, a busca que acha tudo e um só componente para mudar status.

São 22 conflitos resolvidos (seção 1), 12 componentes que faltavam (2.4), 13 telas especificadas (seção 3), uma sequência de 12 fases com **185 a 241 horas** (seção 4) e 41 decisões do owner em uma lista só (seção 5), das quais 6 travam o começo.

---

## 1. Conflitos entre os dois planos e resolução

### 1.1 Quadro geral

| # | Tema | Plano de design | Plano de UX | Vale |
|---|---|---|---|---|
| C1 | Ficha: esqueleto | Painel de dados à esquerda (344) + abas à direita (792), Atividade como aba padrão | Abas à esquerda + coluna Atividade fixa à direita | **Design**, com quatro acréscimos (C2, C3, "Situação", migalha) |
| C2 | Ficha: o que fazer agora | "Avisos" em faixas (3 casos) | Bloco "Próximo passo" (9 casos) | **UX**, desenhado com o `Callout` dele |
| C3 | Ficha: abas | Atividade · Conversa · Crédito · Documentos · Mensagens | Resumo · Conversa · Documentos · Crédito · Dados | **Atividade · Conversa · Crédito · Documentos** |
| C4 | Ficha: cabeçalho | Duas faixas fixas (108 px); 6 destaques com Origem | Cabeçalho fixo + linha de fatos | Faixa 1 fixa, faixa 2 rola; **Renda** no lugar de Origem |
| C5 | Ficha: ações | Status clicável · WhatsApp (primário) · "Marcar contato" · Mais | WhatsApp com mensagens · "Registrar contato" · botão "Mudar status" · Mais | Status clicável (design) + WhatsApp com menu e nome "Registrar contato" (UX) |
| C6 | Ficha: histórico | Alternador "Contatos e acontecimentos / Anotações" | Fluxo único, anotações fixas no topo | **UX** |
| C7 | Ficha: voltar | Migalha "Leads /" | Voltar para de onde veio | Migalha que lembra a origem |
| C8 | Mesa: composição | Fila + trilho com 4 blocos | Grupos; sem "Novos pra mim" e "Carteira em risco" | Trilho do **design** com o conteúdo da **UX** |
| C9 | Mesa: item | Cartão de 3 linhas, ~92 px | 1 linha que expande | **2 linhas, 60 px, expansível** |
| C10 | Mesa: números | Novos 24h · Contatados · SLA · Pipeline | Contagem dos grupos | **UX**, no `StatGroup` dele |
| C11 | Lista: filtros | 3 fixos + "＋ Filtro" | Tudo em "Filtros (n)" + chips de escopo | **Design**; o escopo entra no filtro Status |
| C12 | Lista: colunas | Perfil, WhatsApp e Origem como colunas | Fundir Perfil no nome; WhatsApp como ícone | **Design** (Perfil como coluna é decisão do owner, §17) |
| C13 | Lista: barra direita | Visões · Ordenar · Colunas | Nenhum dos três | Ordenar no cabeçalho; sem "Colunas"; Visões conforme decisão 28 |
| C14 | Kanban: colunas | Todas, 272 px | Só etapas em andamento; vazias encolhidas | **UX**, com 222–272 px |
| C15 | Triagem | "Leads novos", "Qualificar", sem lote | "Sem dono", "Atribuir", lote | Tabela do **design** + nomes, lote e colunas da **UX** |
| C16 | Navegação | Sidebar com rótulos de grupo; estrutura em aberto | 6 itens, sem grupos | Estrutura **UX**, desenho **design** |
| C17 | Relatórios | Mantém "Exportar PDF"; sem abas definidas | Remove o botão morto; 4 abas | **UX** |
| C18 | Configurações | Sem página-índice; navegação interna | Índice em 4 grupos + navegação | **Design**; grupos e Auditoria da **UX** |
| C19 | Parceiros | Estatísticas + abas de status + "Comissões" como botão | Uma fileira de contadores; Comissões como aba | Uma fileira (**UX**); botão "Comissões" (**design**) |
| C20 | Novo lead | Seções na ordem de hoje | Essencial primeiro | Ordem **UX**, layout **design** |
| C21 | Celular | "Dados" como primeira aba; sem barra de ações | Atividade primeiro; barra fixa | **UX** |
| C22 | Vocabulário | "Sem consultor", "Marcar contato", "Leads novos", "Qualificar" | "Sem dono", "Registrar contato", "Atribuir" | **UX** |

### 1.2 Um a um

**C1 — Esqueleto da ficha.** O designer põe os dados numa coluna estreita sempre visível e o trabalho (atividade, conversa, crédito, documentos) na coluna larga em abas. Eu punha os dados em duas abas (Resumo, Dados) e deixava a atividade numa coluna estreita fixa. O dele é melhor para o consultor por três motivos: telefone, cidade e valores ficam à vista sem clique enquanto ele escreve o registro; some a duplicação entre "Resumo" e "Dados"; e o compositor fica na coluna larga, que é onde se digita. O que eu perderia — registrar contato enquanto olho documentos — continua resolvido pelo botão "Registrar contato" do cabeçalho, que funciona em qualquer aba. Retiro as abas Resumo e Dados e a coluna fixa.
Dois acréscimos meus entram nessa estrutura: a seção **"Situação"** no topo do painel (os sinais do meu "Resumo": quem atende, qualificação, score, documentos, bancos, reunião — só as linhas que existem, cada uma levando à aba) e o nome dos campos vazios no link de recolhimento (2.1, D9).

**C2 — "Próximo passo" × "Avisos".** O designer prevê faixas de aviso para três casos (valores suspeitos, reunião sem desfecho, Perfil A com a Heloísa). Faltam os que mais acontecem: passo de cadência do dia, primeiro contato de lead que não é Perfil A, documentos novos, lead encerrado. Sem isso a ficha continua sem dizer o que fazer, e a mensagem pronta continua a um clique de distância (aba "Mensagens") sem registrar nada — o defeito F-a1 trocaria de lugar, não sumiria. Vale o bloco único, com prioridade, usando a anatomia do `Callout` (2.4.1). Valores suspeitos e duplicidade, que são avisos independentes do próximo passo, continuam como faixas finas abaixo dele.

**C3 — Abas.** Ficam quatro. "Mensagens" sai como aba: as mensagens prontas passam a abrir pelo botão WhatsApp e pelo "Próximo passo", onde já saem com a ação de enviar e registrar. "Resumo" e "Dados" saem por C1. A pré-análise fica em **Crédito** (como no design), não em Documentos (como eu tinha posto): é análise, não arquivo. A aba padrão é sempre **Atividade**; retiro a minha ideia de aba padrão por etapa — o "Próximo passo" já leva à aba certa e a tela fica previsível. Marketing abre em Crédito.

**C4 — Cabeçalho.** Duas faixas fixas somam 108 px, mais os 48 do cabeçalho do app: 21% da altura na janela dos prints. Fixo só a faixa 1 (nome, status, ações); a faixa 2 (destaques) rola. Nos seis destaques troco **Origem por Renda mensal**: renda é um dos três números da régua de crédito (junto com valor buscado e imóvel) e origem interessa ao marketing, que a encontra no painel. Condomínio: Valor buscado · Unidades · Arrecadação mensal · Inadimplência · Consultor · Último contato.

**C5 — Ações do cabeçalho.** Adoto o status como controle clicável (um botão a menos), com uma condição: borda visível em repouso, não só ao passar o mouse — mudar status é a ação mais frequente do sistema (114 em 30 dias) e não pode parecer um selo. "Marcar contato" vira **"Registrar contato"** (um nome só em todo o sistema) e continua em um clique, sem texto obrigatório. "WhatsApp" ganha um menu com "Abrir conversa" e as mensagens prontas do status. O azul cheio fica reservado à ação do "Próximo passo"; os botões do cabeçalho são contornados — assim a regra "um primário por tela" se mantém e o cabeçalho nunca muda de lugar.
Menu "Mais": Gerar proposta em PDF (CGI) · Simulação do fundo · Link do portal de documentos · Trocar consultor · — · Excluir lead (admin). Proposta e simulação abrem diálogo, as duas (F-e6). Copiar telefone e e-mail ficam nas linhas do painel, como o design prevê.

**C6 — Histórico.** O designer mantém o alternador "Contatos e acontecimentos / Anotações". Fico com o fluxo único: anotações (2 em 90 dias) são referência, não acontecimento, e cabem fixas no topo; a conversa da Heloísa entra como um item só; eventos de sistema recolhem (isso já é do design). Filtro: Tudo · Contatos · Anotações.

**C7 — Voltar.** Hoje o botão "Voltar" devolve o consultor à mesa ou à lista com os filtros e a rolagem (`src/components/shared/back-button.tsx`). A migalha "Leads /" do design mandaria sempre para a lista sem filtro — quebra o ciclo mesa → ficha → mesa, que é o do dia inteiro. A migalha fica, mas mostra a origem ("Minha mesa /", "Leads /", "Sem dono /") e volta para ela (2.4.9).

**C8 — Composição da mesa.** O trilho de 320 px do design é bom: tira da coluna principal o que é contexto. Mas dois dos quatro blocos dele são os que eu proponho retirar: "Novos para mim" repete o grupo "Agora" (F-a4) e "Carteira em risco" é uma lista sem ação (F-b5). O trilho fica com **Reuniões**, **Pendências do admin** e uma linha "Sem contato há mais de 7 dias (n) →". A fila ganha os grupos Agora · Hoje · Decidir.

**C9 — Item da fila.** Três linhas de 92 px dão 6 itens na dobra; uma linha só trunca o motivo e não cabe a instrução. Fico com duas linhas (60 px): identidade em cima; motivo, instrução e até duas ações embaixo. O resto das ações e o contexto aparecem ao expandir (2.4.2). Dá 10 itens em 1440×900.

**C10 — Números da mesa.** No `StatGroup` pequeno do design entram **Agora · Hoje · Decidir · Contatos hoje**; os três primeiros são âncoras para os grupos. "Pipeline ativo" em reais é resultado e já está em Meu desempenho.

**C11 — Filtros.** Os três filtros fixos + "＋ Filtro" do design são melhores que o meu botão único: o filtro mais usado fica a um clique. Fixos por perfil: admin e gerente — Status · Consultor · Produto; consultor — Status · Produto; marketing — Status · Canal · Produto. Os dois interruptores de encerrados não vão para o "＋ Filtro" (design) nem viram chips de escopo (UX): entram no próprio filtro **Status**, em dois grupos ("Em andamento" e "Encerrados") com dois atalhos no topo ("Ativos" e "Todos"). A listagem já respeita status encerrado escolhido explicitamente (`src/lib/leads/list-leads.ts:123-124`). "Meus leads" e "Sem dono" são as duas primeiras opções do filtro Consultor.

**C12 — Colunas da lista.** Retiro a fusão do Perfil no nome: o §17 do `CLAUDE.md` registra, em 29/11, que "na Lista é a coluna Perfil". Com linha de 36 px cabem as dez colunas do design; mantenho todas, com duas regras: o consultor não vê a coluna Consultor, e abaixo de 1280 px de janela saem, nesta ordem, Criado, Origem e o número do WhatsApp (que vira ícone).

**C13 — Barra direita da lista.** Na lista, ordenar é clicar no cabeçalho da coluna; o seletor "Ordenar" fica só no kanban. "Colunas" não entra (decisão 30). "Visões" depende da decisão 28; se ficar, vai para dentro do "＋ Filtro".

**C14 — Colunas do kanban.** O design não tratou das colunas de encerramento nem das vazias. Vale a minha proposta: só etapas em andamento viram coluna; Fechado, Perdido e Desqualificado aparecem como alvos de soltar durante o arrasto; coluna sem lead encolhe (2.4.7). Largura de 222 a 272 px (não 272 fixos) para caberem 5 colunas. Retiro a remoção do filtro Status no kanban: a barra é a mesma nas duas visões, e nele o filtro decide quais colunas aparecem.

**C15 — Triagem.** Tabela, como no design. Da UX entram: o nome "Sem dono", a ação "Atribuir" com a lista de consultores em um clique, seleção e lote, as colunas Perfil e Heloísa, e o recorte "Recentes / Parados há mais de 30 dias".

**C16 — Navegação.** A estrutura é a de UX §3.2 (6 itens para o admin, sem rótulos de grupo, um divisor). O desenho do item é o do DS §5.2. As seções de cada área ("Pipeline · Sem dono · Em negociação") usam as abas do `PageHeader` dele.

**C17 — Relatórios.** O botão "Exportar PDF" do Painel executivo está desativado com "Em breve" (`src/app/(app)/admin/painel-executivo/page.tsx:127-129`): sai. As quatro abas são as de UX §3.2. Retiro o índice de seções que eu tinha proposto: com a grade de duas colunas do design a página encurta e ele deixa de ser necessário.

**C18 — Configurações.** O designer elimina a página-índice e abre direto em Usuários, com a navegação interna servindo de índice. É melhor que o meu índice em grupos (uma página a menos). Os grupos são os meus, com rótulos curtos, e a Auditoria entra em "Equipe". Retiro a troca de "Roteamento" por "Regras de distribuição": é tela só do admin e o termo é dele.

**C19 — Parceiros.** O design repete o defeito F-h3: um grupo de estatísticas que filtra e, logo abaixo, abas de status que filtram a mesma coisa. Fica só o alternador com contadores. "Comissões" continua como botão no cabeçalho (design); retiro a aba — com zero comissão lançada não vale uma segunda fileira.

**C20 — Novo lead.** Layout do design (760 px, duas colunas, seções por fio, rodapé fixo). Ordem da UX: o essencial em cima, o opcional recolhido, e "Quem atende" com "Eu" como padrão.

**C21 — Celular.** O designer só garante que continue funcionando. Vale UX §8: barra fixa de ações na ficha, Atividade como primeira aba, navegação inferior nova, filtros numa folha.

**C22 — Vocabulário.** Um nome por coisa (UX §6.3). No design aparecem "Sem consultor" (célula e tooltip), "Marcar contato", "Leads novos" e "Qualificar": passam a "Sem dono", "Registrar contato", "Sem dono" e "Atribuir". "Sem dono" é o termo que o próprio owner usa ("ter dono não conta", §16).

### 1.3 O que eu retiro do meu plano

Abas Resumo e Dados; coluna Atividade fixa à direita; aba padrão por etapa; Perfil fundido no nome; remoção do filtro Status no kanban; botão único "Filtros (n)"; chips de escopo; Comissões como aba; índice de Configurações; "Regras de distribuição"; índice de seções em Relatórios; botão "Mudar status" separado.

---

## 2. Crítica de UX às decisões visuais e aos componentes

### 2.1 Decisões D1–D13

| # | Decisão | Parecer | Ajuste pedido |
|---|---|---|---|
| D1 | Só Inter | De acordo. | — |
| D2 | Fundo branco, marfim na moldura | De acordo. É o que permite tirar os cartões. | — |
| D3 | Sem vidro | De acordo. Corrige um defeito visível. | — |
| D4 | Dourado só como valor | De acordo. | Ver "etiqueta A1/A2" abaixo. |
| D5 | Status sem cor própria | **De acordo, com duas condições.** No kanban a coluna já é o status; na mesa e na ficha o status é secundário. O risco está na lista, onde hoje se reconhece a etapa pela cor. Sem cor, quem carrega o significado é o **nome** — o anel em sextos não distingue etapas vizinhas a 14 px (com 8 etapas em andamento e 5 frações, duas etapas ficam com o mesmo desenho). | (1) O nome nunca pode truncar: a coluna Status passa de 176 para **200 px** ("Aguardando documentação" não cabe em 176; o próprio desenho do DS §6.1 mostra "Aguardando resp."). (2) Guardar o plano B do designer (4 matizes só no ícone) e decidir depois de duas semanas de uso do Rodrigo. |
| D6 | Estado vazio sem ilustração | De acordo. | Todo vazio causado por filtro traz "Limpar filtros". |
| D7 | Primário #3863CC | De acordo (contraste). | — |
| D8 | Ficha em cabeçalho + painel + abas | De acordo, com C1–C7. | — |
| D9 | Campos vazios recolhidos | **De acordo, com ajuste.** "+ 6 campos vazios" esconde justamente o que falta pedir ao cliente. | Até 3 campos, o link diz quais são ("+ CPF, estado civil, ocupação"). Campo que trava um passo aparece em "Situação" ("Score: falta o CPF"). No modo de edição todos os campos aparecem. |
| D10 | R$ curto nas listas | De acordo. | Tooltip com o valor inteiro em todo valor curto (o design só prevê `title` quando trunca). Comissão sempre inteira com centavos. |
| D11 | Receita em dois gráficos | De acordo. | — |
| D12 | Texto base de 13 px | **De acordo no desktop, não no celular.** 13 px é o padrão das ferramentas de referência e é o que dá a densidade. Risco real: monitor externo de baixa densidade e Windows. | (1) No celular (< 768 px) a base é **14 px**. (2) Nada informativo abaixo de 12 px, exceto cabeçalho de tabela, selo e `kbd` (11). (3) Na primeira semana, perguntar ao Rodrigo; se ele aumentar o zoom do navegador, trocar o padrão para 14 px e linha de 40 (15 linhas na dobra em vez de 17). |
| D13 | Telefone em formato nacional | De acordo. | Número sem DDI 55 mostra o formato internacional. Copiar entrega o número completo com +55; o link do WhatsApp também. |

**Etiqueta A1/A2 (DS §5.4).** O design encolhe a etiqueta para "A1" em 18 px, sem estrela e sem a palavra "Perfil". Atenção: o último commit de perfil (`172ee33`, "etiqueta A1/A2 mais clara") foi o owner pedindo mais destaque, não menos. Na lista há coluna própria e no kanban o dourado cheio se destaca num cartão sem outra cor, então acredito que funcione — mas é decisão dele (seção 5, item 9).

### 2.2 Componentes

| Onde | Problema de uso | Ajuste |
|---|---|---|
| Tabela (DS §5.7): "vazio = célula em branco" | Em "Último contato", branco é ambíguo: nunca falou ou falta dado? Hoje a tela diz "sem contato". | Último contato vazio mostra **"sem contato"** em `--text-tertiary` (lista e linha 3 do cartão do kanban). Nas demais colunas, branco. |
| Lista (DS §6.1): "Sem consultor" em `--text-faint` | O próprio design define `--text-faint` (3,1:1) como "nunca informação". Lead sem dono é informação. | "Sem dono" em `--text-tertiary`. |
| Tabela: ações de linha só no hover | Não existem no toque e ninguém as descobre. | A linha inteira abre a ficha (já previsto). Ações de hover só para atalhos (WhatsApp). Na triagem, sempre visíveis (já previsto). |
| Lista de definições (DS §5.11): editar, copiar e abrir só no hover | Aceitável (6 edições em 90 dias), desde que apareçam no foco do teclado e sempre no toque. | Manter; conferir foco e toque na validação. |
| Status como controle (DS §5.4) | Borda só no hover: parece selo. | Borda `--border-strong` em repouso + seta; tooltip "Mudar status (S)". |
| Botões `sm` de 28 px e ícones de 28 px | No mouse passam (mínimo de 24). No celular são pequenos. | Abaixo de 768 px, todo alvo de ação tem pelo menos 44 px de altura (barra de ações, linhas da fila, itens de menu). |
| Checkbox da tabela | Caixa de 16 px numa coluna de 36. | A célula inteira (36×36) é o alvo. |
| Migalha no lugar de "Voltar" (DS §5.1) | Perde a origem e os filtros (C7). | 2.4.9. |
| Cabeçalho da ficha com duas faixas fixas | 21% da altura em tela de 754 px. | Só a faixa 1 fixa (C4). |
| Toast embaixo à direita (DS §5.18) | Disputa espaço com a barra de lote, o rodapé fixo de formulário e as barras do celular. | Deslocar 64 px para cima quando houver barra fixa embaixo; no celular, acima da barra. Toast com "Desfazer" dura 8 s. |
| Verde só como resultado (DS §4.5) | O consultor aprendeu "botão verde = WhatsApp". | Aceito a troca. O ícone do WhatsApp e o rótulo precisam estar sempre presentes; avisar o Rodrigo na entrega. |
| Compositor (DS §5.12): um botão "Registrar" | Não separa contato de anotação — e anotação não tira a Heloísa (§16). | Dois botões: "Registrar contato" e "Salvar anotação" (2.4.3). |
| Timeline (DS §5.12): dois níveis | Faltam as anotações como terceiro peso. | 2.4.3. |
| Item da fila (DS §5.10) | Sem expansão; contexto e prévia da mensagem não aparecem. | 2.4.2. |
| Erro de seção (DS §5.19) | "Tentar de novo" precisa refazer só a seção, não recarregar a página. | Botão chama a atualização da rota (`router.refresh`); enquanto tenta, mostra o skeleton da seção. |
| Carregamento | Coberto: skeleton com a geometria final, botão com `aria-busy`. | Acrescentar skeleton de 52 px para o "Próximo passo" e de 60 px para a linha da fila. |
| Foco | Anel de 2 px + 2 px; 3,99:1 no branco e 3,69:1 no marfim. Passa. | Conferir ordem de foco na ficha: cabeçalho → próximo passo → abas → compositor → painel. |
| Seletores (`ui/select.tsx`) | Nove pontos mostram o valor interno em minúsculas (UX §6.4). | O componente passa a exigir o rótulo; corrigir os 9 usos. |

Sem reparo: escala de espaçamento, raios, sombras, movimento (inclusive a retirada das animações de entrada), ícones, gráficos, diálogos, campos de dinheiro com máscara, estatística com ponto em vez de cartão colorido, um só sinal de atraso por linha.

### 2.3 Cobertura da minha lista (UX §5.9)

| Item | No plano de design | Situação |
|---|---|---|
| Cabeçalho de página com barra de seções | `PageHeader` com `tabs` (DS §5.1) | Coberto. Falta marcar a seção ativa quando os endereços não compartilham prefixo (2.4.10). |
| Barra de filtros recolhível com etiquetas | `Toolbar` + `FilterChip` (DS §5.8) | Coberto no desktop. Falta a versão de celular (2.4.11). |
| Abas | DS §5.15 | Coberto. |
| Cabeçalho fixo da ficha com linha de fatos | DS §6.3 | Coberto, com o ajuste de C4. |
| Bloco "Próximo passo" | só `Callout` de aviso | **Não coberto** → 2.4.1. |
| Linha compacta de fila com expansão | cartão de 3 linhas, sem expansão | **Não coberto** → 2.4.2. |
| Grupo recolhível com contador | `Section collapsible`, sem contador nem "ver mais" | **Parcial** → 2.4.2. |
| Atividade com três pesos | dois pesos | **Parcial** → 2.4.3. |
| Barra de ações fixa no celular | — | **Não coberto** → 2.4.4. |
| Estado vazio único | DS §5.16 | Coberto. |
| Regra de selos (perfil, produto, status) | DS §5.4, §5.9 | Coberto. |

### 2.4 Componentes que faltavam — especificação

Todos usam os tokens e os primitivos do plano de design; nenhum pede cor, fonte ou dependência nova.

#### 2.4.1 Próximo passo — `leads/proximo-passo.tsx` (novo)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ● Primeiro contato · vence em 12 min      Heloísa conduzindo · 4 mensagens                         │ 52
│                                           [Abrir WhatsApp com a mensagem] [Assumi o atendimento] [⋯]│
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- Largura total do conteúdo, entre o cabeçalho e o corpo. Altura 52 (uma linha); com a prévia da mensagem aberta cresce até 3 linhas de texto. Raio 8, padding 12/16, sem barra lateral.
- Três tons, pelos fundos do `Callout`: **ação pendente** — fundo `--primary-soft`; **prazo estourado** — fundo `--danger-bg`, ponto e título em `--danger-fg`; **informativo** (nada a fazer, encerrado, lead de outra pessoa) — fundo `--surface-sunken`.
- Esquerda: ponto de 6 px + título 13/600 ("Primeiro contato", "Passo 2 de 5 · ligação", "Reunião de terça, 10h — aconteceu?") + prazo 13/400. Depois, em 12 `--text-secondary`, quem atende ("Heloísa conduzindo · N mensagens", que leva à aba Conversa, ou "Com Nome desde dd/mm").
- Direita: **uma** ação `primary md` (o único azul cheio da tela) + no máximo uma `outline md` + menu "⋯" (Adiar 1 dia · Pular · Abrir sem a mensagem · Ver mensagem).
- "Ver mensagem" abre a prévia abaixo, em caixa branca, 13/20, até 3 linhas.
- Conteúdo por situação, na ordem de prioridade de UX §5.1-B: reunião sem desfecho → novo sem contato → passo de cadência vencido ou de hoje → documentos novos → reunião futura → encerrado (motivo, quem, quando, "Reabrir") → nada pendente.
- A ação principal faz o mesmo que o cartão da mesa faz hoje (`src/components/minha-mesa/cadencia-actions.tsx`): monta a mensagem, registra e abre o WhatsApp. O rótulo diz isso: "Abrir WhatsApp e registrar contato" (decisão 20).
- **Quem vê o quê:** dono do lead — tudo. Admin ou gerente em lead de outra pessoa — tom informativo, sem ação principal (hoje a cobrança de desfecho já é só do dono, `src/app/(app)/leads/[id]/page.tsx:240-248`). Marketing — não vê o bloco.
- "Assumi o atendimento" aparece para **todo** lead CGI em que a Heloísa ainda conduz, não só Perfil A. A rota já aceita qualquer lead que o usuário possa editar (`src/app/api/leads/[id]/perfil-acoes/route.ts`).
- Dados: `cadenciaPasso` e `cadenciaProximaEm` do lead, `cadenciaDoLead` e `prepararMensagemPasso` (`src/lib/cadencia/config.ts`, `render.ts`), `consultorFezContato` (`src/lib/whatsapp/handoff.ts`), a consulta de reunião sem desfecho que a página já faz. É a lógica dos baldes de `src/lib/minha-mesa/queries.ts` aplicada a um lead.
- Estados: skeleton de 52 px; erro em uma linha com "Tentar de novo"; sem pendência e sem cadência, o bloco não aparece.

#### 2.4.2 Fila: grupo e linha — `minha-mesa/queue-group.tsx`, `queue-row.tsx` (novos; substituem `fila-fazer-agora.tsx` e `card-fazer-agora.tsx`)

```
Agora  3 de 3                                                                             [recolher ▾] 32
┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
│ Nome do lead  [A1]  R$ 600 mil · Cidade, UF                                              ○ Novo   │ 60
│ ● 1º contato atrasado há 40 min — apresente-se como o consultor   [Abrir WhatsApp com a mensagem] ▾│
├───────────────────────────────────────────────────────────────────────────────────────────────────┤
│ Nome do lead        R$ 1 mi · Cidade, UF                                       ◕ Reunião agendada  │
│ ● Reunião de ontem, 10h, sem desfecho                               [Realizada] [Não aconteceu]  ▾│
└───────────────────────────────────────────────────────────────────────────────────────────────────┘
Hoje  5 de 7                                                                              [ver todos] 
```

- **Grupo:** título `t-section` + contador ("5 de 7" quando há mais do que o mostrado) + "ver todos / recolher" (`ghost sm`). Mostra 5 linhas; estado aberto ou fechado lembrado no navegador. Grupo vazio não aparece.
- **Contêiner:** um por grupo — borda `--border-default`, raio 8, linhas separadas por fio. Não é um cartão por item.
- **Linha (60 px, padding 6/16):** linha 1 (20) — nome 13/600 (abre a ficha), etiqueta de perfil, valor curto 13/500, local 12 `--text-tertiary`; à direita o status em linha. Linha 2 (28) — ponto + motivo 12/500 (`--danger-fg` se atrasado, `--warning-fg` se atenção, `--text-secondary` no resto) + instrução 12/400 truncada; à direita até **duas** ações (a primeira `tonal sm`, a segunda `ghost sm`) e a seta de expandir.
- **Expandida:** abre abaixo, no fundo `--surface-sunken`: último registro (12 `--text-secondary`), prévia da mensagem (13/20) e as demais ações como `ghost sm` — Abrir sem a mensagem · Liguei · Respondeu · Adiar 1 dia · Pular · Abrir ficha. Clique fora dos botões expande; Enter no nome abre a ficha.
- **Decisão de fim de cadência e faxina:** duas ações de mesmo peso — "Manter" (`outline sm`) e "Encerrar" (`destructive`, contornado). Encerrar segue a regra do "Desfazer" (2.4.8).
- **Leitura (supervisão):** sem ações; selo neutro "Somente leitura" no título da página, não em cada linha.
- **Motivo em texto de gente:** "1º contato atrasado há 40 min", "Passo 2 de 5 · ligação", "Sem resposta há 7 dias — decidir".

#### 2.4.3 Atividade com três pesos — `leads/lead-atividade.tsx` (novo; substitui `lead-timeline-tabs.tsx` e reaproveita `lead-timeline.tsx` e `lead-anotacoes.tsx`)

- **Compositor** (anatomia do DS §5.12): área de texto com o texto de apoio "O que aconteceu? (opcional)"; rodapé com o seletor de canal (WhatsApp · Ligação · Reunião · Outro — decisão 21) e "Cliente atendeu" quando for ligação; à direita **"Salvar anotação"** (`ghost sm`) e **"Registrar contato"** (`tonal sm`, ⌘↵). Com o campo vazio, "Salvar anotação" fica desativado e "Registrar contato" continua valendo (contato sem descrição é fluxo válido).
- **Filtro** (segmentado, 28 px): Tudo · Contatos · Anotações.
- **Peso 1 — anotações fixas.** Bloco no topo, fundo `--surface-sunken`, raio 8: cada anotação com título 13/500, duas linhas do corpo, autor e data em 12 `--text-tertiary`; editar e excluir no hover. Mostra 3 + "ver todas (n)". Não se repetem no fluxo.
- **Peso 2 — contatos** (nível "pessoa" do design): marcador de 24 px, título, corpo.
- **Peso 3 — sistema** (nível "sistema" do design): uma linha de 12 px; três ou mais seguidos recolhem.
- **Conversa da Heloísa:** um item de peso 2 — "Conversa com a Heloísa · N mensagens · ver" — que leva à aba Conversa. As mensagens do robô não entram uma a uma.
- **Registros manuais de WhatsApp** (`whatsapp_enviado`/`whatsapp_recebido` com autor) aparecem aqui como contato, com o nome do consultor, e **não** na aba Conversa (F-c4). O marcador do robô é `metadata.canal = "whatsapp_ia"` ou autor vazio (ver Anexo).

#### 2.4.4 Barra de ações no celular — `leads/lead-action-bar.tsx` (novo)

```
┌──────────────────────────────────────────────┐
│ [WhatsApp]   [Ligar]   [Contato]   [Status]  │ 56 + área segura
└──────────────────────────────────────────────┘
```

- Só abaixo de 768 px, só na ficha; fixa embaixo; fundo `--surface-raised`, fio superior, sombra `md`. Quatro alvos iguais, 44 px de altura, ícone 16 + rótulo 12/500.
- WhatsApp abre a folha com "Abrir conversa" e as mensagens prontas; Ligar usa `tel:`; Contato registra em um toque; Status abre a folha de status.
- Na ficha, a navegação inferior global some: uma barra só.

#### 2.4.5 Menu do WhatsApp — `leads/whatsapp-menu.tsx` (novo; absorve `mensagens-sugeridas.tsx`)

- Botão `outline md` "WhatsApp" + seta. Abre um `Popover` de 420 px.
- Primeiro item: "Abrir conversa" (não registra nada).
- Depois, "Mensagens prontas — <status>": cada uma com título 13/500 e duas linhas de prévia. Clicar abre o texto inteiro com **"Abrir no WhatsApp e registrar contato"** (`tonal sm`) e **"Só copiar"** (`ghost sm`).
- Variável sem valor: a mensagem fica desativada com o motivo ("falta o valor do imóvel"), em vez do erro de hoje com instrução de recarregar (`mensagens-sugeridas.tsx:92-99`).
- Rodapé (admin): "Editar mensagens" → Configurações.

#### 2.4.6 Mudar status, um componente — `leads/status-menu.tsx` + `status-dialog.tsx` (novos; absorvem `lead-status-dialogs.tsx`, os diálogos de `lead-detail-header.tsx`, `mudar-status-quick-dialog.tsx`, `KanbanBancosDialog` e os diálogos de status de `lead-bulk-actions.tsx`)

- Menu em dois grupos: "Em andamento" e "Encerrar" (Fechado só para admin). Nomes e ordem vêm da configuração de status — nunca da lista fixa `STATUS_LEAD_LABEL`.
- Um diálogo só, que pede o que o status exige: fechamento (banco ou financiador, valor, comissão, data), perda ou desqualificação (motivo), documentação enviada e em negociação (bancos — conforme a decisão 36 para condomínio).
- Usado por: status do cabeçalho da ficha, soltar no kanban, menu da linha da mesa, barra de lote, "Encerrar" da triagem, folha do celular.
- Dinheiro com máscara em reais.

#### 2.4.7 Kanban: alvos de encerramento e coluna encolhida

- **Alvos:** enquanto um cartão é arrastado, surge à direita do quadro, fixa à borda visível, uma pilha de três alvos de 96 px — "✓ Fechar" (só admin), "✕ Perder", "✕ Desqualificar" — com borda tracejada `--border-strong`; ao passar por cima, fundo `--surface-selected`. Soltar abre o diálogo de status. O quadro já sabe quando há arrasto (`activeId`, `src/components/leads/lead-kanban.tsx:135`).
- Se o filtro Status inclui um status encerrado, ele aparece como coluna normal.
- **Coluna sem lead:** 44 px de largura, ícone de status no topo, "0", nome na vertical em 12 `--text-tertiary`. Continua sendo alvo; expande ao receber um cartão.

#### 2.4.8 Desfazer em ações de um toque (função nova — decisão 31)

- Vale para: encerrar em um toque (fim de cadência, faxina, triagem em lote) e, se aprovado, registrar contato pela mensagem pronta.
- Mecânica: a ação fica pendente por 5 segundos antes de ir ao servidor. A linha mostra "Encerrando… Desfazer"; o toast repete o "Desfazer" por 8 segundos. Sair da página antes do prazo confirma a ação. Não precisa de rota nova nem de reverter cadência ou atendimento da Heloísa — que é o motivo de não fazer um "desfazer" de verdade depois da gravação.

#### 2.4.9 Migalha que lembra a origem

- Mesa, Lista, Kanban, Sem dono, Em negociação e Parceiros gravam no navegador, ao abrir, o próprio endereço com filtros e um rótulo. A ficha lê e mostra "Minha mesa /", "Leads /", "Sem dono /"… Sem origem gravada: "Leads /".
- Clique: se a página anterior do histórico é a origem, usa voltar do navegador (preserva rolagem, como o `BackButton` de hoje); senão navega para o endereço gravado.

#### 2.4.10 Seção ativa com endereços diferentes

`NavItem` e as abas do `PageHeader` aceitam uma lista de prefixos. "Leads" fica ativo em `/leads`, `/admin/leads-novos`, `/negociacoes`, `/duplicidades`; "Relatórios" em `/relatorios`, `/admin/painel-executivo`, `/atividades`; "Configurações" em `/configuracoes` e `/audit`.

#### 2.4.11 Barra de ferramentas no celular

Abaixo de 768 px: busca em largura total + botão "Filtros (n)" que abre uma folha de baixo com os mesmos filtros, um por linha (44 px), e "Limpar tudo" / "Aplicar". Os filtros ativos aparecem como etiquetas roláveis na horizontal. O alternador Lista/Kanban some (no celular só existe a lista).

#### 2.4.12 Lista de atalhos

Diálogo `sm` aberto por `?`, com os atalhos de UX §7.2 em duas colunas (tecla em `kbd`, ação em 13). Link no rodapé da busca rápida.

---

## 3. Especificação final por tela

### 3.0 Medidas comuns

- Sidebar 232 · cabeçalho do app 48 · padding do conteúdo 20 em cima, 24 dos lados → conteúdo com 1160.
- Título de página em y 68–100. Com barra de seções: y 100–136. Barra de ferramentas: y 152–184 (y 112–144 sem seções). Conteúdo a partir de y 196 (y 156 sem seções).
- Linha de tabela 36 · cabeçalho de tabela 32 · rodapé 44 · controle 32 · linha da fila 60 · cartão do kanban 84 + 6.

### 3.1 Moldura: sidebar, cabeçalho, busca rápida

Base: DS §5.2 e §6.0. Muda: itens do menu, sem rótulos de grupo, contador em "Leads", texto da busca.

```
┌──────────────┬────────────────────────────────────────────────────────────────────────┐
│ ▣ CREDIOS CRM│ [Buscar lead ou ir para…         ⌘K]                       (sino) (GM) │ 48
├──────────────┼────────────────────────────────────────────────────────────────────────┤
│ ▸ Minha mesa │  Título  000                                    [Ação]  [Primária]     │ y 68
│ ▸ Leads   26 │  Seção ── Seção 26 ── Seção 5                                          │ y 100
│ ▸ Parceiros  │  barra de ferramentas                                                  │ y 152
│ ▸ Meu desemp.│  conteúdo                                                              │ y 196
│ ──────────── │                                                                        │
│ ▸ Relatórios │                                                                        │
│ ▸ Configur.  │                                                                        │
│     232      │                              1160                                      │
└──────────────┴────────────────────────────────────────────────────────────────────────┘
```

| Item | Admin | Gerente | Consultor | Marketing |
|---|---|---|---|---|
| Minha mesa | sim | sim | sim | — |
| Leads | sim, contador de "sem dono" | sim | sim | sim (home) |
| Parceiros | sim | sim | sim | — |
| Meu desempenho | sim | sim | sim | — |
| divisor | | | | |
| Relatórios | sim | sim | — | sim |
| Configurações | sim | — | — | — |

- Item: 30 px, como no DS §5.2. Divisor: 12 px de espaço + fio `--border-subtle`. Contador: selo `count` à direita do rótulo, só quando maior que zero.
- Cabeçalho: busca à esquerda (320 × 32), sino, avatar. "Meu perfil" e "Sair" no menu do avatar.
- **Busca rápida** (DS §5.22 no visual): 640 px. Vazia mostra "Ir para" (as páginas do perfil, inclusive as subpáginas de Configurações) e "Ações" (Novo lead · Novo lead de condomínio · Novo parceiro) — e "Recentes" se a decisão 32 for aprovada. Com texto: leads de **todos** os status, com o status à direita; telefone e CPF comparados sem pontuação. Funciona para o marketing. Rodapé com as dicas de teclado e o link "Atalhos (?)".
- **Primeira dobra:** não se aplica. **Arquivos:** `src/app/(app)/layout.tsx`, `src/components/shared/nav-config.ts`, `sidebar.tsx`, `header.tsx`, `user-menu.tsx`, `command-palette.tsx`, `command-palette-trigger.tsx`, `command-palette-loader.tsx`, `notifications-bell.tsx`, novos `page-shell.tsx` e `page-header.tsx`; `src/lib/leads/list-leads.ts` e `src/app/api/leads/route.ts` (busca em todos os status).

### 3.2 Ficha do lead

#### CGI — admin, gerente e consultor

```
y 48   ┌ faixa 1 · 52 · fixa ──────────────────────────────────────────────────────────────────────────────┐
       │ Minha mesa /  Nome do lead  [Perfil A1]  [◔ Aguardando resposta ▾]   [WhatsApp ▾] [Registrar contato] [⋯] │
y 100  ├ faixa 2 · 56 · rola ───────────────────────────────────────────────────────────────────────────────┤
       │ Valor buscado   Valor do imóvel   LTV    Renda mensal   Consultor        Último contato               │
       │ R$ 000.000      R$ 0.000.000      00%    R$ 00.000      (AB) Nome ▾      há 3 dias                    │
y 168  ┌ Próximo passo · 52 ───────────────────────────────────────────────────────────────────────────────┐
       │ ● Primeiro contato · vence em 12 min   Heloísa conduzindo · 4 msgs   [Abrir WhatsApp e registrar] [Assumi] [⋯]│
y 232  ├────────────── 344 ───────────────┬ 24 ┬──────────────────────────── 792 ─────────────────────────┤
       │ Situação                         │    │ Atividade 6    Conversa 4    Crédito    Documentos 2/6       │ 36
       │ Atendimento   Heloísa            │    │ ┌──────────────────────────────────────────────────────┐  │
       │ Qualificação  Em andamento    →  │    │ │ O que aconteceu? (opcional)                           │  │ 96
       │ Score         000 · Bom       →  │    │ │ [WhatsApp ▾]            [Salvar anotação] [Registrar contato ⌘↵]│
       │ Documentos    2 de 6          →  │    │ └──────────────────────────────────────────────────────┘  │
       │ ──────────────────────────────── │    │ [Tudo | Contatos | Anotações]                              │ 28
       │ Contato                       ✎  │    │ ┌ Anotações (1) ───────────────────────────────────────┐  │
       │ WhatsApp   (00) 00000-0000  ⧉ ↗  │    │ │ Título — primeira linha da anotação…                  │  │
       │ E-mail     nome@dominio     ⧉    │    │ └──────────────────────────────────────────────────────┘  │
       │ Cidade     Cidade, UF            │    │ HOJE                                                       │
       │ ──────────────────────────────── │    │ ◉ Ligação · atendida              Nome · há 2 h            │
       │ Imóvel e crédito              ✎  │    │   Texto do registro…                                       │
       │ Tipo       Apartamento           │    │ · Status: Novo → Aguardando resposta · Nome · há 3 dias    │
       │ Situação   Quitado               │    │ ◉ Conversa com a Heloísa · 4 mensagens · ver               │
       │ Objetivo   Capital de giro       │    │ ▸ 3 atualizações do sistema                                │
       │ + saldo devedor, tipo de pessoa  │    │                                                            │
       │ ──────────────────────────────── │    │                                                            │
       │ Dados pessoais                ✎  │    │                                                            │
       │ Nome       Nome do lead          │    │                                                            │
       │ + CPF, estado civil, ocupação    │    │                                                            │
```

- **Faixa 1** (fixa sob o cabeçalho do app): migalha de origem · nome `t-page` · etiqueta de perfil na forma longa · status como controle (borda em repouso) · selo dourado "Operação concluída" se fechado. Direita: "WhatsApp ▾" e "Registrar contato" (`outline md`), "⋯" (`outline icon`).
- **Faixa 2:** seis destaques (C4). Consultor clicável para quem pode trocar. Último contato em `--danger-fg` com ponto quando atrasado; vazio = "sem contato".
- **Próximo passo:** 2.4.1. Abaixo dele, quando houver, faixas de 36 px: valores suspeitos (admin, gerente) e possível duplicidade de CPF (admin, gerente).
- **Painel (344):** Situação · Contato · Imóvel e crédito · Dados pessoais · Cônjuge · Endereço do imóvel · Parceiro que indicou · Origem. `DefinitionList` por seção, vazios recolhidos com os nomes (até 3), edição por seção.
  - **Situação** (só leitura; só as linhas com dado): Atendimento · Qualificação · Reunião · Score · Documentos · Pré-análise · Bancos · Fechamento (conforme o perfil) · Encerramento (motivo). Cada linha leva à aba.
- **Abas (792):** Atividade (2.4.3) · Conversa (qualificação da Heloísa + chat, só mensagens do robô e do cliente) · Crédito (score e cadastro PF lado a lado · pré-análise · bancos em tabela com "Adicionar banco") · Documentos (lista dos essenciais com recebido/faltando · arquivos · link do portal). Contadores: Atividade e Conversa com número; Documentos com "x/y".

#### Condomínio

- Destaques: Valor buscado · Unidades · Arrecadação mensal · Inadimplência · Consultor · Último contato.
- Painel: Situação · Condomínio · Síndico · Contato · Operação · Financeiro · Parceiro que indicou · Origem.
- Abas: Atividade · Crédito (só se a decisão 36 mantiver bancos para condomínio; senão a aba não existe). Sem Conversa, sem Documentos.
- Próximo passo: cadência e reunião valem; não há linha de atendimento da Heloísa. "Simulação do fundo" aparece como ação secundária nas etapas até "Reunião agendada".
- "Mais": Simulação do fundo · Trocar consultor · Excluir.

#### Por perfil

| | Admin | Gerente | Consultor (leads dele) | Marketing |
|---|---|---|---|---|
| Faixa 1: ações | todas | sem Excluir | sem Excluir e sem Trocar consultor | nenhuma |
| Status clicável | sim (fecha e reabre) | sim, menos fechar/reabrir | idem | leitura |
| Próximo passo | com ação se for o dono; senão informativo | idem | com ação | não aparece |
| Abas | 4 | 4 | 4 | só Crédito, com score e cadastro PF (sem pré-análise e sem bancos) |
| Situação: fechamento | banco, valor, comissão | — | — | banco, valor |
| Painel | editável | editável | editável (campos limitados, como hoje) | leitura; Origem sobe para o topo |

As condições são as de hoje em `src/app/(app)/leads/[id]/page.tsx:332-481`; cada bloco muda de lugar junto com a sua condição.

- **Primeira dobra (1440×900):** nome, perfil, status, três ações, seis destaques, próximo passo, Situação, Contato, começo de Imóvel e crédito, compositor e cerca de 8 eventos. (Em 754 px de altura: tudo isso com cerca de 6 eventos.)
- **Meta (UX §5.9)** — resumo, próximo passo e compositor sem rolar: **bate** (o compositor termina em y 364).
- **Componentes:** `PageHeader` (variante ficha), `StatusBadge control`, `PerfilBadge`, `Money`, `ProximoPasso`, `Callout`, `DefinitionList`, `Section`, `Tabs` linha, `LeadAtividade`, `WhatsAppMenu`, `StatusMenu`, `Table` (bancos), `Popover`, `Dialog`.
- **Arquivos:** os de DS §6.3, mais os novos `leads/proximo-passo.tsx`, `lead-atividade.tsx`, `whatsapp-menu.tsx`, `status-menu.tsx`, `status-dialog.tsx`, `lead-action-bar.tsx`, `lead-situacao.tsx`; `lead-proposta-card.tsx` vira diálogo; `mensagens-sugeridas.tsx`, `lead-perfil-card.tsx`, `lead-timeline-tabs.tsx` e `shared/back-button.tsx` deixam de ser usados na ficha; função nova em `src/lib/leads/` para o próximo passo de um lead.

### 3.3 Minha mesa

```
y 68   Minha mesa                                              [Todos|CGI|Condomínio] [Ver de: Nome ▾]   32
y 116  ┌ Agora      │ Hoje       │ Decidir    │ Contatos hoje ┐
       │ ● 0        │ 0          │ 00         │ 0             │                                         56
y 188  ├──────────────────────────── 816 ────────────────────────────┬ 24 ┬──────────── 320 ───────────┤
       │ Agora  3                                                      │    │ Reuniões                 2  │
y 220  │ ┌──────────────────────────────────────────────────────────┐ │    │ hoje 14:00  Nome   [Meet]   │ 32
       │ │ Nome [A1]  R$ 000 mil · Cidade, UF              ○ Novo    │ │    │ qui 16:30   Nome            │
       │ │ ● 1º contato atrasado há 40 min   [Abrir WhatsApp com a mensagem] ▾│    │ ─────────────────────────── │
       │ ├──────────────────────────────────────────────────────────┤ │    │ Pendências                  │
       │ │ Nome       R$ 0 mi · Cidade, UF        ◕ Reunião agendada │ │    │ Sem dono              26 →  │
       │ │ ● Reunião de ontem sem desfecho  [Realizada] [Não aconteceu] ▾│    │ Duplicidades           1 →  │
       │ └──────────────────────────────────────────────────────────┘ │    │ Valores a revisar      1 →  │
       │ Hoje  5 de 7                                      [ver todos] │    │ ─────────────────────────── │
       │ ┌ 5 linhas de 60 ─────────────────────────────────────────┐  │    │ Sem contato há 7+ dias      │
       │ └──────────────────────────────────────────────────────────┘ │    │ 00 leads               →    │
       │ Decidir  5 de 12                                  [ver todos] │    │                             │
```

- **Cabeçalho:** só "Minha mesa", sem ícone e sem saudação. Supervisão: `Callout neutral` de uma linha, sem botões nas linhas.
- **Números:** `StatGroup size="sm"`. "Agora" com ponto vermelho quando há item com prazo estourado. Agora, Hoje e Decidir rolam até o grupo.
- **Fila (816):** grupos de 2.4.2. Agora — novo sem primeiro contato (Perfil A primeiro), reunião de hoje ou sem desfecho há até 7 dias, documentos novos. Hoje — passo de cadência com data até hoje, negociação parada. Decidir — fim de cadência, faxina, primeiro contato atrasado há mais de 2 dias úteis, reunião sem desfecho há mais de 7 dias, alto valor parado.
- **Trilho (320):** Reuniões (todas as futuras; "Entrar no Meet" na de hoje) · Pendências (só admin; cada linha some se for zero) · linha para a lista de leads sem contato há mais de 7 dias. Abaixo de 1100 px o trilho desce para depois da fila.
- **Vazio:** um só, no lugar da fila — "Nada para fazer agora." Os números mostram zero.
- **Primeira dobra (1440×900):** números, 10 linhas da fila e o trilho inteiro. (Em 754 px: 8 linhas com até dois grupos à vista; 7 quando o cabeçalho do terceiro grupo entra.)
- **Meta** — 8 ou mais itens na janela dos prints: **bate, no limite.** Aceito: uma linha mais baixa (52 px) apertaria o botão.
- **Componentes:** `PageHeader`, `Tabs` segmentado, `FilterChip`, `StatGroup`, `QueueGroup`, `QueueRow`, `Section`, `Callout`, `EmptyState`, `StatusMenu`.
- **Arquivos:** `src/app/(app)/minha-mesa/page.tsx`, `src/lib/minha-mesa/queries.ts` (grupos, envelhecimento, contagem real, prévia da mensagem), `mini-placar.tsx` (→ `StatGroup`), novos `queue-group.tsx` e `queue-row.tsx`, `cadencia-actions.tsx`, `quick-actions-toolbar.tsx`, `bloco-proximas-reunioes.tsx`, `bloco-faxina.tsx` (vira fonte do grupo Decidir), `bloco-solicitacoes-score.tsx` (vira linha de Pendências), `filtro-produto.tsx`, `relatorios/consultor-picker.tsx`; saem `bloco-novos-para-mim.tsx`, `bloco-carteira-em-risco.tsx`, `fila-fazer-agora.tsx`, `card-fazer-agora.tsx`.

### 3.4 Leads — lista

Base: DS §6.1. Muda: barra de seções, filtros por perfil, escopo dentro de Status, largura da coluna Status, sem "Ordenar" e "Colunas", ações de linha dentro da célula do nome.

```
y 68   Leads  000                                                                       [+ Novo lead]
y 100  Pipeline ── Sem dono 26 ── Em negociação 5 ── Duplicidades 1                                  36
y 152  [Lista|Kanban] [Buscar nome, CPF, telefone…] [Status: Ativos ▾] [Consultor ▾] [Produto ▾] [＋ Filtro]
y 196  ┌──┬──────────────────┬──────┬───────────────────────┬──────────┬────────────────┬───────────┬─────────┬────────────┬───────┐
       │☐ │ NOME             │PERFIL│ STATUS                │    VALOR │ WHATSAPP       │ CONSULTOR │ ORIGEM  │ ÚLT. CONT. │ CRIADO│ 32
y 228  │☐ │ Nome do lead     │ A1   │ ◔ Aguardando resposta │R$ 000 mil│ (00) 00000-0000│ (AB) Nome │ Origem  │ há 3 dias  │ há 3 d│ 36
       │☐ │ Nome [Condomínio]│      │ ◑ Conversa inicial    │ R$ 0,0 mi│ (00) 00000-0000│ Sem dono  │ Origem  │ ● há 12 d  │ há 6 d│
       │  …                                                                                                                         │
y 856  └ 1–50 de 000                                                                                           ‹ 1 / 3 › ┘ 44
```

- **Larguras (1160):** seleção 36 · Nome flexível (208; mínimo 200) · Perfil 56 · Status **200** · Valor 104 · WhatsApp 132 · Consultor 132 · Origem 104 · Último contato 116 · Criado 72. Consultor não vê a coluna Consultor (o nome fica com 340).
- **Filtro Status:** atalhos "Ativos" (padrão) e "Todos"; grupo "Em andamento" (caixas de seleção); grupo "Encerrados" (Fechado · Perdido · Desqualificado).
- **Filtro Consultor:** "Meus leads", "Sem dono", depois os nomes.
- **"＋ Filtro":** Canal · Fonte · UF · Dispositivo · Valor · Período de criação (e Consultor, para o marketing).
- **Busca com texto:** procura em todos os status e avisa numa linha de 24 px: "Buscando em todos os status · limitar aos ativos".
- **Ordenação:** clique no cabeçalho (Status, Valor, Origem, Último contato, Criado).
- **Atraso:** só a célula "Último contato" muda (ponto + `--danger-fg`). Tooltip diz o motivo.
- **Linha:** inteira clicável; no hover, ícones de WhatsApp e "abrir em nova aba" no fim da célula do nome.
- **Lote:** barra flutuante do DS §5.7 — Trocar consultor · Mudar status · Encerrar · Exportar · Excluir (admin).
- **Seções:** marketing não tem a barra de seções (só existe Pipeline para ela) e ganha uma linha a mais.
- **Primeira dobra (1440×900):** 17 linhas (18 para o marketing). (Em 754 px: 13.) Hoje: 4.
- **Meta** — 10 ou mais linhas: **bate.**
- **Componentes:** `PageHeader` com `tabs`, `Toolbar`, `FilterChip`, `Popover`, `Table`, `StatusBadge inline`, `PerfilBadge`, `Money short`, `Avatar`, `Tooltip`, barra de lote, `EmptyState inline`.
- **Arquivos:** os de DS §6.1, mais `src/lib/validators/lead.ts` e `src/lib/leads/list-leads.ts` (busca em todos os status; filtros `semContatoDias`, `sla`, `acao` usados pelos links de Meu desempenho — F-i2), `sort-picker.tsx` (só no kanban), `saved-views-menu.tsx` (conforme decisão 28).

### 3.5 Leads — kanban

Base: DS §6.2. Muda: barra de seções, largura das colunas, alvos de encerramento, coluna encolhida.

```
y 68   Leads  000 · R$ 00 mi                                                             [+ Novo lead]
y 100  Pipeline ── Sem dono 26 ── Em negociação 5
y 152  [Lista|Kanban] [Buscar…] [Status ▾] [Consultor ▾] [Produto ▾] [＋ Filtro]      [Ordenar: último contato ▾]
y 196  ┌ ○ Novo 00   R$ 0 mi ┐ ┌ ◔ Aguard. resposta 00 ┐ ┌ ◑ Conversa inicial 00 ┐ ┌ ◕ Reunião 0 ┐ ┌ ◕ Aguard. doc. 00 ┐ ┌0┐ ┌0┐   36
y 238  │ ┌─────────────────┐ │ │ ┌───────────────────┐ │                                                              │ │ │ │
       │ │ Nome        [A1]│ │ │ │ Nome              │ │        cartão 84 + 6                                         │D│ │A│
       │ │ R$ 000 mil · UF │ │ │ │ R$ 000 mil · UF   │ │                                                              │o│ │g│
       │ │ há 3 dias   (AB)│ │ │ │ ● 12 dias    (AB) │ │                                                              │c│ │.│
       │ └─────────────────┘ │ │ └───────────────────┘ │                                                              │ │ │ │
y 888  └──── 222–272 ────────┘ └── 12 entre colunas ───┘                                                  44 cada  └─┘ └─┘
                                                                        durante o arrasto: [✓ Fechar] [✕ Perder] [✕ Desqualificar] →
```

- Colunas: só etapas em andamento. Largura flexível de **222** (mínimo) a 272 (máximo); 12 de espaço. Vazia: 44 px (2.4.7).
- O quadro ocupa a altura restante; a página não rola (DS §6.2).
- Cartão: DS §5.9, três linhas. Linha 2: valor · UF · origem (origem sai abaixo de 240 px de coluna). Linha 3: último contato ("sem contato" quando vazio) e avatar; "Sem dono" como círculo tracejado com tooltip.
- A tela lembra, no navegador, a última visão (Lista ou Kanban) de cada pessoa; o item "Leads" do menu abre nela.
- **Primeira dobra (1440×900):** 5 colunas inteiras e 7 cartões por coluna. (Em 754 px: 5 colunas, 5 cartões.) Hoje: 3 colunas e meia, 2 cartões.
- **Meta** — cartões no primeiro terço e 5 ou mais colunas: **bate** (cartões a partir de y 238; 5 colunas a 222 px).
- **Componentes:** `PageHeader` com `tabs`, `Toolbar`, `FilterChip`, coluna e cartão do DS §5.9, `StatusBadge inline`, `StatusMenu`/`StatusDialog`, `Callout neutral` (limite de 500).
- **Arquivos:** os de DS §6.2, mais `status-menu.tsx` e `status-dialog.tsx`.

### 3.6 Sem dono (triagem)

Base: DS §6.5 (tabela). Muda: nome, seção de Leads, colunas Perfil e Heloísa, recorte por idade, "Atribuir" com menu, lote.

```
y 68   Leads  000
y 100  Pipeline ── Sem dono 28 ── Em negociação 5
y 152  [Recentes 3 | Parados há 30+ dias 25 | Todos 28]  [Buscar…] [Produto ▾] [Origem ▾]
y 196  ☐  NOME          PERFIL  CHEGOU   BUSCADO     IMÓVEL      LTV   RENDA      TIPO          LOCAL        HELOÍSA
y 228  ☐  Nome do lead  A2      há 2 d   R$ 000 mil  R$ 000 mil  40%   R$ 00 mil  Apartamento   Cidade, UF   Conversando   [Atribuir ▾] [✕]   36
       ☐  Nome do lead          há 3 m   R$ 000 mil  R$ 000 mil  72%              Casa          Cidade, UF   Sem resposta  [Atribuir ▾] [✕]
       …
       (com seleção)  ▣ 25 selecionados · Atribuir a ▾ · Encerrar ▾ · ✕
```

- **Larguras (1160):** seleção 36 · Nome flexível (180) · Perfil 56 · Chegou 72 · Buscado 104 · Imóvel 104 · LTV 56 · Renda 96 · Tipo 112 · Local 120 · Heloísa 96 · ações 128.
- **Heloísa** (do campo `qualif_whatsapp_status`): vazio → "Não abordou"; mensagem enviada → "Sem resposta"; em andamento, agendando, remarcando → "Conversando"; reunião pelo site → "Reunião marcada"; pausa → "Pediu pausa"; concluída → "Concluída".
- **Ações por linha, sempre visíveis:** "Atribuir ▾" (`tonal sm`; o menu lista os consultores — um clique atribui) e "✕" (ícone com tooltip "Encerrar"; abre o diálogo de motivo).
- **Recorte:** abre em "Recentes" se houver algum; senão em "Todos". Ordem: mais recente primeiro.
- LTV acima de 60% em `--danger-fg`.
- **Vazio:** "Nenhum lead sem dono."
- **Primeira dobra (1440×900):** 17 leads. (Em 754 px: 13.) Hoje: 6.
- **Cliques para limpar os 25 parados:** selecionar todos (1) → Encerrar (2) → motivo (3, 4) → confirmar (5). Hoje: 100.
- **Componentes:** `PageHeader` com `tabs`, `Tabs` segmentado, `Toolbar`, `Table`, `PerfilBadge`, `Money short`, menu, `StatusDialog`, barra de lote.
- **Arquivos:** `src/app/(app)/admin/leads-novos/page.tsx`, `src/components/leads-novos/leads-novos-board.tsx`, `atribuir-dialog.tsx` (vira menu), `src/lib/leads/list-leads-novos.ts` (colunas novas, ordem), `lead-bulk-actions.tsx` (reuso).

### 3.7 Em negociação e Duplicidades

- **Em negociação:** DS §6.6 como está, dentro da barra de seções de Leads. Admin e gerente abrem em "todos os consultores". A linha usa a mesma anatomia de 2.4.2 com uma terceira linha para os bancos. Validar com 3 a 5 negociações reais (o print está vazio). Arquivos: os de DS §6.6.
- **Duplicidades:** tabela (DS §6.12), dentro da barra de seções, só quando há pendência. Na ficha dos leads envolvidos, a faixa de aviso de 3.2. Arquivos: `src/app/(app)/duplicidades/page.tsx`, `src/components/leads/duplicidade-card.tsx`, `src/app/(app)/leads/[id]/page.tsx`.

### 3.8 Novo lead

Base: DS §6.11 (760 px, duas colunas, seções por fio, rodapé fixo). Muda a ordem e o agrupamento.

```
y 68   Leads /  Novo lead
y 112  [Crédito com garantia de imóvel | Crédito para condomínio]
y 160  O essencial
       Nome *                               WhatsApp *
       [                              ]     [(00) 00000-0000               ]
       Valor buscado                        Valor do imóvel
       [R$                            ]     [R$                            ]
       ─────────────────────────────────────────────────────────────────────
       Quem atende                          Origem
       [Eu (Nome)                    ▾]     [Manual                       ▾]
       Parceiro que indicou (opcional)
       [Nenhum                       ▾]
       ─────────────────────────────────────────────────────────────────────
       ▸ Mais dados (opcional)   CPF, renda, e-mail, cidade, imóvel…
       ──────────────────────────── 760 ────────────────────────────────────
       [rodapé fixo]                                          [Cancelar] [Criar lead]
```

- "Quem atende": **Eu** (padrão) · outros consultores · "Distribuir pelas regras de roteamento". Consultor não vê o campo (é sempre ele).
- "Mais dados" abre as seções Pessoa, Contato e Imóvel e crédito do DS §6.11.
- Sem subtítulo; erros com o nome do campo como aparece na tela.
- Condomínio: mesma lógica — essencial (nome do condomínio, WhatsApp do síndico, valor buscado, finalidade), depois o resto recolhido.
- **Primeira dobra:** formulário inteiro no modo essencial, com o rodapé.
- **Componentes:** `PageHeader` com migalha, `Tabs` segmentado, `Section` (uma recolhível), campos do DS §5.13.
- **Arquivos:** `src/app/(app)/leads/novo/page.tsx`, `lead-create-form.tsx`, `lead-condominio-create-form.tsx`, `src/app/api/leads/route.ts` (mensagem de erro).

### 3.9 Parceiros

#### Lista

Base: DS §6.9. Muda: sem o grupo de estatísticas (C19), busca.

```
y 68   Parceiros  00                                                 [Comissões] [+ Novo parceiro]
y 112  [Todos 00 | Triagem 00 | Em andamento 00 | Ativos 00 | Perdidos 0]   [Buscar nome ou empresa…] [Segmento ▾] [Responsável ▾]
y 156  NOME            SEGMENTO              CIDADE/UF     STATUS        RESPONSÁVEL    ÚLT. CONTATO   CRIADO
y 188  Nome            Assessor de invest.   Cidade/UF     Novo          Sem dono                      há 2 d   [Chamar] [Fazer triagem]   36
```

- "Comissões" só para o admin. Aviso de convite em lote: `Callout` de uma linha acima da barra, quando houver.
- Ações "Chamar" e "Fazer triagem" só nas linhas em triagem, sempre visíveis.
- **Primeira dobra (1440×900):** 18 parceiros. Hoje: 4 números, 6 candidatos e nenhuma linha da tabela.
- **Arquivos:** os de DS §6.9; `bloco-parceiros.tsx` deixa de ser usado; busca conforme decisão 33.

#### Ficha do parceiro

Mesma anatomia da ficha do lead, em escala menor.

```
y 48   Parceiros /  Nome  [◔ Em contato ▾]                          [WhatsApp] [Registrar contato] [⋯]   52 fixa
y 100  Segmento     Produtos        Indicações   Responsável    Último contato   Portal
       Imobiliária  CGI, Cond.      0            (AB) Nome ▾    há 3 dias        Contrato assinado
y 168  ├──────────── 344 ────────────┬ 24 ┬─────────────────── 792 ─────────────────────────────┤
       │ Cadastro                 ✎  │    │ Histórico 5   Indicações 0   Portal e contrato   Comissões │
       │ Gestão comercial         ✎  │    │ compositor + histórico                                      │
       │ Acesso ao portal            │    │                                                             │
```

- Abas: Histórico (padrão) · Indicações · Portal e contrato · Comissões (admin). Chave PIX só para o admin, no painel.
- "Mais": Trocar responsável · Convidar para o portal · — · Marcar como perdido.
- **Arquivos:** `src/app/(app)/parceiros/[id]/page.tsx` e `src/components/parceiros/*`.

### 3.10 Relatórios e abas

Base: DS §6.7 e §6.8. Muda: barra de abas, sem "Exportar PDF", Atividades em 7 dias, Google Ads com entrada.

```
y 68   Relatórios                                              Dados de dd/mm, hh:mm  [Atualizar]
y 100  Operação ── Executivo ── Atividades ── Google Ads                                           36
y 152  [Últimos 30 dias ▾] [Produto ▾] [Consultor ▾] [Origem ▾] [UF ▾] [＋ Filtro]
y 196  (aviso de valores a revisar · 36 · só se houver)
y 244  ┌ Leads novos │ Pipeline ativo │ Fechamentos │ Conversão ┐                                  92
y 360  ┌ Funil de conversão ─────────── 568 ┐ ┌ Volume por dia ───────────── 568 ┐                 320
```

| Aba | Endereço | Quem vê | O que muda em relação ao design |
|---|---|---|---|
| Operação | `/relatorios` | admin, gerente, marketing | "últimos 90 dias · de novo a fechado" no lugar de "rolling 90d". |
| Executivo | `/admin/painel-executivo` | admin | Sem "Exportar PDF". Filtros: Período · Comparar com · Produto. |
| Atividades | `/atividades` | admin, gerente | Abre em "Últimos 7 dias"; um só vazio; estatísticas mostram zero. |
| Google Ads | `/relatorios/google-ads` | quem tem Relatórios | Título "Google Ads"; "Mostra até 500 leads"; tabela + exportar. |

- **Primeira dobra (1440×900):** abas, filtros, quatro números e dois gráficos inteiros.
- **Componentes:** `PageHeader` com `tabs`, `FilterChip`, `StatGroup`, `Card` de gráfico, `Callout`, `Table`.
- **Arquivos:** os de DS §6.7 e §6.8, mais `src/lib/atividades/filters.ts` e `tests/atividades.test.ts` (padrão do período).
- **Consultores** (`/admin/consultores`): conforme a decisão 14. Recomendado: redireciona para Meu desempenho. Alternativa: quinta aba "Equipe", abrindo no primeiro consultor.

### 3.11 Meu desempenho

Base: DS §6.7. Muda: links que funcionam, título, seção vinda de Consultores.

```
y 68   Meu desempenho                                                            [Ver de: Nome ▾]
y 112  [Últimos 30 dias ▾] [Origem ▾]
y 156  ┌ Atribuídos │ Pipeline ativo │ Fechamentos │ Conversão ┐                                   92
y 264  ┌ ● Sem contato há 5+ dias  00  Ver lista → │ ● 1º contato atrasado  0 │ Aguardando minha ação  00  Ver lista → ┐   92
y 372  ┌ Reuniões marcadas │ Realizadas │ Não compareceu │ Mensagens │ Ligações │ Decisões │ Encerrados sozinhos ┐      56
y 444  gráficos em duas colunas
```

- Vendo outra pessoa: título "Desempenho de Nome".
- "Ver lista" leva à lista com o filtro correspondente (corrigido — F-i2). O número do cartão e o da lista têm de bater.
- "Esfriando" passa a se chamar "Sem contato há N dias", com o N da decisão 38.
- Se Consultores for fundida: ao ver outra pessoa, entra no fim a seção "Pipeline ativo por etapa" (tabela agrupada por status).
- Marketing não tem o item no menu; o endereço continua.
- **Primeira dobra (1440×900):** filtros, os três grupos de números e o começo dos gráficos.
- **Arquivos:** `src/app/(app)/meu-desempenho/page.tsx`, `src/components/relatorios/saude-cards.tsx`, `disciplina-followup.tsx`, `desempenho-filters.tsx`, `consultor-picker.tsx`.

### 3.12 Configurações

Base: DS §6.10 (navegação interna de 200 px; sem página-índice). Muda: grupos, Auditoria, rótulos.

```
y 68   Configurações
y 112  ┌ EQUIPE ─────────┐   Usuários                                           [Convidar usuário]
       │ Usuários        │   Convide pessoas, mude perfis e desative contas.
       │ Auditoria       │   ┌ conteúdo da subpágina ─────────────────────────────────────────┐
       │ FUNIL           │   │                                                                 │
       │ Status          │   └─────────────────────────────────────────────────────────────────┘
       │ Roteamento      │
       │ Cadências       │
       │ Mensagens       │
       │ SIMULAÇÕES      │
       │ Proposta (CGI)  │
       │ Condomínio      │
       │ INTEGRAÇÕES     │
       │ Origens         │
       │ Google Ads      │
       │ WhatsApp        │
       └──── 200 ────────┘
```

- `/configuracoes` redireciona para `/configuracoes/usuarios`. `/audit` mantém o endereço e mostra a mesma navegação.
- Descrições de uma linha, sem jargão (UX §6.1): Origens — "Canais e fontes dos leads, apelidos de campanha e leads com origem não reconhecida."
- **Componentes:** `PageHeader` com descrição, navegação interna (item da sidebar), `Table`, `Section`, campos.
- **Arquivos:** os de DS §6.10, mais `src/app/(app)/audit/layout.tsx` e `audit/page.tsx`.

### 3.13 Celular (390 px)

```
Ficha                              Minha mesa                         Leads
┌──────────────────────────────┐   ┌──────────────────────────────┐   ┌──────────────────────────────┐
│ ‹ Mesa   Nome do lead    [⋯] │48 │ Minha mesa          (sino)(GM)│48 │ Leads  000          (sino)(GM)│
│ [◔ Aguard. resposta ▾]  [A1] │36 │ Agora 3 · Hoje 7 · Decidir 12 │40 │ [Buscar…]        [Filtros 2] │44
│ R$ 000 mil · LTV 00% · há 3 d│28 │ Agora  3                      │   │ Status: Ativos ✕  Meus ✕     │32
├──────────────────────────────┤   │ ┌──────────────────────────┐ │   │ ┌──────────────────────────┐ │
│ ● 1º contato · vence 12 min  │   │ │ Nome [A1]  R$ 000 mil    │ │   │ │ Nome              [A1]   │ │
│ [Abrir WhatsApp e registrar] │44 │ │ ● 1º contato atrasado    │ │   │ │ R$ 000 mil · ◔ Aguard.…  │ │ 84
├──────────────────────────────┤   │ │ [Abrir WhatsApp c/ msg ] │ │44 │ │ há 3 dias          (AB)  │ │
│ Atividade│Dados│Conversa│Créd│40 │ └──────────────────────────┘ │   │ └──────────────────────────┘ │
│ compositor                   │   │ …                             │   │ …                             │
│ histórico                    │   │ Reuniões · Pendências         │   │                               │
├──────────────────────────────┤   ├──────────────────────────────┤   ├──────────────────────────────┤
│[WhatsApp][Ligar][Contato][St]│56 │ Mesa  Leads  Buscar  Parc. ≡ │56 │ Mesa  Leads  Buscar  Parc. ≡ │
└──────────────────────────────┘   └──────────────────────────────┘   └──────────────────────────────┘
```

- **Base de 14 px** (2.1, D12); campos em 16 px; alvos de ação com 44 px.
- **Ficha:** cabeçalho curto; próximo passo com a ação em largura total; abas com rolagem horizontal na ordem Atividade · Dados · Conversa · Crédito · Documentos; barra de ações (2.4.4) no lugar da navegação inferior.
- **Mesa:** números numa linha de texto; cada item com a ação principal em largura total; trilho depois da fila.
- **Leads:** só lista, em cartões com a anatomia do cartão do kanban; filtros em folha (2.4.11).
- **Navegação inferior:** Mesa · Leads · Buscar · Parceiros · Menu. Marketing continua só com o menu lateral.
- **Diálogos:** folha de baixo (DS §5.14).
- **Só no desktop:** kanban, lote, triagem em lote, Relatórios e Executivo (abrem sem otimização), Configurações, comissões, auditoria, proposta com ajuste de valores.
- **Arquivos:** `src/components/shared/bottom-nav.tsx`, `mobile-nav.tsx`, `src/components/leads/mobile-lead-cards.tsx`, novo `lead-action-bar.tsx`, `shared/toolbar.tsx` (versão de celular), `src/app/globals.css` (base de 14 px abaixo de 768).

### 3.14 Metas de densidade (UX §5.9)

| Tela | Meta, na janela dos prints (1470×754) | Hoje | Especificado | Bate? |
|---|---|---|---|---|
| Lista | 10 ou mais linhas | 4 | 13 (17 em 1440×900) | sim |
| Kanban | cartões no primeiro terço (até y 251) | y ≈ 520 | y 238 | sim |
| Kanban | 5 ou mais colunas | 3,5 | 5 | sim |
| Mesa | 8 ou mais itens | 2,5 | 8 com até dois grupos à vista; 7 com três (10 em 1440×900) | sim, no limite |
| Ficha | resumo, próximo passo e compositor sem rolar | não | compositor termina em y 364 | sim |
| Sem dono | — | 6 | 13 (17 em 1440×900) | — |

---

## 4. Sequência única de implementação

Princípio: primeiro o que muda todas as telas sem tocar nelas (correções, tokens, moldura, primitivos); depois tela a tela, na ordem de uso. Cada fase é um PR; a ficha, dois.

**Condição para começar:** commitar o trabalho pendente (29 arquivos modificados no `git status`, entre eles `src/app/(app)/leads/[id]/page.tsx`, `lead-detail-sections.tsx`, `lead-pre-analise-card.tsx` e `cadencia-actions.tsx`).

| Fase | Objetivo | Horas | Vem de |
|---|---|---|---|
| E0 | Preparação e trava | 3–4 | design F0 |
| E1 | Correções de comportamento | 10–13 | UX fase 0 |
| E2 | Tokens e fonte | 6–8 | design F1 |
| E3 | Moldura e navegação | 12–16 | design F2 + UX fase 1 |
| E4 | Primitivos e componentes novos | 26–34 | design F3 + seção 2.4 |
| E5 | Leads: lista e kanban | 16–22 | design F4 + UX fase 2 |
| E6 | Ficha do lead | 37–48 | design F5 + UX fase 3 |
| E7 | Minha mesa, Sem dono, Em negociação | 25–31 | design F6 + UX fases 4 e 5 |
| E8 | Análises | 16–20 | design F7 + UX fase 6 |
| E9 | Parceiros, Configurações, Novo lead, demais | 19–25 | design F8 + UX fases 5 e 6 |
| E10 | Celular e atalhos | 9–12 | UX fase 7 |
| E11 | Limpeza e trava | 6–8 | design F9 |
| **Total** | | **185–241 h** | soma simples dos dois planos: 215–286 h; 30–45 h eram o mesmo trabalho contado duas vezes |

### E0 — Preparação e trava (3–4 h)

- **Itens:** `data-app="crm"` no layout; capturas de referência das 17 telas e dos portais (claro e escuro); `scripts/check-design.mjs` só contando.
- **Arquivos:** `src/app/(app)/layout.tsx`, novo `scripts/check-design.mjs`.
- **Depende de:** trabalho pendente commitado.
- **Validar:** contagem inicial bate com DS §1.3.
- **Risco:** nenhum.

### E1 — Correções de comportamento (10–13 h)

- **Itens:** (1) busca rápida em todos os status, sem pontuação em telefone e CPF, montada para o marketing — F-d1, F-d3, F-d4; (2) filtros dos links "Ver lista" — F-i2; (3) aba/cartão de conversa só com o robô e o cliente — F-c4; (4) função que traduz eventos da timeline na exibição, com teste — F-e8; (5) trocar consultor sem padrão perigoso, rótulo de "quem atende" no novo lead, placeholder do financiador — F-c11, F-g4, F-c10; (6) Atividades em 7 dias — F-i4; (7) glossário de nomes (UX §6.3) num arquivo de constantes.
- **Arquivos:** `src/components/shared/command-palette.tsx`, `src/app/(app)/layout.tsx`, `src/lib/leads/list-leads.ts`, `src/lib/validators/lead.ts`, `src/app/api/leads/route.ts`, `src/components/relatorios/saude-cards.tsx`, `src/app/(app)/leads/[id]/page.tsx`, `lead-whatsapp-conversa.tsx`, novo `src/lib/leads/timeline-texto.ts` + teste, `lead-timeline.tsx`, `lead-detail-header.tsx`, `lead-create-form.tsx`, `lead-status-dialogs.tsx`, `src/lib/atividades/filters.ts`, `tests/atividades.test.ts`.
- **Depende de:** nada do design; nenhuma decisão.
- **Validar:** buscar um lead perdido pelo nome e por telefone com máscara; clicar "Ver lista" e conferir que o total da lista é o do cartão; abrir um lead com registro manual de WhatsApp e ver que ele não aparece como fala da Heloísa; nenhuma linha da timeline com sublinhado ou identificador.
- **Risco:** não mudar os textos gravados no banco — `src/lib/leads/contato-consultor.ts:23` compara o prefixo "Lead criado manualmente".

### E2 — Tokens e fonte (6–8 h)

- **Itens:** DS §7.1-F1 inteiro. Acréscimo: base de 14 px abaixo de 768 px.
- **Arquivos:** `src/app/globals.css`, `src/app/layout.tsx`.
- **Depende de:** E0; decisões 1 a 5.
- **Validar:** os cinco pontos do DS §7.1-F1 (uma família; diálogo, menu e toast com os tokens novos; nada por trás do cabeçalho; portais idênticos; texto secundário recuado).
- **Risco:** sobrescrita por escopo no Tailwind 4 — testar com um token antes (DS §10).

### E3 — Moldura e navegação (12–16 h)

- **Itens:** sidebar fixa e opaca, cabeçalho de 48, `PageShell`; menu de 6 itens por perfil; prefixos múltiplos para item ativo; `PageHeader` com barra de seções nas áreas Leads, Relatórios e Configurações; contadores (sem dono, em negociação, duplicidades) numa consulta só, com cache curto; navegação inferior nova; lembrar a última visão de Leads; redirecionamento de `/configuracoes`.
- **Arquivos:** `src/app/(app)/layout.tsx`, `src/components/shared/nav-config.ts`, `sidebar.tsx`, `header.tsx`, `user-menu.tsx`, `mobile-nav.tsx`, `bottom-nav.tsx`, `command-palette-trigger.tsx`, `notifications-bell.tsx`, novos `page-shell.tsx` e `page-header.tsx`, e as páginas que recebem a barra de seções.
- **Depende de:** E2; decisões 13 e 15 (e 14 para a aba "Equipe").
- **Validar:** entrar com os três perfis existentes e conferir o menu contra a tabela de 3.1; simular gerente; todos os endereços antigos abrem; rolar a ficha com a sidebar parada.
- **Risco:** hábito do Rodrigo (Kanban e Em negociação saem do menu) — avisar antes; a visão lembrada reduz o impacto. Nenhum teste importa a navegação.

### E4 — Primitivos e componentes novos (26–34 h)

- **Itens:** DS §7.1-F3 (átomos refeitos e os primitivos novos), com os ajustes de 2.2; seletor com rótulo obrigatório (9 usos); e os componentes de 2.4 que servem a mais de uma tela: `StatusMenu` + `StatusDialog`, `QueueGroup` + `QueueRow`, `ProximoPasso` (só a apresentação), `WhatsAppMenu`, barra de ações do celular, migalha com origem, pendência com "Desfazer" (se aprovada), versão de celular da barra de ferramentas.
- **Arquivos:** `src/components/ui/*`, `src/components/shared/*`, `src/components/leads/status-badge.tsx`, `perfil-badge.tsx`, novo `src/lib/status/visual.ts`, e os arquivos novos de 2.4.
- **Depende de:** E2; decisões 6 a 10 e 37 (e 31 para o "Desfazer").
- **Validar:** os pontos do DS §7.1-F3; mudar status pela ficha, pelo kanban, pela mesa e em lote pede os mesmos dados; renomear um status em Configurações muda o nome em todas as telas.
- **Risco:** unificar o diálogo de status mexe em quatro telas de uma vez — manter os diálogos antigos atrás de apelidos até E7.

### E5 — Leads: lista e kanban (16–22 h)

- **Itens:** 3.4 e 3.5.
- **Arquivos:** os de 3.4 e 3.5.
- **Depende de:** E3, E4; decisões 11, 28, 29 e 30.
- **Validar:** contar linhas e colunas contra 3.14; nenhum nome de status truncado; arrastar para "Fechar" abre o diálogo; filtros viram etiquetas e sobrevivem a recarregar; consultor não vê a coluna Consultor; marketing não vê a barra de seções.
- **Risco:** `tests/lead-view.test.ts` se as visões salvas saírem.

### E6 — Ficha do lead (37–48 h)

- **Itens:** 3.2, em dois PRs: (a) cabeçalho, próximo passo, painel com "Situação", aba Atividade, com os demais blocos provisoriamente numa aba "Mais"; (b) abas Conversa, Crédito e Documentos, menu do WhatsApp, proposta em diálogo, condomínio, marketing.
- **Arquivos:** os de 3.2.
- **Depende de:** E4; arquivos da ficha sem alteração pendente; decisões 18 a 23, 36 e 41.
- **Validar:** lead CGI completo, lead CGI recém-criado e lead de condomínio, nos perfis admin, consultor e marketing; "Assumi o atendimento" em lead que não é Perfil A; primeiro contato a partir do sino em 3 cliques; `tests/permissions.test.ts` e `tests/mascaramento.test.ts` passando.
- **Risco:** maior superfície do projeto (cerca de 25 arquivos). Mover cada bloco com a sua condição de perfil. Fazer atrás de uma chave e trocar de uma vez para o Rodrigo.

### E7 — Minha mesa, Sem dono, Em negociação (25–31 h)

- **Itens:** 3.3, 3.6, 3.7.
- **Arquivos:** os de 3.3, 3.6 e DS §6.6.
- **Depende de:** E4; decisões 16, 24 a 27 e 31.
- **Validar:** contagem dos grupos bate com a soma das linhas; item de 72 dias aparece em "Decidir", não em "Agora"; supervisão sem botões; limpar os parados em 5 cliques; `tests/cadencia.test.ts` passando.
- **Risco:** é a home do consultor; mudar ordem e agrupamento no mesmo dia em que muda o visual é muito — entregar depois de uma semana com a ficha nova.

### E8 — Análises (16–20 h)

- **Itens:** 3.10 e 3.11; tema dos gráficos (DS §5.20, §4.12); fusão de Consultores se aprovada; definição única de "sem contato há N dias".
- **Arquivos:** os de DS §6.7 e §6.8.
- **Depende de:** E4; decisões 12, 14, 38 e 40.
- **Validar:** os pontos do DS §7.1-F7; "Ver lista" bate com o número; Atividades abre com dados.
- **Risco:** baixo; 11 acessos em 90 dias.

### E9 — Parceiros, Configurações, Novo lead, demais (19–25 h)

- **Itens:** 3.8, 3.9, 3.12; Auditoria, Perfil, Comissões, Duplicidades, Google Ads com os componentes padrão (DS §6.12).
- **Arquivos:** os de DS §6.9 a §6.12.
- **Depende de:** E4, E5 (tabela); decisões 17 e 33.
- **Validar:** os pontos do DS §7.1-F8; criar um lead só com os 4 campos essenciais; navegação interna nas 10 subpáginas e na Auditoria.
- **Risco:** baixo.

### E10 — Celular e atalhos (9–12 h)

- **Itens:** 3.13; atalhos de UX §7.2 e a lista de atalhos; busca rápida com "Ir para" e "Ações".
- **Arquivos:** os de 3.13; `command-palette.tsx`.
- **Depende de:** E6, E7; decisão 32.
- **Validar:** em 390 px, registrar contato na ficha sem rolar; filtrar a lista pela folha; cada atalho da lista funciona e nenhum dispara dentro de campo de texto.
- **Risco:** atalho de uma letra disparando enquanto se digita — ignorar quando o foco está em campo.

### E11 — Limpeza e trava (6–8 h)

- **Itens:** DS §7.1-F9; remover componentes que saíram (`bloco-novos-para-mim`, `bloco-carteira-em-risco`, `card-fazer-agora`, `fila-fazer-agora`, `lead-timeline-tabs`, `lead-perfil-card`, `mensagens-sugeridas`, `bloco-parceiros`, `illustrations`, e `saved-views-menu` se for o caso).
- **Depende de:** E5 a E10.
- **Validar:** `check-design.mjs` com zero ocorrências e ligado ao `lint`; as telas em claro e escuro, nas três densidades; navegação só por teclado na lista, no kanban e na ficha.

### Primeira entrega e o que pode esperar

- **Mínimo que já muda a percepção: E0 a E3 (31–41 h).** Todas as telas passam a ter uma fonte só, fundo branco, cabeçalho opaco, sidebar fixa e o menu de 6 itens; a busca acha qualquer lead; os três defeitos de comportamento somem. Nenhuma tela foi recomposta ainda.
- **Primeira entrega recomendada: E0 a E5 (73–97 h).** Soma os componentes e a lista e o kanban densos. Se os componentes exclusivos da ficha e da mesa ficarem para E6 e E7, cai para 65–88 h.
- **Segunda entrega: E6 (37–48 h)** — a ficha, que é onde está o maior ganho para o consultor.
- **Terceira: E7 (25–31 h)** — mesa e triagem.
- **Pode esperar:** E8 (análises), E9 (parceiros, configurações, novo lead), a ficha do parceiro, os atalhos de E10 e os portais externos (design F10, sem estimativa). E11 só fecha quando o resto terminar.

---

## 5. Decisões do owner — lista única

Origem entre colchetes: [Dn] plano de design, [UX n] plano de UX §10, [novo] surgiu na reconciliação. **⛔ começo** = trava as fases E2 ou E3. As demais indicam a fase que travam.

### 5.1 Linguagem visual

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 1 | Uma família de fonte (Inter) no CRM [D1] | Sim. | Jakarta no texto e Inter nos números. | **⛔ começo (E2)** |
| 2 | Fundo de trabalho branco; marfim na moldura [D2] | Sim. | Marfim de fundo, conteúdo direto sobre ele, com fios. | **⛔ começo (E2)** |
| 3 | Sem vidro nem desfoque [D3] | Sim. | Desfoque só no véu atrás dos diálogos. | **⛔ começo (E2)** |
| 4 | Botão primário em #3863CC [D7] | Sim. | Azul da marca com rótulo em 14 px e peso 600 (não recomendo). | **⛔ começo (E2)** |
| 5 | Texto base de 13 px no desktop, 14 no celular [D12 + novo] | Sim, com a preferência "Espaçosa" em 14 e revisão depois de uma semana de uso. | Base de 14 px e linha de 40: 15 a 16 linhas na dobra. | **⛔ começo (E2)** |
| 6 | Dourado só como valor (perfil, operação concluída, "CRM") [D4] | Sim. | Um botão dourado: "Fechar operação". | E4 |
| 7 | Status do funil sem cor própria [D5] | Sim, com a coluna de 200 px e reavaliação em duas semanas. | Quatro matizes por fase, só no ícone. | E4 |
| 8 | Estado vazio sem ilustração e sem itálico [D6] | Sim. | Ilustração só em vazio de página inteira. | E4 |
| 9 | Etiqueta de perfil curta ("A1", sem estrela e sem "Perfil") [novo] | Sim nas listas e no kanban; forma longa na ficha. Conferir com o owner, que pediu mais destaque em 29/11. | Manter "Perfil A1" com estrela em todo lugar; a coluna Perfil vai para 96 px. | E4 |

### 5.2 Formatos

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 10 | R$ curto nas listas, inteiro na ficha, centavos só em comissão e parcela [D10] | Sim, com tooltip do valor inteiro. | Valor inteiro sem centavos em toda parte. | E4 |
| 11 | Telefone em formato nacional [D13] | Sim; copiar e abrir usam o número completo. | Manter "+55…", coluna de 160 px. | E5 |
| 12 | "Receita realizada" em dois gráficos [D11] | Sim. | Um gráfico, comissão como rótulo sobre as barras. | E8 |

### 5.3 Navegação e estrutura

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 13 | Menu de 6 itens (admin), 5 (gerente), 4 (consultor), 2 (marketing) [UX 5, 10, 22, 23] — inclui: Kanban e Em negociação como seções de Leads; Auditoria dentro de Configurações; Meu perfil no menu do usuário; marketing sem Meu desempenho | Sim. | Só tirar Kanban e Meu perfil do menu. | **⛔ começo (E3)** |
| 14 | Página Consultores [UX 1 — reabre 28/10] | Fundir em Meu desempenho ("ver de") e redirecionar. | Manter como aba "Equipe" de Relatórios, abrindo no primeiro consultor. | E8 (e a aba em E3) |
| 15 | Painel executivo e Atividades como abas de Relatórios; Atividades abre em 7 dias [UX 4 — reabre 28/10] | Sim; não remover nenhum dos dois. | Deixar os dois itens no menu. | E3 |
| 16 | "Leads novos" vira "Sem dono", com lote; destino dos 25 leads parados há mais de 30 dias [UX 9] | Sim; encerrar os 25 em lote como "Perdido — sem resposta" depois de uma conferida. | Manter a tela e só acrescentar seleção e lote. | E7 |
| 17 | Configurações sem página-índice, abrindo em Usuários [novo] | Sim. | Manter o índice, agrupado. | E9 |

### 5.4 Ficha do lead

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 18 | Estrutura: cabeçalho + "Próximo passo" + painel de dados com "Situação" + abas Atividade · Conversa · Crédito · Documentos [D8 + UX 6] | Sim (seção 3.2). | Manter o empilhamento com os componentes novos e subir as mensagens prontas. | E6 |
| 19 | Campos vazios recolhidos, com o nome dos campos [D9] | Sim. | Mostrar todos, os vazios como "Não informado". | E6 |
| 20 | Mensagem pronta na ficha abre o WhatsApp **e registra o contato**, como a mesa já faz — o que tira a Heloísa do atendimento [UX 11] | Sim, com o rótulo "Abrir WhatsApp e registrar contato" e "Só copiar" ao lado. | Só abrir o WhatsApp com a mensagem; registrar continua manual. | E6 |
| 21 | Canais no registro de contato: de 9 tipos para 4 (WhatsApp · Ligação · Reunião · Outro) [UX 3 — reabre 28/10] | Sim; os tipos antigos continuam no histórico. | Manter os 9, com "Contato" como padrão e os de bastidor em "Mais". | E6 |
| 22 | "Assumi o atendimento" para todo lead CGI com a Heloísa conduzindo, não só Perfil A [novo] | Sim; a rota já aceita. | Só Perfil A, como hoje. | E6 |
| 23 | Edição no próprio campo (aprovada em maio) [UX 15] | Não fazer; edição por seção. 6 edições em 90 dias. | — | E6 |

### 5.5 Minha mesa

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 24 | Fila em grupos Agora · Hoje · Decidir, linha de 60 px [novo] | Sim. | Lista única com o item do design (92 px), ordenada por prazo. | E7 |
| 25 | Retirar os blocos "Novos pra mim" e "Carteira em risco" [UX 7] | Sim; o conteúdo vai para os grupos e para um link. | Mantê-los no trilho, recolhidos. | E7 |
| 26 | Envelhecimento: primeiro contato atrasado há mais de 2 dias úteis e reunião sem desfecho há mais de 7 dias vão para "Decidir" [UX 8] | Sim. | Só ordenar por data dentro do grupo. | E7 |
| 27 | Faxina dentro de "Decidir", não no topo da página [novo] | Sim; a fase de implantação do roteiro passou. | Manter no topo, recolhível. | E7 |

### 5.6 Lista

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 28 | Visões salvas [UX 2 — reabre 28/10] | Tirar da barra; os filtros fixos e os atalhos do filtro Status cobrem. Guardar a tabela 30 dias. | Manter, dentro do "＋ Filtro". | E5 |
| 29 | Interruptores de encerrados passam para dentro do filtro Status [novo] | Sim. | Mantê-los dentro do "＋ Filtro". | E5 |
| 30 | Colunas configuráveis por usuário (§6.5.2) [UX 16] | Não construir agora. | — | E5 |

### 5.7 Funções novas (pequenas)

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 31 | "Desfazer" por 5 segundos em ações de um toque que encerram lead ou registram contato [UX 12] | Sim, pelo menos para encerrar. | Sem desfazer; a busca que acha encerrados já ajuda a reverter. | E4, E7 |
| 32 | "Recentes" na busca rápida, guardados só no navegador [UX 13] | Sim; não é registro no banco. | Não fazer. | E10 |
| 33 | Busca de parceiros na lista e na busca rápida [UX 14] | Sim. | Só o filtro por status. | E9 |
| 34 | Registrar de onde veio cada ação (mesa, ficha, kanban, lote) e o acesso às páginas de análise — nunca a visualização de lead [UX 21] | Sim. | Não medir. | qualquer fase |
| 35 | Preferência "números compactos" do perfil sobra com a decisão 10 [novo] | Remover, depois de conferir se alguém usa. | Manter. | E11 |

### 5.8 Regras de negócio que a tela expõe

| # | Decisão | Recomendação | Alternativa conservadora | Trava |
|---|---|---|---|---|
| 36 | Condomínio: "Bancos e propostas" e a exigência de banco ao mover para "Em negociação" [UX 17] | Não mostrar bancos nem exigir banco em condomínio; "Financiador" sem sugerir nomes de banco. | Manter como está e só trocar o texto do campo. | E6 |
| 37 | Juntar os motivos "Sem retorno após várias tentativas" e "Sem resposta" [UX 18] | Juntar em "Sem resposta". | Manter os dois. | E4 |
| 38 | Quantos dias sem contato é "esfriando" (hoje 3, 5 e 7) [UX 20] | 5 dias em todo lugar, com o nome "Sem contato há 5 dias". | Manter os três e só corrigir o texto que diz 3. | E8 |
| 39 | Gerente tria leads sem dono? [UX 19] | Sim, quando houver gerente (o §5 dá a ele a atribuição). | Só admin. | não trava |
| 40 | Remover o botão desativado "Exportar PDF" do Painel executivo [novo] | Remover. | Manter desativado. | E8 |
| 41 | Aviso de duplicidade de CPF na ficha dos leads envolvidos [novo] | Sim; é dado que já existe. | Só na tela de Duplicidades. | E6 |

### 5.9 O que trava o começo

1. **Commit do trabalho pendente** (não é decisão, é condição).
2. Decisões **1 a 5** — fonte, fundo, vidro, azul do botão, tamanho do texto: travam E2.
3. Decisão **13** — o menu: trava E3.

E1 (correções de comportamento) não depende de nenhuma decisão e pode começar assim que o trabalho pendente for commitado. As decisões 6 a 10 travam E4, que ainda faz parte da primeira entrega.

---

## Anexo — verificado × suposto

**Verificado nesta etapa (li o código):**
- A rota de "Assumi o atendimento" não restringe por perfil do lead (`src/app/api/leads/[id]/perfil-acoes/route.ts`).
- O lead guarda o passo e a próxima data da cadência (`db/schema.ts:209-211`) e existem `cadenciaDoLead` e `prepararMensagemPasso` (`src/lib/cadencia/config.ts`, `render.ts`) — o "Próximo passo" não pede regra nova.
- Os valores de `qualif_whatsapp_status` usados no código: `template_enviado`, `em_andamento`, `agendando`, `remarcando`, `agenda`, `optout`, `concluida`.
- Mensagens do robô levam `metadata.canal = "whatsapp_ia"` em pelo menos parte dos pontos de gravação (`src/app/api/cron/whatsapp-health/route.ts:35-38`, `src/lib/sdr/lembrete.ts:140`).
- A listagem já mostra status encerrado quando ele é filtrado explicitamente (`src/lib/leads/list-leads.ts:123-124`).
- O `CLAUDE.md` §17 registra a coluna "Perfil" na lista como decisão de 29/11.
- O coordenador conferiu no código F-d1, F-i2, F-c4, F-b1, F-i3 e a lista fixa de F-c6.

**Suposto ou não verificado:**
- **Nada foi executado.** Medidas de primeira dobra são contas sobre as medidas do plano de design, não telas renderizadas.
- Se `metadata.canal = "whatsapp_ia"` cobre todas as mensagens antigas do robô, ou se é preciso combinar com "autor vazio" para separar a conversa dos registros manuais.
- Se o nome mais longo de status cabe em 200 px com Inter 13 (conta aproximada de largura de caractere).
- Se 222 px de coluna no kanban acomoda o cartão de três linhas sem truncar o valor (o design desenhou para 272).
- Largura real do menu de mensagens prontas e da linha da fila com rótulos longos ("Abrir WhatsApp com a mensagem").
- Em negociação com dados, ficha do parceiro, ficha de condomínio e editores de Configurações: continuam sem print com dados; os desenhos vêm do código.
- Celular: sem prints; nada medido.
- Uso real de Kanban × Lista, dos filtros e das ações secundárias da fila (Respondeu, Liguei, Adiar, Pular): sem medida — a escolha do que fica visível na linha da fila e do que vai para a expansão é hipótese.
- As horas são ordem de grandeza; E6 é a mais incerta. A sobreposição descontada (30–45 h) é estimativa minha, não soma de itens.
- O perfil gerente não tem usuário; o menu e as permissões dele saíram do código.
