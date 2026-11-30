> **Anexo 3 do [plano de design e experiência do CRM](../plano-design-ux-crm.md).** Auditoria de UX (primeira etapa): problemas por fluxo (códigos F-xx), inventário de funções, texto da interface, atalhos. Entregue pelo agente de UX/UI e reproduzida sem edição. As propostas de estrutura daqui foram revistas no [anexo 1](01-especificacao-final.md), que vale quando divergem. O arquivo `uso-2026-11-30.txt` citado é o [anexo 4](04-numeros-de-uso.md). "Print NN" são capturas de produção de 30/11/2026 (perfil admin); não foram versionadas porque mostram dados de clientes.

> **Errata de 30/11/2026.** F-d1 e o item (1) da fase E1 afirmam que o ⌘K não encontra leads perdidos, desqualificados e fechados. Não procede: o ⌘K chama `/api/leads`, que tem consulta própria e não esconde encerrados. O filtro que esconde encerrados está na busca da **lista** (`src/lib/leads/list-leads.ts:126-138`), e é lá que a correção vale ("693 de 817" é o número de leads encerrados, não de leads fora do ⌘K). Continuam valendo F-d3 (o botão aparece para o marketing e não abre) e F-d4 (telefone e CPF comparados com texto cru).

# Plano de UX — CRM Credios (etapa A)

> 30/11/2026 · auditoria de UX e proposta de estrutura. Nada foi alterado no repositório.
> Fontes: código em `main` (com alterações locais não commitadas), números de uso de `uso-2026-11-30.txt`, 17 prints de produção (perfil admin), `docs/plano-enxugar-crm.md`, `docs/REDESIGN_PLAN.md` e `CLAUDE.md`.
> Convenção: `arquivo:linha` aponta para o repositório. "Print NN" aponta para a pasta `telas/`. Onde digo "interface", a capacidade continua existindo; onde digo "capacidade", algo deixa de existir.

## Resumo em uma página

O CRM tem as funções certas e a ordem errada. O que o consultor faz dezenas de vezes por dia (falar com o lead, registrar o contato, mudar o status) está espalhado; o que quase ninguém usa ocupa o primeiro nível.

1. **A ficha do lead é uma pilha de 13 a 18 cartões de mesmo peso.** A mensagem pronta para o primeiro contato é o último cartão da página (`src/app/(app)/leads/[id]/page.tsx:451-464`). Pela Minha mesa o primeiro contato custa 1 clique; pela ficha custa 6 cliques e duas rolagens longas. E todo aviso (sino, e-mail, WhatsApp ao consultor) leva para a ficha.
2. **O menu do admin tem 14 itens para 6 destinos reais.** Quatro itens são vistas da mesma lista de leads; cinco são análises que se sobrepõem.
3. **A busca rápida (⌘K) não encontra 85% dos leads** (693 de 817): ela herda o filtro que esconde perdidos, desqualificados e fechados (`src/lib/leads/list-leads.ts:126-138`).
4. **A fila "Fazer agora" é uma lista plana cortada em 30** (`src/lib/minha-mesa/queries.ts:226`), com um "1º contato AGORA" de 72 dias e uma reunião de setembro no topo (print 01). A página pode empilhar até 100 cartões.
5. **A triagem não tem ação em lote**: 26 leads sem dono em "novo", 25 há mais de 30 dias, 4 cliques por lead.

O caminho proposto é consolidar a interface, quase sem remover capacidade: 14 itens de menu viram 6; a ficha ganha cabeçalho fixo, um bloco "Próximo passo" e abas; a fila ganha grupos; a triagem ganha lote. Nenhuma URL muda na primeira fase.

---

## 1. Quem usa e para quê

### 1.1 O que os números dizem

| Perfil | Pessoas | Ações em 30 dias | Última ação | Leitura |
|---|---|---|---|---|
| Consultor | 1 (Rodrigo) | 165 | 27/11 | 79% das ações humanas. É o usuário para quem a tela precisa ser rápida. |
| Admin / sócio | 1 (Gabriel) | 45 (42 sem os 3 acessos de hoje, feitos para tirar os prints) | 30/11 | Atende leads próprios e administra. |
| Marketing | 1 (Kaylane) | 0 | 31/08 | Sem uso há 3 meses. |
| Gerente | 0 | — | — | Perfil previsto, sem usuário. |

Ações que realmente acontecem (30 dias / 90 dias / total):

| Ação | 30d | 90d | Total | Onde nasce |
|---|---|---|---|---|
| Mudar status | 114 | 188 | 1.542 | ficha, kanban, mesa, lote (origem não medida) |
| Registrar contato (`contato`) | 49 | 88 | 896 | botão "Último contato", mesa |
| WhatsApp registrado à mão (`whatsapp_enviado` com autor) | 10 | 12 | 425 | mesa (1 toque) |
| Atribuir / reatribuir | 13 | 31 | 415 | só o admin |
| Desfecho de reunião | 5 | 26 | 61 | mesa, ficha |
| Excluir lead | 5 | 5 | 158 | só o admin |
| Editar dados do lead | 4 | 6 | 156 | ficha |
| Gerar proposta em PDF | 0 | 4 | 58 | ficha |
| Negociação bancária (linhas novas) | 3 | 5 | 113 | ficha |
| Anotação | 1 | 2 | 69 | ficha, mesa |
| Consultar score | 1 | 1 | 17 | ficha (admin) |
| Criar lead à mão | 1 | 1 | 9 | /leads/novo |

Tipos de interação no seletor da ficha que nunca foram usados por uma pessoa: `contato_banco`, `analise_credito_solicitada`, `vistoria_realizada`, `documento_recebido` (não aparecem na tabela "Interações humanas por tipo"). `ligacao`: 35 no total, a última em 12/08. `email`: 8, a última em 17/07.

Acessos a análises em 90 dias, descontados os 3 de hoje (prints): Relatórios 11 (admin) e 0 (marketing, último em 24/08); Meu desempenho 1 (admin) e 5 (consultor, último em 05/10); Painel executivo 0.

### 1.2 Consultor (Rodrigo)

Dia de trabalho: abre a Minha mesa, resolve os cartões (WhatsApp com mensagem pronta, ligação, desfecho de reunião), abre a ficha quando precisa de contexto, registra o contato, muda o status, acompanha documentos que chegam pelo WhatsApp/portal, gera proposta quando a conversa avança. Fala com o cliente pelo WhatsApp comercial próprio, fora do CRM, e precisa registrar (regra do §16: sem registro, a Heloísa continua atendendo).

Tarefas mais frequentes, em ordem:
1. Fazer o primeiro contato de um lead novo (prazo: 30 min; 15 min no Perfil A).
2. Executar o passo do dia da cadência (mensagem ou ligação).
3. Registrar contato feito por fora ("Último contato").
4. Mudar o status.
5. Registrar desfecho de reunião (realizada / não aconteceu).
6. Ler a conversa da Heloísa e a qualificação antes de falar com o cliente.
7. Conferir documentos e a pré-análise; atualizar o andamento nos bancos.
8. Gerar proposta ou simulação.

### 1.3 Admin / sócio (Gabriel)

Faz tudo o que o consultor faz com a carteira dele (Perfil A1 e regra "AR") e ainda:
1. Tria o que ficou sem dono e reatribui (13 atribuições em 30 dias).
2. Fecha leads (fechar e reabrir é só dele) e exclui lixo (5 exclusões em 30 dias).
3. Acompanha o Rodrigo (hoje há 5 portas para isso, ver 2.9).
4. Olha os relatórios (11 acessos em 90 dias).
5. Cuida de parceiros (8 candidatos novos e 8 interações em 30 dias).
6. Ajusta regras de roteamento (3 regras criadas ou alteradas em novembro), cadências, mensagens.
7. Consulta score (ação paga, só ele).

### 1.4 Marketing (Kaylane)

Quando usa: Relatórios (33 acessos no total), lista de leads filtrada por canal e fonte, exportação, auditoria de Google Ads. Vê score, renda e cadastro do bureau; não vê timeline, conversa, documentos, bancos nem proposta (§5). Home é `/leads`. Não usa há três meses, então a prioridade aqui é não quebrar nada e tirar o que não é dela (ver 3.2).

### 1.5 Gerente (não existe)

Pelo código: vê todos os leads, atribui, enxerga Relatórios e Atividades, espia a mesa e o desempenho de outro consultor em leitura. Não vê comissão, banco aprovador nem valor liberado. A página de triagem é só do admin (`src/app/(app)/admin/leads-novos/page.tsx:21`), embora o §5 dê ao gerente o direito de atribuir. Proponho a navegação dele em 3.2 e deixo a divergência como decisão (10, item 19).

---

## 2. Problemas por fluxo

Cada item tem um código (F-a1, F-b2…) para o plano de implementação referenciar.

### 2.1 (a) Lead novo chega → primeiro contato

Caminho de hoje pela ficha (o caminho de quem clica no sino, no e-mail ou no WhatsApp de aviso):

| Passo | Clique |
|---|---|
| Sino → lead | 2 |
| Rolar até o fim da coluna esquerda (o cartão "Playbook de mensagens" é o último) | rolagem |
| Abrir o modelo → "Copiar mensagem" | 2 |
| Voltar ao topo → "WhatsApp" | rolagem + 1 |
| Colar e enviar no WhatsApp, voltar ao CRM | — |
| "Último contato" | 1 |

Total: 6 cliques, 2 rolagens longas, 1 colar. Pela Minha mesa a mesma tarefa é 1 clique ("Abrir WhatsApp com a mensagem pronta" registra, monta a mensagem e abre a conversa: `src/components/minha-mesa/cadencia-actions.tsx:163-179`).

- **F-a1.** A ação de primeiro contato não existe na ficha. O cabeçalho tem "WhatsApp" (abre a conversa vazia e não registra nada, `src/components/leads/lead-detail-header.tsx:198-208`) e os modelos só copiam (`src/components/leads/mensagens-sugeridas.tsx:103`).
- **F-a2.** Os avisos levam para a ficha, não para a mesa: dos 16 links que o servidor monta para e-mails e avisos, 11 apontam para `/leads/:id` e 1 para a mesa; o sino também abre a ficha (`src/components/shared/notifications-bell.tsx:185-186`).
- **F-a3.** Não dá para saber, na ficha, quem está atendendo. O botão "Assumi o atendimento" só existe no cartão do Perfil A (`src/app/(app)/leads/[id]/page.tsx:332-340`, `src/components/leads/lead-perfil-card.tsx:62-66`). Nos demais leads a única pista é um evento na timeline que começa com "Bot cedeu a vez:" (`src/lib/whatsapp/handoff.ts:104`).
- **F-a4.** O mesmo lead novo aparece em três lugares da mesa: placar "Novos 24h", cartão na fila e bloco "Novos pra mim" (`src/app/(app)/minha-mesa/page.tsx:125-152`).
- **F-a5.** O alerta de primeiro contato não envelhece. O print 01 mostra "SLA estourado · sem 1º contato há 72d" com a instrução "Faça o 1º contato AGORA". A consulta não tem limite de idade (`src/lib/minha-mesa/queries.ts:428-458`). Depois de dois meses isso é uma decisão ("ainda vale?"), não uma urgência.
- **F-a6.** O sino só conhece "lead novo" (`src/components/shared/notifications-bell.tsx:48-50`). Documento recebido, cliente que respondeu e reunião marcada chegam por e-mail ou WhatsApp, não pelo sino. Não proponho ampliar agora; só ajustar o rótulo para não prometer "notificações" em geral.
- Retorno ao usuário: bom na mesa (toast e o cartão some). Risco: o toque registra contato mesmo que a mensagem não seja enviada, e contato registrado tira a Heloísa do atendimento (§16). Não há como desfazer (10, item 12).

### 2.2 (b) Trabalhar a fila da Minha mesa

Ordem da página hoje: placar de 4 números → aviso de duplicidade (admin) → solicitações de score (admin) → próximas reuniões → faxina (até 20) → fazer agora (até 30) → novos pra mim (até 20) + carteira em risco (até 30).

- **F-b1.** "30 itens" é um teto, não uma contagem (`queries.ts:226`). Não aparece "30 de N".
- **F-b2.** Lista plana, sem grupos. A ordem é por nota fixa (`queries.ts:114-122`): reunião sem desfecho (100) fica acima de tudo, mesmo a de 11/09 (print 01).
- **F-b3.** Sete motivos, sete cores de borda (`src/components/minha-mesa/card-fazer-agora.tsx:24-35`), todos os cartões com altura parecida (150 a 170 px no print 01). Trinta cartões dão umas seis telas de rolagem.
- **F-b4.** O cartão não mostra contexto. Para decidir entre "Perdido — sem resposta" e "Manter +7d" é preciso abrir a ficha. Só o cartão da faxina traz o último registro (`src/components/minha-mesa/bloco-faxina.tsx:98-103`).
- **F-b5.** "Carteira em risco" lista até 30 leads sem nenhum botão (`src/components/minha-mesa/bloco-carteira-em-risco.tsx`). O próprio código diz que a cadência substituiu esse conceito (`queries.ts:175-176`); o bloco ficou.
- **F-b6.** Três números diferentes para "o que eu preciso fazer": fila 30 (print 01), "Aguardando minha ação" 46 e "Esfriando" 73 em Meu desempenho (print 14). Nenhum fecha com o outro.
- **F-b7.** Encerrar é 1 clique sem confirmação e sem volta fácil: "Perdido — sem resposta" (`cadencia-actions.tsx:327-331`) e "Perdido" na faxina (`bloco-faxina.tsx:135-149`). O lead some da mesa, some da lista (perdidos ficam ocultos) e a busca rápida não o encontra (F-d1).
- **F-b8.** A faxina foi criada para secar em dois dias (`bloco-faxina.tsx:14-16`) e continua na página. Não sei quantos itens restam (ver 11.4).
- **F-b9.** Abrir a ficha a partir de um cartão ora troca de página (nome do lead), ora abre outra aba ("Abrir documentos", `cadencia-actions.tsx:123`).
- **F-b10.** Até cinco botões por cartão de cadência: principal, "Abrir sem a mensagem", "Respondeu", "Adiar 1d", "Pular" (`cadencia-actions.tsx:263-279`, `363-393`).
- **F-b11.** A mensagem "pronta" não aparece antes do clique. O consultor confia no escuro.
- Estados: carregamento tem esqueleto (`minha-mesa/loading.tsx`); vazio está bom ("Tudo limpo por aqui"); erro é sempre "Não deu certo" (10 ocorrências).

### 2.3 (c) Registrar contato e mudar status

- **F-c1.** Registrar contato tem quatro entradas com regras diferentes: botão "Último contato" no cabeçalho (1 clique, tipo genérico), formulário da timeline (tipo + texto), toque na mesa, barra de ações de Em negociação. Os números mostram quem ganhou: `contato` genérico com 896 registros.
- **F-c2.** O botão "Último contato" usa o ícone de três pontos (`lead-detail-header.tsx:219`), que em qualquer outro lugar significa "menu".
- **F-c3.** O seletor "Tipo" da timeline tem 9 opções em 2 grupos (`src/components/leads/lead-timeline.tsx:131-159`); 4 nunca foram usadas e 2 morreram em julho/agosto. O valor padrão, "whatsapp", é gravado como `whatsapp_recebido` (`lead-timeline.tsx:248`).
- **F-c4.** Por causa disso, o cartão "Conversa no WhatsApp" mistura a conversa real da Heloísa com registros manuais: tudo que é `whatsapp_enviado` aparece como balão "Heloísa" e tudo que é `whatsapp_recebido` como balão "Cliente" (`src/components/leads/lead-whatsapp-conversa.tsx:52,71`), e a consulta não separa por autor (`leads/[id]/page.tsx:589-594`). O registro "Mensagem pré-pronta enviada pelo WhatsApp (Mesa)." vira fala da Heloísa; a anotação do consultor vira fala do cliente. Há 425 + 88 registros manuais desses tipos.
- **F-c5.** As mesmas mensagens aparecem duas vezes na ficha: na timeline e no cartão de conversa (prints 07 e 08).
- **F-c6.** Mudar status tem seis implementações: menu do cabeçalho (`lead-detail-header.tsx:245-289`), arrastar no kanban (com um diálogo de bancos próprio, `src/components/leads/lead-kanban.tsx:527`), diálogo rápido da mesa com lista fixa de 7 status (`src/components/minha-mesa/mudar-status-quick-dialog.tsx:36-44`, sem "Aguardando cadastro" e sem status criados pelo admin), ações em lote, triagem e decisões de cadência. Cada uma pede coisas diferentes: o cabeçalho e o kanban exigem banco ao mover para "Documentação enviada" ou "Em negociação"; o diálogo rápido não.
- **F-c7.** Nomes de status vêm de dois lugares: da configuração do admin (cabeçalho, kanban) e de uma lista fixa `STATUS_LEAD_LABEL` (13 arquivos: selo, filtro, busca, lote, toasts). Se o admin renomear um status em Configurações, metade da interface continua com o nome antigo.
- **F-c8.** O menu "Mudar status" rotula os grupos como "Não-terminais" e "Terminais" (`lead-detail-header.tsx:257,267`).
- **F-c9.** Fechar pede valor liberado e comissão em campo numérico cru (`src/components/leads/lead-status-dialogs.tsx:144-164`): R$ 1.250.000,00 se digita `1250000`, sem separador. É o número mais importante do sistema. O mesmo vale para todos os campos de dinheiro (edição da ficha, novo lead, filtros).
- **F-c10.** No fechamento de condomínio o campo "Financiador" sugere "Ex: Itaú, Santander…" (`lead-status-dialogs.tsx:135`), contra a decisão de que condomínio é crédito próprio (§14).
- **F-c11.** Reatribuir abre com "Pool não-atribuído" já selecionado (`lead-detail-header.tsx:551`). Quem confirma sem escolher devolve o lead para a triagem.
- **F-c12.** "Excluir" fica no primeiro nível do cabeçalho, ao lado de "Mudar status" (`lead-detail-header.tsx:293-303`). A confirmação por digitação existe e é boa; o lugar é que está errado.
- **F-c13.** Dois motivos de perda dizem o mesmo: "Sem retorno após várias tentativas" e "Sem resposta" (`src/lib/constants.ts:86-87`).

### 2.4 (d) Achar um lead

- **F-d1.** A busca rápida chama `/api/leads?q=…&pageSize=10` (`src/components/shared/command-palette.tsx:74-77`) e herda o padrão de esconder perdido, desqualificado e fechado. Hoje isso tira 693 de 817 leads do alcance. Procurar um cliente antigo devolve "Nenhum lead encontrado".
- **F-d2.** O campo diz "Buscar leads, ações…" (`src/components/shared/command-palette-trigger.tsx:30`) e não há ações nem navegação: só leads, a partir de 2 letras, sem recentes.
- **F-d3.** Para o marketing o botão de busca aparece no cabeçalho (`src/components/shared/header.tsx:38-40`), mas o componente da busca não é montado para esse perfil (`src/app/(app)/layout.tsx:74-79`). O clique não faz nada.
- **F-d4.** A busca compara texto cru (`list-leads.ts:165-181`). Telefone digitado com parênteses ou sem +55, e CPF com ou sem pontos, podem não casar com o que está gravado (ver 11.3).
- **F-d5.** Lista: busca + 9 filtros + 2 chaves sempre abertos ocupam cerca de 250 px (`src/components/leads/lead-filters.tsx:141-311`); cabem 4 linhas na primeira dobra (print 02). No celular os 9 controles empilham em uma coluna antes do primeiro lead (`lead-filters.tsx:152`).
- **F-d6.** O total de leads só aparece no rodapé (`src/components/leads/lead-list.tsx:340-349`).
- **F-d7.** Só o nome é clicável; a linha não (`lead-list.tsx:117-125`). Não se ordena clicando no cabeçalho da coluna; há um seletor separado.
- **F-d8.** Três triângulos de alerta com significados diferentes (valores suspeitos, primeiro contato atrasado, esfriando), explicados só em `aria-label`, sem texto ao passar o mouse (`lead-list.tsx:99-116`).
- **F-d9.** O consultor vê o filtro "Consultor", que para ele não filtra nada, e filtros de marketing (Canal, Fonte, Dispositivo).
- **F-d10.** Kanban: o mesmo bloco de filtros empurra os cartões para a metade da tela (print 03). Cada status ativo vira uma coluna de 288 px (`lead-kanban.tsx:416-436`, `631`) — até 11, com 3 e meia visíveis no print 03; as três de encerramento ficam sempre montadas e quase sempre vazias; duas etapas ativas têm zero lead hoje (Documentação enviada, Aguardando cadastro). O filtro "Status" continua disponível dentro do kanban, onde as colunas já são o status.
- **F-d11.** Visões salvas: 1 registro desde junho. Ocupam um botão permanente na barra.
- **F-d12.** Lista e Kanban são dois itens de menu e também um alternador na própria tela (`src/components/leads/view-toggle.tsx`).

### 2.5 (e) Usar a ficha do lead

Ordem real da coluna esquerda para um lead CGI visto pelo admin (`leads/[id]/page.tsx:332-464`): Perfil A · Informações pessoais · Contato · Cônjuge · Parceria · Parceiro que indicou · Imóvel e crédito · Endereço do imóvel · Qualificação por WhatsApp · Score · Cadastro PF · Conversa no WhatsApp · Bancos e propostas · Pré-análise · Documentos · Origem · Gerar proposta · Playbook de mensagens. De 13 a 18 cartões, conforme o que existe.

- **F-e1.** A ordem é a mesma para qualquer etapa. Num lead novo, "Endereço do imóvel" (5 campos vazios) vem antes da conversa da Heloísa; num lead em negociação, "Bancos e propostas" fica na terceira tela.
- **F-e2.** Cartões cheios de traço. No print 06, "Informações pessoais" tem 4 de 5 campos vazios; no print 07, "Imóvel e crédito" tem 6 de 10 e "Endereço do imóvel" 5 de 5.
- **F-e3.** Não há resumo. Valor do imóvel, LTV, renda, cidade e origem — o que se quer ver em dois segundos — estão em cartões diferentes; o LTV só aparece dentro de "Gerar proposta" (print 09).
- **F-e4.** Cinco botões "Editar", um por cartão de dados (`src/components/leads/lead-editable-card.tsx:92-96`), para uma ação que aconteceu 6 vezes em 90 dias.
- **F-e5.** "Parceiro que indicou" é um cartão com seletor e botão "Salvar" em todo lead visto pelo admin (print 07), embora indicação seja exceção (1 lead criado pelo portal do parceiro na história; não levantei quantos têm parceiro marcado à mão). Há ainda um segundo cartão, "Parceria", para o mesmo assunto (`leads/[id]/page.tsx:352-361`).
- **F-e6.** "Gerar proposta" é um formulário sempre aberto no fim da página; "Simulação do fundo" é um botão no cabeçalho que abre diálogo. Duas ações irmãs com padrões opostos.
- **F-e7.** A coluna direita (timeline) termina cedo e deixa um vazio de várias telas ao lado da pilha (prints 07 a 09). No celular é o contrário: a timeline, onde se registra contato, só aparece depois de todos os cartões (a grade só vira duas colunas em telas largas, `leads/[id]/page.tsx:327`).
- **F-e8.** A timeline mostra texto interno: "Status alterado de novo para aguardando_resposta" (print 06, origem em `src/app/api/leads/[id]/status/route.ts:131`), "Lead atribuído (de pool para 697810d6-…)" (print 07, `src/app/api/leads/[id]/atribuicao/route.ts:95`), "Lead criado via webhook (pool_default)" (print 07, `src/app/api/webhooks/lead/route.ts:1014`).
- **F-e9.** A linha do tempo e as anotações são abas ("Contatos & Acontecimentos" × "Anotações", `src/components/leads/lead-timeline-tabs.tsx:53`); a conversa é um cartão na outra coluna. Três lugares para ler o histórico.
- **F-e10.** A ficha não mostra o passo da cadência. As ações de cadência só existem na mesa (`CadenciaActions` é usado só em `card-fazer-agora.tsx`). Quem chega pela lista não sabe o que o roteiro manda fazer hoje.
- **F-e11.** A ficha não avisa de duplicidade de CPF. A única entrada para `/duplicidades` é uma faixa na mesa do admin (`minha-mesa/page.tsx:127-137`).
- **F-e12.** "Atribuído a …" é uma linha solta entre o cabeçalho e os cartões (`leads/[id]/page.tsx:569-574`).
- **F-e13.** Condomínio: aparece "Bancos e propostas" e o diálogo de bancos ao mover para "Em negociação" (`lead-detail-header.tsx:119-122` não olha o produto). Ver 10, item 17.
- **F-e14.** Marketing vê um cartão grande "Timeline restrita" ocupando a coluna direita inteira (`leads/[id]/page.tsx:923-936`).
- **F-e15.** O redesign de maio aprovou "abas + cabeçalho + edição no próprio campo" para a ficha (`docs/REDESIGN_PLAN.md:579-601`, decisão 3 em `:1105`). Não foi feito; a pilha cresceu de 3 para até 18 cartões.

### 2.6 (f) Triagem do que ficou sem dono

- **F-f1.** A página lista 28 leads (print 05): 26 em "novo" e 2 em "aguardando resposta". Vinte e cinco têm mais de 30 dias e 6 mais de 90. O título diz "Leads novos".
- **F-f2.** Atribuir são 4 cliques por lead: "Qualificar" → abrir seletor → escolher → "Atribuir" (`src/components/leads-novos/atribuir-dialog.tsx`). Desqualificar, outros 4. Não há seleção nem lote: limpar os 25 parados exige 100 cliques.
- **F-f3.** O lote já existe, só que em outra tela: na lista de leads, filtro "Sem consultor (pool)" + selecionar + "Encerrar" (`src/components/leads/lead-bulk-actions.tsx`). A triagem não aponta para lá.
- **F-f4.** Cartões em três colunas com 5 dados cada cabem 6 por tela (print 05). Falta o que decide: Perfil A1/A2, LTV, se a Heloísa conversou, e por que o lead ficou sem dono.
- **F-f5.** O botão diz "Qualificar", mas a ação é atribuir. "Qualificado" não é um status.
- **F-f6.** Ordem: mais antigo primeiro (`src/lib/leads/list-leads-novos.ts:56`). Com o acúmulo, quem chegou hoje fica no fim da página.

### 2.7 (g) Criar lead à mão

Nove leads manuais na história, 1 em 90 dias. Tela de baixa frequência; basta arrumar texto, ordem e padrões.

- **F-g1.** Subtítulo: "Para ingestão automática, use o webhook em POST /api/webhooks/lead" (`src/app/(app)/leads/novo/page.tsx:68-75`, print 17).
- **F-g2.** Quatro blocos com 20 campos, todos abertos; só Nome e WhatsApp são obrigatórios.
- **F-g3.** WhatsApp sugere "+5547999999999" (`src/components/leads/lead-create-form.tsx:258`), embora o servidor normalize qualquer formato.
- **F-g4.** "Atribuir ao consultor" mostra "Pool não-atribuído" como padrão (`lead-create-form.tsx:419`), mas, se ficar em branco, o servidor aplica as regras de roteamento (`src/app/api/leads/route.ts:150-158`). O rótulo descreve um comportamento que não acontece. O §6.3 pede que o padrão seja quem está criando.
- **F-g5.** Erro de validação chega com nome interno do campo ("valorCreditoCentavos: …", `api/leads/route.ts:118-124`).
- Condomínio: formulário próprio (`lead-condominio-create-form.tsx`, 445 linhas). Não auditei campo a campo (11.3).

### 2.8 (h) Parceiros

- **F-h1.** 58 parceiros, sem busca por nome. A tabela carrega até 200 (`src/app/(app)/parceiros/page.tsx:72-91`).
- **F-h2.** O número grande diz 39 aguardando triagem; o bloco de triagem mostra 10 (`src/lib/parceiros/mesa.ts:40`), sem "ver todos".
- **F-h3.** Duas fileiras fazem a mesma coisa: os 4 cartões de número são links de filtro (`parceiros/page.tsx:100-105`) e logo abaixo há uma fileira de filtros por status (`:160-184`).
- **F-h4.** "Comissões" é um botão discreto ao lado de "Novo parceiro" (`:121-136`). Hoje há 0 comissões lançadas.
- **F-h5.** A ficha do parceiro (`parceiros/[id]/page.tsx`, 479 linhas) repete o padrão de pilha: cadastro, gestão comercial, acesso ao portal, contratos, convite, indicações, comissões, registrar contato, histórico.

### 2.9 (i) Análises

Para a pergunta "como o Rodrigo está indo?" o admin tem cinco portas: Minha mesa com "ver de", Meu desempenho com "ver de", Consultores, Atividades com filtro de consultor e a seção "Performance por consultor" de Relatórios.

- **F-i1.** Consultores abre vazia e pede uma escolha (print 16, `src/app/(app)/admin/consultores/page.tsx:68-80`). Depois de escolher, mostra os mesmos 4 números e os mesmos 3 cartões de saúde de Meu desempenho (`consultores/page.tsx:146-179` × `meu-desempenho/page.tsx:168-219`) e um link "Ver desempenho completo →" para lá (`:136-141`). O que tem de próprio é a lista de leads ativos por status, que é o kanban filtrado por consultor.
- **F-i2.** Os links "Ver lista →" dos cartões Esfriando, SLA atrasado e Aguardando minha ação levam a `/leads` com parâmetros que a lista não conhece (`src/components/relatorios/saude-cards.tsx:39-67`; `src/lib/validators/lead.ts:190-244` não tem `ultimoContato`, `sla` nem `acao`). O cartão diz 73; a lista aberta mostra todos os leads ativos do consultor.
- **F-i3.** "Esfriando" tem três definições: 3 dias no texto de Relatórios (`relatorios/page.tsx:533`) e no §6.8, 5 dias na consulta e na lista (`src/lib/reports/queries.ts:1918-1919`, `src/lib/formatters/date.ts:61-66`), 7 dias na mesa (`minha-mesa/queries.ts:766`).
- **F-i4.** Atividades abre em "hoje" (`src/lib/atividades/filters.ts:21`) e por isso quase sempre vazia, com duas mensagens de vazio empilhadas (print 15; `atividades-kpi-cards.tsx:28-32` e `atividades-timeline.tsx:93-100`).
- **F-i5.** Painel executivo tem um botão "Exportar PDF" desativado com a dica "Em breve" (`admin/painel-executivo/page.tsx:127-129`). No print 11 uma seção falhou com "KPIs executivos indisponível" e a instrução é recarregar a página (`src/components/relatorios/render-section.tsx:63-68`); não há botão de tentar de novo.
- **F-i6.** A auditoria de Google Ads (`/relatorios/google-ads`), exigida pelo §6.9 e pelo critério de aceite 10, não tem nenhum link na interface. Só se chega digitando o endereço. A página não restringe perfil (cada um vê os leads que já pode ver); o subtítulo fala em "Cap defensivo de 500 leads".
- **F-i7.** Marketing vê "Meu desempenho" no menu (`src/components/shared/nav-config.ts:72`), uma tela de carteira própria que ela não tem: 1 acesso na história.
- **F-i8.** Relatórios tem 10 seções em sequência e 6 filtros em duas linhas (print 10), sem índice.

### 2.10 (j) Configurações

- **F-j1.** Dez cartões iguais numa grade, em ordem de criação (`src/app/(app)/configuracoes/page.tsx:11-82`). Dois não são configuração e sim acompanhamento: "Conversões Google Ads" e "Saúde do WhatsApp".
- **F-j2.** Não há navegação entre as subpáginas; só "Status do funil" tem link de volta (`configuracoes/status/page.tsx:21`).
- **F-j3.** Texto técnico: "Catálogo de fontes (channel × source), aliases e quarantine" (`configuracoes/page.tsx:65`); "Chave (snake_case)" (`src/components/configuracoes/status-config-list.tsx:376`); "Round-robin entre um grupo", "Deixar no pool" (`src/components/configuracoes/action-editor.tsx:47-48`).
- **F-j4.** Auditoria é item próprio no menu, ao lado de Configurações.
- Não auditei o fluxo interno de cada editor (11.3).

### 2.11 (k) Notificações e alertas

- **F-k1.** O sino cobre só leads novos das últimas 24 horas. O rótulo acessível diz "Notificações".
- **F-k2.** Alertas dentro das telas usam triângulos sem legenda (F-d8) e bordas coloridas (F-b3).
- **F-k3.** Avisos administrativos estão espalhados: duplicidade na mesa, valores suspeitos em Relatórios e na ficha, solicitações de score na mesa, leads sem dono no menu.

---

## 3. Navegação proposta

### 3.1 Decisões, uma a uma

| Pergunta | Decisão | Por quê |
|---|---|---|
| Leads × Kanban como itens separados? | Um item, "Leads". O alternador Lista/Kanban já existe na tela. A tela lembra a última vista de cada pessoa (preferência local do navegador). | Mesmo conjunto de dados, mesmos filtros (F-d12). Lembrar a vista evita quebrar o hábito de quem entra direto pelo Kanban. |
| Onde vive "Leads novos"? | Dentro de Leads, como seção "Sem dono (n)", para admin. O item do menu mostra o número. | É uma vista de leads; hoje ocupa o segundo lugar do menu com 25 de 26 itens parados há mais de um mês (F-f1). |
| Onde vive "Em negociação"? | Dentro de Leads, como seção "Em negociação (n)". | 5 leads nessa etapa hoje; 3 movimentos em bancos em 30 dias. Continua existindo, com a mesma tela. |
| Onde vive "Duplicidades"? | Dentro de Leads, seção visível só quando há pendência (admin e gerente), mais um aviso na ficha dos leads envolvidos. | 1 aberta, 11 resolvidas; hoje só se chega por uma faixa na mesa (F-e11). |
| Quantos destinos de análise? | Dois no menu: "Meu desempenho" (pessoal) e "Relatórios" (da operação), este com abas: Operação · Executivo · Atividades · Google Ads. | Cinco itens para duas perguntas (F-i1). As páginas e os endereços continuam. |
| Consultores | Recomendo fundir em Meu desempenho ("ver de"). Alternativa: manter como aba "Equipe" de Relatórios, já abrindo no primeiro consultor. | F-i1. Reverte uma decisão de 28/10 — ver 10, item 1. |
| Parceiros e Comissões | Parceiros continua item de menu. Comissões vira aba dentro de Parceiros (admin). | F-h4. |
| Configurações | Um item. Índice em 4 grupos e navegação lateral entre as subpáginas. Auditoria entra aqui. | F-j1, F-j2, F-j4. |
| Meu perfil | Sai do menu lateral; já está no menu do usuário (`src/components/shared/user-menu.tsx:82-85`). | Duplicado. |

### 3.2 Menu por perfil

Sem rótulos de grupo: com até 6 itens eles não ajudam. Um divisor separa trabalho de gestão.

| | Admin | Gerente | Consultor | Marketing |
|---|---|---|---|---|
| Minha mesa | sim (home) | sim (home) | sim (home) | — |
| Leads | sim, com contador "sem dono" | sim | sim | sim (home) |
| Parceiros | sim | sim | sim | — |
| Meu desempenho | sim | sim | sim | — (sai do menu) |
| — divisor — | | | | |
| Relatórios | sim (4 abas) | sim (Operação, Atividades) | — | sim (Operação, Google Ads) |
| Configurações | sim (inclui Auditoria) | — | — | — |
| **Itens hoje → proposto** | **14 → 6** | **9 → 5** | **7 → 4** | **5 → 2** |

Seções dentro de "Leads" (barra logo abaixo do título):

| Seção | Endereço (não muda) | Admin | Gerente | Consultor | Marketing |
|---|---|---|---|---|---|
| Pipeline (lista ou kanban) | `/leads`, `/leads/kanban` | sim | sim | sim | sim |
| Sem dono (n) | `/admin/leads-novos` | sim | conforme decisão 19 | — | — |
| Em negociação (n) | `/negociacoes` | sim (abre em "todos") | sim | sim (os dele) | — |
| Duplicidades (n) | `/duplicidades` | só se n > 0 | só se n > 0 | — | — |

Seções dentro de "Parceiros": Parceiros (`/parceiros`) · Comissões (`/parceiros/comissoes`, admin).

Abas de "Relatórios": Operação (`/relatorios`) · Executivo (`/admin/painel-executivo`, admin) · Atividades (`/atividades`, admin e gerente) · Google Ads (`/relatorios/google-ads`, admin e marketing).

Grupos de "Configurações":

| Grupo | Páginas |
|---|---|
| Equipe e acesso | Usuários · Auditoria (`/audit`) |
| Funil e atendimento | Status do funil · Regras de distribuição (roteamento) · Cadências · Mensagens prontas |
| Propostas e simulações | Faixas da proposta (CGI) · Simulação de condomínio |
| Origens e integrações | Origens dos leads (tracking) · Conversões Google Ads · WhatsApp e Heloísa |

### 3.3 Endereços antigos

Na primeira fase nenhuma página muda de endereço: o que muda é o menu e a barra de seções. Links salvos, e-mails já enviados e o botão do aviso por WhatsApp continuam funcionando.

| Endereço | O que acontece |
|---|---|
| `/leads/kanban` | Continua. Sai do menu; chega-se pelo alternador ou porque a tela lembrou a vista. |
| `/admin/leads-novos` | Continua, agora dentro da área Leads, com lote. Se a fusão com a lista for aprovada depois, redireciona para `/leads?consultorId=__none__`. |
| `/negociacoes` | Continua, dentro da área Leads. |
| `/duplicidades` | Continua, dentro da área Leads. |
| `/admin/painel-executivo`, `/atividades`, `/relatorios/google-ads` | Continuam, com a barra de abas de Relatórios; o menu marca "Relatórios" como ativo. |
| `/admin/consultores` | Se a fusão for aprovada: redireciona para `/meu-desempenho?consultor=<id>` (ou `/meu-desempenho` sem id). Senão, continua como aba "Equipe". |
| `/audit` | Continua, com link no índice de Configurações. |
| `/perfil` | Continua, pelo menu do usuário. |
| `/parceiros/comissoes` | Continua, como aba. |

Implementação: `NavItem` precisa aceitar mais de um prefixo para marcar o item ativo (`src/components/shared/nav-config.ts`, `sidebar.tsx:19-22`), e as áreas ganham um componente comum de barra de seções.

---

## 4. Inventário de funções com veredito

Vereditos: **manter** · **simplificar** · **fundir** · **esconder** (sai do menu, código fica) · **remover**. A coluna "Muda" diz se é interface (I) ou capacidade (C). Itens marcados com (D) dependem do owner e estão detalhados na seção 10.

### 4.1 Telas

| Tela | Linhas (página + componentes) | Veredito | Muda | Evidência |
|---|---|---|---|---|
| Minha mesa `/minha-mesa` | 167 + 1.856 (+1.121 de consultas) | manter, simplificar | I | Home do consultor; 79% das ações vêm dele. |
| Leads — lista `/leads` | 60 + 371 + 444 (filtros) | manter, simplificar | I | F-d5 a F-d9. |
| Leads — kanban `/leads/kanban` | 69 + 712 + 194 | manter; sai do menu | I | F-d12; uso não medido. |
| Sem dono `/admin/leads-novos` | 54 + 281 + 150 | fundir na área Leads; ganhar lote | I | 25 de 26 parados há mais de 30 dias; 4 cliques por lead. |
| Em negociação `/negociacoes` | 86 + 253 + 56 | manter; sai do menu | I | 5 leads; 3 movimentos em 30 dias; pico de 34 em julho. |
| Duplicidades `/duplicidades` | 80 + 120 | manter; seção condicional | I | 1 aberta, 11 resolvidas; sem entrada no menu. |
| Novo lead `/leads/novo` | 111 + 492 + 445 | simplificar | I | 9 usos na história. |
| Ficha do lead `/leads/[id]` | 1.028 + 1.007 + 609 + ~4.800 em cartões e diálogos | reestruturar | I | F-e1 a F-e15. |
| Parceiros `/parceiros` | 252 + 2.015 | manter, simplificar | I | F-h1 a F-h3. |
| Ficha do parceiro `/parceiros/[id]` | 479 | simplificar (depois) | I | F-h5. |
| Comissões `/parceiros/comissoes` | 180 + 173 | manter; vira aba | I | 0 comissões lançadas; fora de questão remover. |
| Meu desempenho `/meu-desempenho` | 259 | manter; corrigir links; sai do menu do marketing | I | F-i2, F-i7. |
| Relatórios `/relatorios` | 563 | manter | I | 11 acessos em 90 dias. |
| Painel executivo | 403 + ~900 | manter; vira aba (D) | I | 0 acessos reais em 90 dias; 86 no total; decisão de 28/10 de manter. |
| Atividades `/atividades` | 59 + 687 | manter; vira aba; abrir em 7 dias (D) | I | F-i4; decisão de 28/10 de manter. |
| Consultores `/admin/consultores` | 296 + 74 | fundir em Meu desempenho (D) | I | F-i1. |
| Auditoria Google Ads `/relatorios/google-ads` | 32 + 211 | manter; ganhar entrada (aba) | I | F-i6. |
| Configurações (10 subpáginas) | 1.633 + 3.692 | manter; agrupar | I | F-j1, F-j2. |
| Auditoria `/audit` | 96 | manter; entra em Configurações | I | F-j4. |
| Meu perfil `/perfil` | 111 | manter; sai do menu lateral | I | Já está no menu do usuário. |

### 4.2 Blocos e funções dentro das telas

| Função | Onde | Veredito | Muda | Evidência |
|---|---|---|---|---|
| Placar de 4 números | mesa | simplificar: vira a contagem dos grupos da fila | I | "Novos 24h" repete a fila (F-a4); "Pipeline ativo" é resultado, não tarefa. |
| Bloco "Novos pra mim" | mesa (101 linhas) | fundir na fila (grupo "Agora") (D) | I | Mesmos leads do cartão `novo_hoje` (F-a4). |
| Bloco "Carteira em risco" | mesa (73 linhas) | fundir: vira link para a lista filtrada (D) | I | Lista sem ação; o código diz que a cadência substituiu (F-b5). |
| Bloco "Faxina" | mesa (158 linhas) | manter; entra no grupo "Decidir" | I | F-b8; falta o número de itens restantes. |
| Bloco "Próximas reuniões" | mesa (95 linhas) | manter | — | 9 reuniões em 30 dias. |
| Bloco "Solicitações de score" | mesa (132 linhas) | manter | — | 1 solicitação na história; decisão de 28/10 de manter; custo visual baixo. |
| Aviso de duplicidade | mesa | fundir em "Pendências do admin" (uma linha com contadores) | I | F-k3. |
| Filtros da lista | lista e kanban | simplificar: recolhidos | I | F-d5. |
| Visões salvas | lista e kanban (315 linhas, 2 rotas, 1 tabela) | esconder ou trocar por atalhos fixos (D) | I ou C | 1 registro desde 03/06. |
| Ações em lote | lista (763 linhas) | manter; levar para "Sem dono" | I | É o que resolve a triagem (F-f3). |
| Seletor "Ordenar por" | lista e kanban (116 linhas) | simplificar: na lista, ordenar pelo cabeçalho | I | F-d7. |
| Colunas de encerramento | kanban | simplificar: zonas de soltar, não colunas | I | F-d10. |
| Botão "Último contato" | ficha | manter; renomear "Registrar contato" | I | 896 registros: é a ação mais usada depois de mudar status. |
| Botão "Email" (copiar) | ficha | fundir em "Mais ações" | I | Ação secundária. |
| Botão "Excluir" | ficha | manter; vai para "Mais ações" | I | 5 usos em 30 dias, só admin (F-c12). |
| Botão "Reatribuir" | ficha | manter; vai para o nome do consultor e "Mais ações" | I | 13 em 30 dias, só admin (F-c11). |
| "Simulação do fundo" | ficha | manter; "Mais ações" e "Próximo passo" | I | 4 no total; fora de questão remover. |
| Cartão "Gerar proposta" | ficha (246 linhas) | manter; vira ação com diálogo | I | 4 em 90 dias; fora de questão remover (F-e6). |
| Cartão "Playbook de mensagens" | ficha (202 linhas) | fundir no botão WhatsApp e no "Próximo passo" | I | F-a1. |
| Cartão "Perfil A" | ficha (71 linhas) | fundir no cabeçalho e no "Próximo passo" | I | F-a3. |
| Cartões Pessoais, Contato, Cônjuge, Imóvel e crédito, Endereço | ficha | fundir na aba "Dados" + resumo | I | F-e2 a F-e4. |
| Cartões "Parceria" e "Parceiro que indicou" | ficha | fundir em uma linha do resumo + "Mais ações" | I | F-e5. |
| Cartão "Qualificação por WhatsApp" | ficha | fundir no resumo e na aba "Conversa" | I | — |
| Cartão "Conversa no WhatsApp" | ficha (93 linhas) | manter; vira aba; corrigir quem falou | I | F-c4, F-c5. |
| Score e Cadastro PF | ficha (295 + 219) | manter; aba "Crédito"; uma linha no resumo | I | Direct Data: decisão de manter. |
| Solicitar score (consultor) | ficha | manter | — | 1 uso; decisão de 28/10; não vale reabrir. |
| Bancos e propostas | ficha (248 + 115) | manter; aba "Crédito"; primário a partir de "Documentação enviada" | I | 113 linhas; 3 em 30 dias. |
| Pré-análise e Documentos | ficha (215 + 188) | manter; aba "Documentos" | I | 7 documentos em 30 dias; 1 pré-análise. |
| "Enviar por e-mail" o link do portal | ficha | simplificar: dentro de "Mais ações" | I | 1 envio na história; "Copiar link" 19, o último em 31/08. |
| Origem | ficha | manter; seção da aba "Dados" (aba própria para marketing) | I | Sob demanda para quem atende. |
| Abas "Contatos & Acontecimentos" × "Anotações" | ficha | fundir em uma coluna "Atividade" com filtro | I | F-e9; 2 anotações em 90 dias. |
| Tipos de interação no seletor | ficha | simplificar: 4 opções (D) | I | 4 tipos sem uso, 2 mortos (F-c3); decisão de 28/10 de manter. |
| Seis formas de mudar status | ficha, kanban, mesa, lote, triagem | fundir em um componente | I | F-c6, F-c7. |
| Busca rápida ⌘K | global (146 linhas) | simplificar e corrigir | I | F-d1 a F-d3. |
| Sino | global (238 linhas) | manter; ajustar rótulo | I | F-k1. |
| Botão "Exportar PDF" desativado | painel executivo | remover | I | Controle morto (F-i5). |
| Navegação inferior do celular | global (85 linhas) | simplificar | I | Ver seção 8. |

Nada nesta tabela remove capacidade, exceto visões salvas se o owner escolher a opção de troca.

---

## 5. Estrutura de cada tela

O desenho (cores, tipografia, componentes) é do plano de design. Aqui fica o que é informação primária, secundária e sob demanda, e a ordem.

### 5.1 Ficha do lead

A ficha responde, nesta ordem: quem é e em que pé está; o que eu faço agora; o que já aconteceu; e, só se eu pedir, todos os dados.

**A. Cabeçalho fixo (acompanha a rolagem)**

- Linha 1: voltar · nome · selo de perfil (A1/A2) · selo de produto se não for CGI · status (clicar abre "Mudar status") · consultor (admin e gerente: clicar abre "Trocar consultor").
- Linha 2, "fatos": valor buscado · valor do imóvel e tipo · LTV · cidade/UF · renda · origem · criado há · último contato há. Só campos que já existem. Campo vazio não aparece.
- Ações de primeiro nível, sempre as mesmas três: **WhatsApp** (com seta: "Abrir conversa" e a lista de mensagens prontas do status) · **Registrar contato** · **Mudar status**.
- Menu "Mais ações": Ligar · Copiar telefone · Copiar e-mail · Gerar proposta em PDF (CGI) · Simulação do fundo · Link do portal de documentos (copiar / enviar por e-mail) · Trocar consultor · Definir parceiro que indicou · Consultar score (admin) · separador · Excluir lead (admin).

O cabeçalho não muda com a etapa: a posição dos botões vira memória muscular. O que muda com a etapa é o bloco seguinte.

**B. Bloco "Próximo passo" (um só, logo abaixo do cabeçalho)**

É a mesma lógica que monta o cartão da mesa, aplicada a um lead. Mostra uma coisa por vez, na ordem de prioridade:

| Situação | Conteúdo | Ação principal |
|---|---|---|
| Reunião passou sem desfecho | "Reunião de terça, 10h — aconteceu?" | Realizada · Não aconteceu (já existe: `reuniao-desfecho-banner.tsx`) |
| Novo, sem contato do consultor | prazo do primeiro contato; se a Heloísa está conduzindo, diz isso | Abrir WhatsApp com a mensagem pronta · Assumi o atendimento |
| Passo de cadência vencido ou de hoje | "Passo 2 de 5 — ligação" + prévia da mensagem | a mesma ação do cartão da mesa |
| Documentos novos | "3 documentos novos" | Ver documentos · Revisei, dei retorno |
| Reunião marcada (futura) | data, hora, link | Entrar no Meet |
| Valores suspeitos (admin, gerente) | o aviso que já existe | Está correto · Corrigir |
| Possível duplicidade de CPF | "Mesmo CPF de outro lead" | Ver os dois |
| Encerrado | motivo, quem, quando | Reabrir (fechado: só admin) |
| Nada pendente | "Sem pendência. Próximo passo em dd/mm." | — |

Para todo lead CGI o bloco diz quem atende: "Heloísa conduzindo" ou "Com <consultor> desde dd/mm". Hoje isso só existe para o Perfil A (F-a3).

**C. Corpo em duas colunas**

Esquerda (maior): abas. Direita (menor, fixa na tela, com rolagem própria): Atividade.

| Aba | Conteúdo | Quem vê | Aberta por padrão quando |
|---|---|---|---|
| Resumo | Operação (valores, LTV, saldo devedor, imóvel, objetivo) · Pessoa (renda, ocupação, estado civil, CPF, contatos) · Qualificação da Heloísa (5 respostas) · Sinais em uma linha cada: score, pré-análise, documentos (x de y), bancos, reunião, parceiro. Campos vazios viram uma linha: "Faltam: CPF, estado civil — completar". | todos | padrão geral; encerrados |
| Conversa | Conversa da Heloísa com o cliente, como chat. Registros manuais do consultor aparecem como marcadores, não como falas (F-c4). | não marketing | novo, aguardando resposta, conversa inicial, reunião agendada — se houver conversa |
| Documentos | Lista dos essenciais (recebido / faltando) · arquivos · link do portal · pré-análise de crédito | não marketing; só CGI | aguardando documentação |
| Crédito | Score e cadastro PF · bancos e propostas · dados do fechamento (conforme o perfil, §5) | score e cadastro: todos; bancos: não marketing | documentação enviada, aguardando cadastro, em negociação |
| Dados | Todos os campos editáveis em seções (pessoais, contato, cônjuge, imóvel e crédito, endereço, parceiro) e, no fim, origem (leitura). Edição por seção, como hoje. | todos (marketing: leitura; para marketing a origem sobe para o topo) | — |

Condomínio: Resumo · Dados (condomínio, síndico, contato, operação, financeiro, assembleia). Sem Conversa (a Heloísa não atende condomínio), sem Documentos (o portal é do CGI), sem score. A "Simulação do fundo" aparece no "Próximo passo" nas etapas iniciais. Bancos: ver 10, item 17.

Marketing: sem coluna de Atividade; as abas usam a largura toda e uma linha discreta diz que o histórico é restrito.

**D. O que é primário em cada etapa**

| Etapa | Primário (sem rolar) | Secundário (uma aba ou um clique) | Sob demanda |
|---|---|---|---|
| Novo | próximo passo com prazo; quem atende; conversa e qualificação; valores, LTV, renda; perfil | origem; score | endereço, cônjuge, bancos, documentos |
| Aguardando resposta / Conversa inicial | passo da cadência; último contato; qualificação | gerar proposta ou simulação; conversa | dados completos |
| Reunião agendada | data e link; desfecho; score (consultado ao agendar) | qualificação; simulação enviada | documentos |
| Aguardando documentação | o que falta; link do portal; passo da cadência | pré-análise quando completa | bancos |
| Documentação enviada / Aguardando cadastro / Em negociação | bancos (status e pendência por banco); pré-análise | documentos (ZIP); contato da semana | origem |
| Fechado | dados do fechamento, conforme o perfil | comissão do parceiro (admin) | resto |
| Perdido / Desqualificado | motivo, quem, quando; reabrir | conversa | resto |

**E. Coluna "Atividade": timeline, conversa e anotações**

- No topo, um campo e dois botões: **Registrar contato** (texto opcional; um seletor pequeno de canal: WhatsApp · Ligação · Reunião · Outro; "Cliente atendeu" quando for ligação) e **Salvar anotação**. A diferença importa: anotação não conta como contato e não tira a Heloísa (§16).
- Anotações ficam fixas no topo da lista (são referência, não acontecimento) e continuam editáveis.
- Abaixo, um fluxo único com filtro: Tudo · Contatos · Sistema. Padrão: contatos e anotações; eventos de sistema seguidos viram uma linha ("3 atualizações do sistema") que se abre.
- A conversa da Heloísa não entra mensagem por mensagem: vira um item ("Conversa com a Heloísa · 12 mensagens · ver") que leva à aba Conversa.
- Eventos de sistema com texto de gente (seção 6.1). Separadores por dia.

**F. Edição**

Mantém a edição por seção dentro de "Dados". Não recomendo a edição no próprio campo aprovada em maio: 6 edições em 90 dias não pagam o custo (10, item 15). Campos de dinheiro com máscara em reais.

### 5.2 Minha mesa

**Estrutura**

1. Título, saudação, filtro de produto, "ver de" (admin e gerente).
2. Faixa de contagem, que também é o índice: **Agora (n) · Hoje (n) · Decidir (n) · Reuniões (n)**. Texto pequeno ao lado: "8 contatos hoje". "Pipeline ativo" em reais sai daqui (está em Meu desempenho).
3. Para o admin, uma linha "Pendências": sem dono (n) · duplicidades (n) · valores a revisar (n) · solicitações de score (n). Cada número é um link. Some se tudo for zero.
4. Grupos, nesta ordem, cada um recolhível, mostrando 5 itens e "ver mais n":

| Grupo | O que entra | De onde vem hoje |
|---|---|---|
| Agora | lead novo sem primeiro contato (Perfil A primeiro, com prazo); reunião de hoje ou que passou há até 7 dias sem desfecho; documentos novos | fila (`sla_estourado`, `novo_hoje`, `reuniao_sem_desfecho`, `docs_novos`), "Novos pra mim" |
| Hoje | passo de cadência com data até hoje; negociação parada | fila (`cadencia`, `negociacao_parada`) |
| Decidir | fim de cadência (perder ou manter); faxina; primeiro contato atrasado há mais de 2 dias úteis; reunião sem desfecho há mais de 7 dias; alto valor parado | fila (`cadencia` de decisão, `alto_valor_parado`), bloco Faxina, itens envelhecidos |
| Reuniões | próximas reuniões | bloco atual |

5. "Novos pra mim" e "Carteira em risco" deixam de ser blocos. No rodapé fica um link: "Leads sem contato há mais de 7 dias (n) → ver na lista".

**A fila de 30 ajuda ou paralisa?** Paralisa. Não pelo número, e sim porque os 30 são iguais: mesma altura, sem grupos, com itens de setembro no topo. Com grupos e linhas compactas, 30 itens cabem em duas telas e o consultor sabe por onde começar.

**Cartão**

- Recolhido, uma linha: nome · selo de perfil · valor · motivo em texto ("1º contato atrasado há 2 dias", "Passo 2 de 5 · ligação") · **uma** ação principal · menu.
- Aberto: última interação, prévia da mensagem que será enviada e as ações secundárias (Abrir sem a mensagem · Respondeu · Adiar 1 dia · Pular · Abrir ficha).
- Um toque só: abrir WhatsApp com a mensagem; liguei, atendeu; não atendeu; reunião realizada; não aconteceu; revisei os documentos; retomar cadência.
- Encerrar continua em 1 toque, com "Desfazer" no aviso por alguns segundos (10, item 12). Sem isso, pelo menos a busca precisa achar o lead encerrado (F-d1).
- O título do grupo mostra a contagem real: "Agora · 5 de 12".
- Abrir ficha sempre do mesmo jeito (mesma aba).

### 5.3 Lista e Kanban

**Barra única, uma linha**

Busca · chips de escopo (**Ativos** · Fechados · Perdidos e desqualificados; para admin e gerente também **Meus** · Todos) · Lista/Kanban · **Filtros (n)** · Novo lead.

- Os dois interruptores "Mostrar perdidos / desqualificados" e "Mostrar fechados" viram os chips de escopo.
- "Filtros" abre um painel com os 9 controles atuais. Filtros ativos aparecem como etiquetas removíveis na barra. Consultor não vê "Consultor"; Canal, Fonte e Dispositivo ficam em "Mais filtros" para quem não é marketing nem admin.
- Quando há texto na busca, ela procura em todos os status e mostra o selo de status no resultado. Procurar é "achar", não "navegar".
- Visões salvas: ver 10, item 2. Opção conservadora: "Salvar estes filtros" dentro do painel de filtros.

**Tabela**

- Contagem no topo ("124 leads").
- Colunas padrão: Nome (com selos de perfil, produto e alertas) · Status · Valor buscado · Consultor (admin, gerente, marketing) · Último contato · Criado. WhatsApp vira um ícone na linha, não um número em duas linhas. Origem fica para marketing e admin. A coluna Perfil some: o selo vai para o nome.
- A linha inteira abre a ficha. Ordenar pelo cabeçalho.
- Alertas com texto ao passar o mouse e um só desenho por tipo.
- Barra de lote fixa embaixo quando há seleção.
- Colunas configuráveis por usuário (§6.5.2) não existem hoje; não recomendo construir (10, item 16).

**Kanban**

- Sem o filtro "Status".
- Só as etapas em andamento como colunas (8 na lista padrão de status). Fechar, perder e desqualificar aparecem como zonas de soltar enquanto se arrasta.
- Coluna sem lead encolhe para uma faixa com o nome.
- Cartão: nome · valor · selo de perfil · último contato · iniciais do consultor (quando se vê mais de um). Origem e UF saem do cartão para quem não é marketing.
- A ordem das etapas precisa ser a mesma em todo lugar: hoje o kanban usa a configuração do admin e a tela Consultores tem uma lista própria (`consultores/page.tsx:283-292`).

### 5.4 Sem dono (triagem)

- Lista densa em vez de cartões. Colunas: nome · perfil · valor buscado · imóvel · LTV · renda · tipo de imóvel · cidade/UF · origem · chegou há · Heloísa (sem resposta / conversando / qualificou).
- Por linha: **Atribuir** (abre a lista de consultores; 1 clique no nome) e **Encerrar** (abre os motivos).
- Seleção e lote: "Atribuir selecionados a…" e "Encerrar selecionados", reaproveitando o que a lista já tem.
- Dois grupos: "Chegaram nos últimos 7 dias" em cima; "Parados há mais de 30 dias (25)" embaixo, recolhido, com "Selecionar todos".
- Uma frase diz por que o lead está ali ("nenhuma regra de distribuição se aplicou").
- "Qualificar" vira "Atribuir". Título: "Sem dono".

### 5.5 Novo lead

- Sem a frase do webhook.
- Produto primeiro (como hoje).
- Bloco 1, o essencial: nome, WhatsApp, valor buscado, valor do imóvel.
- Bloco 2, recolhido, "Mais dados (opcional)": CPF, estado civil, ocupação, renda, e-mail, cidade/UF, objetivo, tipo e situação do imóvel, tipo de pessoa.
- Bloco 3: origem, parceiro que indicou e "Quem atende": **Eu** (padrão, como pede o §6.3) · outro consultor · "Distribuir pelas regras".
- WhatsApp aceita "(47) 99999-9999". Dinheiro com máscara.
- Erros com o nome do campo em português.
- Entrada também pela busca rápida ("Novo lead").

### 5.6 Parceiros

- Barra de seções: Parceiros · Comissões (admin).
- Uma fileira só de contadores que filtram (hoje são duas: F-h3).
- Busca por nome e empresa (10, item 14).
- Bloco de triagem com "ver todos (39)".
- Ficha do parceiro: mesmo padrão da ficha do lead, em escala menor — cabeçalho com status e responsável, abas (Cadastro · Portal e contrato · Indicações · Comissões, só admin) e coluna de histórico com "Registrar contato". Prioridade baixa.

### 5.7 Relatórios e análises

- Barra de abas: Operação · Executivo · Atividades · Google Ads.
- Operação: filtros em uma linha (valor mínimo e máximo em "Mais filtros"); índice das 10 seções no topo; o aviso de valores suspeitos em uma linha.
- Executivo: sem o botão morto; seção que falha ganha "Tentar de novo".
- Atividades: abre em "Últimos 7 dias"; um só estado vazio.
- Meu desempenho: links "Ver lista" funcionando (F-i2); quando o admin vê outra pessoa, o título vira "Desempenho de <nome>"; se Consultores for fundida, entra aqui a seção "Pipeline ativo por etapa".
- Uma definição de "esfriando" para o sistema todo (10, item 20).

### 5.8 Configurações

- Índice em 4 grupos (3.2), com a descrição de cada item em linguagem simples.
- Navegação lateral fixa dentro da área, para ir de uma subpágina a outra sem voltar ao índice.
- Auditoria entra no grupo "Equipe e acesso".

### 5.9 O que o plano de design precisa cobrir (para a etapa B)

Para a estrutura acima funcionar, o plano visual precisa definir: cabeçalho de página com barra de seções; barra de filtros recolhível com etiquetas; abas; cabeçalho fixo da ficha com a linha de fatos; o bloco "Próximo passo" (o elemento de maior peso da ficha); linha compacta de fila com expansão; grupo recolhível com contador; fluxo de atividade com três pesos (contato, anotação, sistema); barra de ações fixa no celular; estado vazio único; e uma regra de selos: no máximo perfil, produto e status por lead, com cor reservada para o que pede ação.

Metas de densidade que vou cobrar na etapa B (janela de 1470 × 754): lista com 10 ou mais linhas na primeira dobra (hoje 4); kanban com os cartões começando no primeiro terço da tela (hoje depois da metade) e 5 ou mais colunas visíveis (hoje 3 e meia); mesa com 8 ou mais itens visíveis (hoje 2 e meio); ficha com resumo, próximo passo e composição de contato sem rolar.

---

## 6. Texto da interface

### 6.1 Texto técnico exposto

Os textos da timeline são gravados no banco. Para não mexer no histórico nem em código que compara texto (`src/lib/leads/contato-consultor.ts:23` usa o prefixo "Lead criado manualmente" como regra), a correção é na exibição: `lead-timeline.tsx:480-488` passa a montar a frase a partir do `metadata` e dos nomes de status e de usuário.

| Onde | Hoje | Proposto |
|---|---|---|
| `src/app/api/leads/[id]/status/route.ts:131` (e mais 10 pontos com o mesmo padrão, em rotas, crons e na Heloísa) | "Status alterado de novo para aguardando_resposta" | "Status: Novo → Aguardando resposta" |
| `src/app/api/leads/[id]/atribuicao/route.ts:95` | "Lead atribuído (de pool para 697810d6-…)" (o identificador interno do usuário) | "Atribuído a Rodrigo (estava sem dono)" |
| `src/app/api/webhooks/lead/route.ts:1014` | "Lead criado via webhook (pool_default)" | "Chegou pelo site. Ficou sem dono: nenhuma regra de distribuição se aplicou." |
| `src/app/api/leads/route.ts:221` | "Lead criado manualmente por X (engine: pool_default)" | "Criado por X." |
| `src/lib/whatsapp/handoff.ts:104` | "Bot cedeu a vez: o consultor fez contato — …" | "A Heloísa parou de conduzir: o consultor fez contato. …" |
| `src/app/(app)/leads/novo/page.tsx:70-73` | "Para ingestão automática, use o webhook em POST /api/webhooks/lead." | "Cadastre aqui um lead que chegou por fora do site." |
| `src/components/leads/lead-detail-header.tsx:257,267` | "Não-terminais" / "Terminais" | "Em andamento" / "Encerrar" |
| `src/app/(app)/configuracoes/page.tsx:65` | "Catálogo de fontes (channel × source), aliases e quarantine de leads com origem desconhecida." | "Canais e fontes dos leads, apelidos de campanha e leads com origem não reconhecida." |
| `src/components/configuracoes/tracking-page-client.tsx:146,173,198,260,264` | "Sem leads em quarantine", "source canônico", "Selecione um source…" | "Nenhum lead com origem não reconhecida", "fonte", "Escolha a fonte…" |
| `src/components/configuracoes/status-config-list.tsx:376` | "Chave (snake_case)" | gerar a chave a partir do nome e não mostrar o campo |
| `src/components/configuracoes/action-editor.tsx:47-48` | "Round-robin entre um grupo" / "Deixar no pool" | "Revezar entre consultores" / "Deixar sem dono (triagem manual)" |
| `src/app/(app)/configuracoes/roteamento/page.tsx:47-48` | "Avaliadas em ordem de prioridade (top primeiro). Sem regra que bate, lead vai pro pool." | "Vale a regra de maior prioridade. Se nenhuma se aplicar, o lead fica sem dono." |
| `src/app/(app)/relatorios/page.tsx:344` | "rolling 90d · novos → fechados" | "últimos 90 dias · de novo a fechado" |
| `src/app/api/leads/route.ts:118-124` | "valorCreditoCentavos: …" | "Valor buscado: …" (nome do campo como aparece na tela) |
| 12 ocorrências de `Falha (${res.status})` / `Falha ${res.status}` | "Falha (500)" | "Não foi possível salvar. Tente de novo." |
| `src/components/leads/mensagens-sugeridas.tsx:96` | "Recarregue a página (Cmd+Shift+R) e tente de novo." | "Atualize a página e tente de novo." |
| `src/lib/minha-mesa/queries.ts:474` (mostrado em `card-fazer-agora.tsx`) | "SLA estourado · sem 1º contato há 72d" | "1º contato atrasado há 72 dias" |
| `src/app/(app)/relatorios/google-ads/page.tsx` (subtítulo) | "Cap defensivo de 500 leads." | "Mostra até 500 leads." |

### 6.2 Inglês

| Onde | Hoje | Proposto |
|---|---|---|
| `src/app/(app)/admin/consultores/page.tsx:78` | "Selecione no dropdown acima pra ver o overview do pipeline dele." | "Escolha um consultor acima para ver a carteira dele." |
| `src/app/(app)/leads/kanban/page.tsx:49-52` | "Pipeline (Kanban)" · "Drop em fechado, desqualificado ou perdido abre modal pra confirmação." | título "Leads"; "Arraste um cartão para mudar o status." |
| `src/components/relatorios/disciplina-followup.tsx:12`, `src/components/leads/reuniao-desfecho-banner.tsx:46` | "No-show" | "Não compareceu" |
| `src/components/leads/lead-kanban.tsx:652` | `aria-label="admin only"` | "Só o administrador" |
| `src/app/(app)/configuracoes/page.tsx:28,62` | "Templates de mensagens" · "Tracking de origem" | "Mensagens prontas" · "Origens dos leads" |
| 15 ocorrências × 6 | "Email" × "E-mail" | "E-mail" |

Ficam como estão, por serem do vocabulário da casa: lead, pipeline, kanban, WhatsApp, score, LTV, GCLID, UTM, follow-up, playbook (está no próprio §6.7).

### 6.3 Nomes diferentes para a mesma coisa

| Coisa | Variações hoje | Um nome |
|---|---|---|
| Lead sem consultor | "pool" (`lead-list.tsx:190`, `lead-kanban-card.tsx:175`, `mobile-lead-cards.tsx:147`), "Pool não-atribuído" (`lead-detail-header.tsx:582,588`, `lead-create-form.tsx:419`), "Sem consultor (pool)" (`lead-filters.tsx:165`), "Triagem do pool sem consultor" (`admin/leads-novos/page.tsx:41`), "Leads novos" (menu) | **Sem dono** |
| Dar dono a um lead | "Qualificar", "Qualificar e atribuir", "Atribuir", "Reatribuir" | **Atribuir** (sem dono) · **Trocar consultor** (com dono) |
| Registrar que falou com o cliente | "Último contato" (botão), "Contato (sem especificar)", "Registrar", "Marcar último contato", "Contatos & Acontecimentos" | **Registrar contato** |
| Mensagens-modelo | "Templates de mensagens", "Playbook de mensagens", "mensagem pronta" | **Mensagens prontas** |
| Página do lead | "detalhe do lead", "Ver lead", "Abrir", ícone de seta | **Abrir ficha** |
| Valor pedido | "Valor buscado", "Valor do crédito buscado (R$)", "Valor crédito", "Crédito (R$)" | **Valor buscado** |
| Lead parado | "esfriando" com 3, 5 e 7 dias; "Carteira em risco"; "parado" | **Sem contato há N dias**, com um N só |
| Status | "Aguardando Cadastro" (`src/lib/constants.ts:57`) | "Aguardando cadastro" |
| Tela de leads | "Leads" (lista), "Pipeline (Kanban)" (kanban), "Kanban" (menu) | **Leads** |

### 6.4 Seletores que mostram o valor interno

Nove seletores exibem o valor cru em minúsculas em vez do rótulo (`<SelectValue />` sem formatação): "whatsapp" (print 06, `lead-timeline.tsx:325`), "enviado" (print 08, `lead-bancos-card.tsx:162,216`), "meus" (print 04, `negociacoes/consultor-filter.tsx:41`), "hoje" (print 15, `atividades-filters.tsx:111`), e ainda `parceiro-acoes.tsx:95,180,227` e `parceiro-form.tsx:171`. Devem mostrar "WhatsApp", "Enviado", "Minhas negociações", "Hoje".

### 6.5 Tom e mensagens de retorno

- Cinco formas de dizer que algo falhou: "Falha ao…" (39), "Erro ao…" (18), "Não foi possível…" (12), "Não deu certo" (10), "Não consegui…" (8). Padrão proposto: **"Não foi possível <ação>. <o que fazer>."**
- Sucesso: o que aconteceu, no passado, sem emoji. "Contato registrado." em vez de "Contato registrado — só apertar enviar no WhatsApp" seguido de foguete (`cadencia-actions.tsx:169`). Há 7 mensagens com emoji.
- "pra/pro" e "para" convivem na mesma tela (contagem aproximada: algumas dezenas de "pra/pro" em texto visível). Escolher um. Sugiro "para" em rótulos e descrições; as frases de energia das cadências são editadas pelo admin e ficam como ele escrever.
- Ícone que diz outra coisa: "Último contato" com três pontos (`lead-detail-header.tsx:219`); "WhatsApp" e "WhatsApp ✓" lado a lado, um abre e o outro registra (`quick-actions-toolbar.tsx:76,90`).

### 6.6 Estados vazios e de erro

| Onde | Hoje | Proposto |
|---|---|---|
| `lead-list.tsx:303-304` | "Tente afrouxar os filtros — ou crie o primeiro lead manual da fila." | "Nenhum lead com estes filtros." + botão "Limpar filtros" |
| Atividades (`atividades-kpi-cards.tsx:32`, `atividades-timeline.tsx:98`) | duas mensagens | uma: "Nenhuma atividade neste período." |
| `lead-kanban.tsx:691-698` | "vazio" / "sem visibilidade" | coluna encolhida; para a coluna travada, "Só o administrador vê" |
| Em negociação, admin (print 04) | "Nenhuma negociação aberta" (porque abre em "meus") | abrir em "todos" para admin e gerente |
| Consultores (print 16) | tela vazia pedindo escolha | abrir no primeiro consultor (ou fundir) |
| `render-section.tsx:63-68` | "KPIs executivos indisponível" + "Recarregue a página" | "Não foi possível carregar: KPIs executivos." + "Tentar de novo" |
| `leads/[id]/page.tsx:923-936` | cartão "Timeline restrita" | uma linha: "O histórico de atendimento não aparece para o marketing." |

---

## 7. Atalhos e eficiência

### 7.1 Busca rápida (⌘K)

Hoje (`src/components/shared/command-palette.tsx`, 146 linhas): procura leads por nome, e-mail, CPF ou telefone, a partir de 2 letras, até 10 resultados, só nos status ativos; Enter abre a ficha. Não navega, não tem ações, não aparece para o marketing.

Deve fazer:
1. Procurar em todos os status e mostrar o status no resultado (F-d1). Ignorar pontuação em telefone e CPF (F-d4).
2. Aberta e vazia, mostrar "Ir para" (as páginas que o perfil enxerga, inclusive as subpáginas de Configurações) e "Ações" (Novo lead · Novo lead de condomínio · Novo parceiro).
3. Funcionar para o marketing (a busca já se restringe a nome para esse perfil, `list-leads.ts:170-171`).
4. Opcional, função nova: "Recentes" guardados só no navegador (10, item 13) e busca de parceiros (10, item 14).
5. Texto do campo: "Buscar lead ou ir para…".

### 7.2 Atalhos de teclado

Poucos, e visíveis em uma lista aberta com `?`:

| Tecla | Onde | Faz |
|---|---|---|
| ⌘K / Ctrl+K | em qualquer tela | busca rápida (já existe) |
| `/` | lista, kanban, parceiros | foco na busca da tela |
| `n` | área de leads | novo lead |
| `c` | ficha | foco em "Registrar contato" |
| `s` | ficha | abre "Mudar status" |
| `w` | ficha | abre o WhatsApp |
| ⌘Enter | campo de contato ou anotação | salva |
| `1`–`5` | ficha | troca de aba |
| Esc | diálogos e painéis | fecha |

Não proponho atalho que dispare ação externa em um toque na mesa (abrir WhatsApp, encerrar): o risco de toque acidental é maior que o ganho para 3 a 10 pessoas.

### 7.3 Um toque

Já existem e ficam: mensagem pronta, liguei/atendeu, não atendeu, desfecho de reunião, revisei documentos, retomar cadência, adiar, pular. Passam a existir também na ficha, pelo bloco "Próximo passo". Novos: atribuir em um clique no nome do consultor (triagem); copiar telefone e CPF na ficha.

---

## 8. Mobile

Ninguém mediu uso no celular e não tenho prints de tela pequena; o que segue vem do código (11.3).

**Precisa funcionar bem** (é no celular que se liga e se usa o WhatsApp):
- Minha mesa: grupos, linha compacta, ação principal em largura total. Os links `tel:` já existem (`cadencia-actions.tsx:185-192`).
- Ficha: cabeçalho curto (nome, status, valor) e uma **barra fixa embaixo** com WhatsApp · Ligar · Registrar contato · Status. Abas na ordem Resumo · Atividade · Conversa · Documentos · Crédito · Dados. Hoje o registro de contato fica depois de todos os cartões (F-e7).
- Busca rápida.
- Lista de leads em cartões (já existe, `mobile-lead-cards.tsx`), com os filtros recolhidos — hoje são 9 controles empilhados antes do primeiro lead (F-d5).
- Desfecho de reunião e sino.

**Pode ficar só no desktop**: kanban com arrastar, ações em lote e triagem em lote, Relatórios e Executivo (abrem, sem otimização), Configurações, comissões, auditoria, gerar proposta com ajuste de valores, formulário completo de novo lead (os 4 campos essenciais devem caber).

**Navegação inferior** (`src/components/shared/bottom-nav.tsx:18-24`). Hoje: Mesa · Leads · Kanban · Buscar · Perfil. Proposto: **Mesa · Leads · Buscar · Parceiros · Menu**. Kanban sai (arrastar entre 11 colunas não funciona no telefone); Perfil vai para o menu. Marketing continua só com o menu lateral.

**Detalhes**
- A barra de ações rápidas esconde os rótulos em tela pequena (`quick-actions-toolbar.tsx:169`); sobram dois ícones parecidos para "WhatsApp" e "WhatsApp ✓".
- Os 6 botões do cabeçalho da ficha quebram em duas ou três linhas.
- Diálogos como folha que sobe de baixo foi decisão de maio; não verifiquei se está assim.

---

## 9. Ordem de implementação (lado de UX)

Horas são de desenvolvimento de estrutura e comportamento; o acabamento visual entra pelo plano de design. Os intervalos assumem os componentes de interface já existentes.

### Fase 0 — Correções que não dependem de desenho (14–18 h)

| Item | Arquivos | Horas |
|---|---|---|
| Busca rápida acha todos os status; funciona para marketing; ignora pontuação | `command-palette.tsx`, `app/(app)/layout.tsx`, `lib/leads/list-leads.ts`, `app/api/leads/route.ts` | 3 |
| Links "Ver lista" dos cartões de saúde | `lib/validators/lead.ts`, `lib/leads/list-leads.ts`, `relatorios/saude-cards.tsx` | 3 |
| Conversa do WhatsApp separa Heloísa de registro manual | `app/(app)/leads/[id]/page.tsx`, `lead-whatsapp-conversa.tsx` | 2 |
| Timeline com texto de gente (na exibição) | `lead-timeline.tsx`, novo formatador em `lib/leads/`, teste | 3 |
| 9 seletores mostrando o rótulo | arquivos de 6.4 | 1,5 |
| Passada de texto (6.1 a 6.3, 6.6) | ~20 arquivos | 3 |
| Reatribuir sem padrão perigoso; rótulo de atribuição no novo lead; placeholder do financiador | `lead-detail-header.tsx`, `lead-create-form.tsx`, `lead-status-dialogs.tsx` | 1 |
| Atividades em 7 dias e um vazio só; botão morto do Executivo; "Tentar de novo" | `lib/atividades/filters.ts`, `atividades/*`, `painel-executivo/page.tsx`, `render-section.tsx` | 1,5 |

Riscos: `tests/atividades.test.ts:66-68` espera o padrão "hoje" (ajustar o teste). Não alterar os textos gravados no banco (6.1).

### Fase 1 — Navegação (10–14 h)

`nav-config.ts`, `sidebar.tsx`, `bottom-nav.tsx`, `mobile-nav.tsx`, um componente novo de barra de seções, e as páginas que o recebem (`leads`, `leads/kanban`, `admin/leads-novos`, `negociacoes`, `duplicidades`, `parceiros`, `parceiros/comissoes`, `relatorios`, `admin/painel-executivo`, `atividades`, `relatorios/google-ads`, `configuracoes/*`, `audit`). Contadores das seções (sem dono, em negociação, duplicidades) numa consulta só.

Depende de: decisões 1, 9, 10, 22, 23. Riscos: hábito do Rodrigo (itens que somem do menu) — mitigar lembrando a última vista de Leads e avisando uma vez o que mudou; matriz de perfis (conferir os quatro perfis, inclusive o gerente, que não tem usuário para testar). Nenhum teste em `tests/` importa a navegação.

### Fase 2 — Lista, kanban e mudar status (20–28 h)

- Filtros recolhidos, chips de escopo, etiquetas de filtro ativo: `lead-filters.tsx`, `lead-list.tsx`, `lead-kanban.tsx` (8–10 h).
- Tabela: linha clicável, ordenar pelo cabeçalho, colunas, contagem no topo: `lead-list.tsx`, `sort-picker.tsx` (4–6 h).
- Kanban: colunas ativas, zonas de encerramento, coluna vazia encolhida: `lead-kanban.tsx`, `lead-kanban-card.tsx` (4–6 h).
- Um componente de "Mudar status" para ficha, kanban, mesa e lote, com nomes vindos de um lugar só: `lead-status-dialogs.tsx`, `lead-detail-header.tsx`, `mudar-status-quick-dialog.tsx`, `lead-bulk-actions.tsx`, `lead-kanban.tsx`, `status-badge.tsx` (6–8 h).

Depende de: decisão 2 (visões salvas). Riscos: `tests/lead-view.test.ts` se as visões salvas saírem; regra de bancos por status precisa ser a mesma em todos os caminhos (confirmar com o owner o que vale para condomínio, decisão 17).

### Fase 3 — Ficha do lead (34–46 h)

- Cabeçalho fixo, linha de fatos, três ações, "Mais ações": `lead-detail-header.tsx` (6–8 h).
- Bloco "Próximo passo": extrair de `lib/minha-mesa/queries.ts` a ação de um lead; reaproveitar `cadencia-actions.tsx` (8–10 h).
- Abas e conteúdo de cada uma, com a aba padrão por etapa e por produto: `app/(app)/leads/[id]/page.tsx`, `lead-detail-sections.tsx`, `lead-condominio-cards.tsx` e os cartões de score, bancos, documentos, pré-análise (12–16 h).
- Coluna Atividade unificada: `lead-timeline-tabs.tsx`, `lead-timeline.tsx`, `lead-anotacoes.tsx` (6–8 h).
- Proposta como diálogo: `lead-proposta-card.tsx` (2–4 h).

Depende de: plano de design (é a tela que mais depende dele), Fase 2 (mudar status), decisões 3, 11, 15, 17. Riscos: é a tela mais usada pelo consultor — fazer por trás de uma chave e trocar de uma vez; as regras por perfil (marketing sem conversa, documentos, bancos e proposta; comissão só admin) hoje estão espalhadas em condicionais na página (`page.tsx:332-464`) e precisam ser portadas uma a uma; `tests/mascaramento.test.ts` e `tests/permissions.test.ts` cobrem a lógica, não a tela.

### Fase 4 — Minha mesa (14–20 h)

Grupos e envelhecimento (`lib/minha-mesa/queries.ts`, `fila-fazer-agora.tsx`), linha compacta com expansão e prévia da mensagem (`card-fazer-agora.tsx`, `cadencia-actions.tsx`), faixa de contagem e pendências do admin (`mini-placar.tsx`, `minha-mesa/page.tsx`), retirada dos dois blocos (`bloco-novos-para-mim.tsx`, `bloco-carteira-em-risco.tsx`), faxina dentro de "Decidir" (`bloco-faxina.tsx`).

Depende de: decisões 7, 8, 12. Riscos: é a home do Rodrigo; mudar ordem e agrupamento mexe no hábito diário — avisar antes e manter os mesmos rótulos nos botões; `tests/cadencia.test.ts` cobre as regras de cadência, que não mudam.

### Fase 5 — Triagem em lote e novo lead (8–12 h)

`leads-novos-board.tsx`, `atribuir-dialog.tsx`, reaproveitando `lead-bulk-actions.tsx` (6–8 h); `leads/novo/page.tsx`, `lead-create-form.tsx`, `lead-condominio-create-form.tsx` (2–4 h). Depende de: decisão 9.

### Fase 6 — Relatórios, configurações e parceiros (12–16 h)

Índice e navegação lateral de Configurações (3–4 h); fusão de Consultores, se aprovada (3–4 h); parceiros: contadores, busca, "ver todos" (3–4 h); ficha do parceiro em abas (3–4 h, pode ficar para depois).

### Fase 7 — Celular e atalhos (12–16 h)

Barra fixa da ficha e ordem das abas (4–6 h); navegação inferior (1 h); busca rápida com "Ir para" e "Ações" (4–5 h); atalhos e lista de atalhos (3–4 h).

**Total do lado de UX: 124 a 170 horas.** As fases 0 e 1 (24 a 32 h) entregam a maior parte da sensação de "menos coisa" sem esperar o desenho.

### Como saber se melhorou (sem registrar visualização de lead)

Tudo abaixo sai de dados que já existem ou do registro de ações, não de visualizações.

| Medida | Hoje | Meta | De onde sai |
|---|---|---|---|
| Leads sem dono há mais de 7 dias | 25 de 26 com mais de 30 dias | 0 | `leads` |
| Tempo entre atribuição e primeiro contato humano; % dentro do prazo | não levantado (9 alertas em 30 dias) | acompanhar a queda | `sla_alertas`, `interacoes` |
| Reuniões passadas sem desfecho há mais de 24 h | pelo menos 1, de 11/09 (print 01) | 0 | `reunioes` |
| Idade do item mais antigo no grupo "Agora" | 72 dias | menos de 2 dias úteis | consulta da mesa |
| Contatos registrados por dia, por consultor | 49 em 30 dias | subir com o mesmo volume de leads | `interacoes` |
| Cliques para o primeiro contato a partir de um aviso | 6 + 2 rolagens | 3 | contagem manual, antes e depois |
| Cliques para limpar a triagem | 4 por lead | 5 para todos | contagem manual |
| Busca rápida achando lead encerrado | não acha | acha | teste manual |
| De onde vem cada mudança de status e cada contato (mesa, ficha, kanban, lote) | não medido | saber | campo `origem` no `metadata` da ação (decisão 21) |
| Acesso a Atividades, Google Ads, Executivo | só 3 páginas registram | saber | `relatorio_acessado` nas páginas de análise (decisão 21) |

E uma medida que nenhum número substitui: sentar 20 minutos ao lado do Rodrigo antes e depois, com cinco tarefas cronometradas (primeiro contato, passo de cadência, registrar contato, achar um lead antigo, atualizar um banco).

---

## 10. Decisões do owner

### 10.1 Reabrem decisões de 28/10/2026 ("ficam como estão")

| # | Tema | Evidência | Recomendação | Alternativa conservadora |
|---|---|---|---|---|
| 1 | Página Consultores | Abre vazia (print 16); repete os 4 números e os 3 cartões de Meu desempenho e aponta para lá (F-i1); 1 consultor hoje. | Fundir em Meu desempenho ("ver de"), levando a seção "Pipeline ativo por etapa". Redirecionar o endereço. | Manter a página como aba "Equipe" de Relatórios, abrindo já no primeiro consultor. |
| 2 | Visões salvas | 1 registro desde 03/06/2026; botão permanente na barra; 315 linhas, 2 rotas, 1 tabela. | Trocar por atalhos fixos (Ativos, Meus, Sem dono, Em negociação, Encerrados). Guardar a tabela por 30 dias antes de qualquer migration. | Manter, mas dentro do painel de filtros ("Salvar estes filtros"). |
| 3 | Tipos de interação | 4 tipos nunca usados; `ligacao` parou em 12/08, `email` em 17/07; `contato` genérico tem 896 (F-c3). | Seletor com 4 opções: WhatsApp · Ligação · Reunião · Outro. Os tipos antigos continuam no histórico e no banco. | Manter os 9, mas com "Contato" como padrão e os de bastidor recolhidos em "Mais". |
| 4 | Painel executivo e Atividades | Executivo: 0 acessos reais em 90 dias (86 no total). Atividades: sem medida. | Não remover. Viram abas de Relatórios; Atividades abre em 7 dias. | Deixar os dois itens no menu. |

Não recomendo reabrir: Direct Data, solicitação de score pelo consultor (1 uso, mas custo de tela quase nulo), cron do Google Ads, `test-emails` e `desqualificar-lead`.

### 10.2 Decisões novas de estrutura

| # | Tema | Evidência | Recomendação | Alternativa conservadora |
|---|---|---|---|---|
| 5 | Menu de 14 para 6 itens (admin) | Seção 3. | Aprovar a estrutura de 3.2. | Só tirar Kanban e Meu perfil do menu. |
| 6 | Ficha em cabeçalho + "Próximo passo" + abas | F-e1 a F-e15; abas já aprovadas em maio e não feitas. | Aprovar 5.1. | Manter a pilha, reordenar por etapa e subir as mensagens prontas. |
| 7 | Mesa sem os blocos "Novos pra mim" e "Carteira em risco" | F-a4, F-b5. | Conteúdo vai para os grupos "Agora" e "Decidir"; fica um link para a lista. | Manter os blocos recolhidos. |
| 8 | Envelhecimento na fila | "1º contato AGORA" há 72 dias; reunião de 11/09 no topo (print 01). | Primeiro contato atrasado há mais de 2 dias úteis e reunião sem desfecho há mais de 7 dias saem de "Agora" e vão para "Decidir". | Só ordenar por data dentro do grupo. |
| 9 | "Leads novos" vira "Sem dono", com lote; destino dos 25 parados | 25 de 26 há mais de 30 dias; 4 cliques por lead. | Aprovar 5.4 e decidir o que fazer com os 25 (sugestão: encerrar em lote como "Perdido — sem resposta" depois de uma conferida). | Manter a tela e só acrescentar seleção e lote. |
| 10 | "Em negociação" sai do menu | 5 leads; 3 movimentos em 30 dias. | Seção dentro de Leads; admin e gerente abrem em "todos". | Manter no menu. |
| 11 | Mensagem pronta na ficha registra o contato, como na mesa | Hoje a ficha só copia (F-a1). Registrar contato tira a Heloísa (§16). | Botão "Abrir WhatsApp e registrar contato"; "Só copiar" fica como segunda opção. | Só abrir o WhatsApp com a mensagem; registrar continua manual. |
| 15 | Edição no próprio campo (decisão 3 de maio) | 6 edições em 90 dias. | Não fazer. Edição por seção na aba "Dados". | — |
| 16 | Colunas configuráveis por usuário (§6.5.2) | Não existe; 3 usuários. | Não construir agora. | — |
| 22 | Marketing sem "Meu desempenho" no menu | 1 acesso na história; ela não tem carteira. | Tirar do menu (o endereço continua). | Manter. |
| 23 | Auditoria dentro de Configurações | Só admin; item próprio no menu. | Mover para o grupo "Equipe e acesso". | Manter no menu. |

### 10.3 Funções novas (pequenas) — só com o seu ok

| # | Função | Por que vale |
|---|---|---|
| 12 | "Desfazer" por alguns segundos nas ações de um toque que encerram um lead ou registram contato | Um toque encerra o lead e ele some de todas as telas (F-b7); um toque registra contato e tira a Heloísa mesmo que a mensagem não tenha sido enviada. |
| 13 | "Recentes" na busca rápida, guardados só no navegador | Voltar ao lead de dois minutos atrás sem digitar. Não é registro no banco; ainda assim, confirmo com você por causa da decisão sobre visualização de lead. |
| 14 | Busca de parceiros (na lista e na busca rápida) | 58 parceiros, 8 novos por mês, nenhuma busca. |
| 21 | Registrar de onde veio a ação (mesa, ficha, kanban, lote) e o acesso às páginas de análise | Sem isso a próxima rodada de cortes volta a ser palpite. Não registra visualização de lead. |

### 10.4 Dúvidas de regra

| # | Dúvida | Contexto |
|---|---|---|
| 17 | Condomínio: "Bancos e propostas" e o diálogo de bancos ao mover para "Em negociação" fazem sentido? | Condomínio é crédito próprio (§14). Hoje o cartão aparece e o diálogo exige um banco (`lead-detail-header.tsx:119-122`). O fechamento sugere "Itaú, Santander" como financiador (`lead-status-dialogs.tsx:135`). |
| 18 | Juntar os motivos "Sem retorno após várias tentativas" e "Sem resposta"? | `src/lib/constants.ts:86-87`. Mexe na leitura dos relatórios de perda. |
| 19 | Gerente tria leads sem dono? | O §5 diz que atribui; a página é só do admin (`admin/leads-novos/page.tsx:21`). Decidir quando houver gerente. |
| 20 | Quantos dias sem contato é "esfriando"? | 3 (texto e §6.8), 5 (consulta e lista), 7 (mesa). |

---

## 11. Verificado × suposto

### 11.1 Verificado no código (li os arquivos citados)

- Estrutura do menu e as regras por perfil (`nav-config.ts`, `sidebar.tsx`, `layout.tsx`, `header.tsx`).
- Ordem e condições dos cartões da ficha; cabeçalho e diálogos; timeline; cartão de conversa; mensagens prontas; cartão do Perfil A.
- Página da mesa, as consultas da fila (notas, limites, intervalos), os cartões e as ações de cadência, faxina, placar, novos, carteira em risco, próximas reuniões.
- Lista, filtros, kanban (colunas, largura, diálogos), ações em lote, alternador, cartões do celular.
- Busca rápida, gatilho e carregador; consulta de listagem e seu padrão de esconder encerrados; validador dos parâmetros da lista.
- Triagem (página, quadro, diálogo, consulta).
- Em negociação, Parceiros (lista), Consultores, Meu desempenho, Atividades, Painel executivo (cabeçalho e seções), Relatórios (cabeçalho e seções), índice de Configurações, novo lead (página e formulário de CGI), rota de criação de lead.
- Textos gravados na timeline e o código que depende deles.
- Navegação inferior, menu do celular, sino, menu do usuário.
- Testes que tocam o que proponho mudar (`tests/atividades.test.ts`, `tests/interacao-tipos.test.ts`, `tests/lead-view.test.ts`).

### 11.2 Verificado nos números (arquivo de uso)

Ações por perfil; contagem por tipo de ação e de interação; acessos a relatórios; leads por status; idade do que está sem dono; visões salvas; solicitações de score; duplicidades; bancos por mês; reuniões; parceiros; tabelas de função.

### 11.3 Suposto ou não verificado

- **Não rodei o sistema.** Os três defeitos mais fortes — busca rápida morta para o marketing (F-d3), links "Ver lista" que não filtram (F-i2) e conversa que mistura registros manuais com a Heloísa (F-c4) — vêm da leitura do código. Vale conferir na tela antes de corrigir.
- Se a busca falha com telefone e CPF digitados com máscara (F-d4): depende do formato gravado, que não conferi.
- "Assumi o atendimento" para leads fora do Perfil A: a rota não parece restringir por perfil; não testei.
- Celular: sem prints; conclusões pelo CSS. Não verifiquei se os diálogos viram folha no celular.
- Fluxo interno dos editores de Configurações (cadências, roteamento, mensagens, simulações, status, tracking) e o formulário de condomínio: li textos e estrutura, não o passo a passo.
- Ficha do parceiro e Comissões: só a estrutura.
- Perfil gerente: sem usuário real; a navegação dele saiu das regras do código.
- Portal do parceiro, portal de documentos e agenda pública: fora desta etapa.
- Quais filtros da lista são usados de fato: sem medida; a ordem que proponho é hipótese.

### 11.4 Números que faltaram

- Uso de Kanban × Lista, de Em negociação, Atividades, Consultores e da auditoria de Google Ads (nenhuma registra acesso).
- Origem das 114 mudanças de status em 30 dias (mesa, ficha, kanban ou lote).
- Quantos itens a fila teria sem o teto de 30, por consultor, e a idade deles; quantos leads restam na faxina.
- Quantas vezes "Perdido — sem resposta" de um toque foi revertido depois.
- Uso de exportação (CSV e PDF) e das ações em lote.
- Tempo real entre atribuição e primeiro contato humano.
- Quantos registros manuais de WhatsApp aparecem hoje como fala da Heloísa ou do cliente no cartão de conversa.
- Uso por dispositivo (celular × desktop).
